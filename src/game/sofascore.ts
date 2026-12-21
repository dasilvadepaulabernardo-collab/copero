import type {
  SofaScoreAttributeSnapshot,
  SofaScoreAttributeValues,
  SofaScoreGoalkeeperAttributes,
  SofaScoreOutfieldAttributes,
} from './types';


export interface PublicAttributeLookupContext {
  hasPlayer: boolean;
  isCareerPlayer: boolean;
  hasSavedAttributes: boolean;
  /** Generated squad placeholders may still resolve to a unique real public profile. */
  isGenerated?: boolean;
}

/** Any non-career squad player may be matched against a unique public profile.
 * Synthetic reserves are not excluded: a name lookup may resolve them only when
 * the public directory returns one exact, unambiguous player match.
 */
export function shouldLookupPublicPlayerAttributes(context: PublicAttributeLookupContext): boolean {
  // Do not use the internal generated-reserve flag as a blocker. A name lookup
  // will only attach attributes if the public search finds one exact, unique match.
  return context.hasPlayer && !context.isCareerPlayer && !context.hasSavedAttributes;
}

function publicPositionGroup(value: string): 'G' | 'D' | 'M' | 'F' | null {
  const normalized = value.trim().toLocaleLowerCase('en');
  if (['g', 'gk', 'goalkeeper', 'keeper', 'goalie'].includes(normalized)) return 'G';
  if (['d', 'defender', 'defence', 'defense'].includes(normalized)) return 'D';
  if (['m', 'midfielder', 'midfield'].includes(normalized)) return 'M';
  if (['f', 'forward', 'attacker', 'striker'].includes(normalized)) return 'F';
  return null;
}

/** Prevents a generated squad name from being attached to a different real player. */
export function publicProfileMatchesRosterContext(input: {
  actualAge: number | null;
  actualPosition: string | null;
  expectedAge: number;
  expectedPosition: string;
}): boolean {
  if (input.actualAge === null || !Number.isFinite(input.actualAge)) return false;
  if (Math.abs(input.actualAge - input.expectedAge) > 1) return false;
  if (!input.actualPosition) return false;
  const actualGroup = publicPositionGroup(input.actualPosition);
  const expectedGroup = ({ GOL: 'G', ZAG: 'D', MEI: 'M', VOL: 'M', ATA: 'F' } as const)[input.expectedPosition as 'GOL' | 'ZAG' | 'MEI' | 'VOL' | 'ATA'];
  return Boolean(actualGroup && expectedGroup && actualGroup === expectedGroup);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numericValue(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) {
      return Math.round(value);
    }
  }
  return null;
}

function currentRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Record<string, unknown> =>
    isRecord(row) && (row.yearShift === 0 || row.year_shift === 0)
  );
}

function parseAttributes(row: Record<string, unknown>): SofaScoreAttributeValues | null {
  const attacking = numericValue(row, 'shooting', 'attacking');
  const creativity = numericValue(row, 'passing', 'creativity');
  const defending = numericValue(row, 'defending');
  const technical = numericValue(row, 'dribbling', 'technical');
  const tactical = numericValue(row, 'intensity', 'tactical');
  const stamina = numericValue(row, 'stamina', 'resistance', 'resistencia', 'endurance', 'physical') ?? 60;

  if ([attacking, creativity, defending, technical, tactical].every((value) => value !== null)) {
    return {
      kind: 'OUTFIELD',
      attacking: attacking!,
      creativity: creativity!,
      defending: defending!,
      technical: technical!,
      tactical: tactical!,
      stamina,
    } satisfies SofaScoreOutfieldAttributes;
  }

  const saves = numericValue(row, 'saves');
  const anticipation = numericValue(row, 'anticipation');
  const ballDistribution = numericValue(row, 'ballDistribution', 'ball_distribution');
  const aerial = numericValue(row, 'aerial');
  if ([saves, anticipation, ballDistribution, aerial, tactical].every((value) => value !== null)) {
    return {
      kind: 'GOALKEEPER',
      saves: saves!,
      anticipation: anticipation!,
      ballDistribution: ballDistribution!,
      aerial: aerial!,
      tactical: tactical!,
      stamina,
    } satisfies SofaScoreGoalkeeperAttributes;
  }

  return null;
}

/** Parses only the current SofaScore yearShift=0 overview; it never substitutes position averages. */
export function parseSofaScoreAttributeOverview(payload: unknown): {
  attributes: SofaScoreAttributeValues;
  positionAverage?: SofaScoreAttributeValues;
} | null {
  if (!isRecord(payload)) return null;
  const playerRows = currentRows(payload.playerAttributeOverviews ?? payload.player_attribute_overviews);
  const playerRow = playerRows[0];
  if (!playerRow) return null;
  const attributes = parseAttributes(playerRow);
  if (!attributes) return null;

  const averageRows = currentRows(payload.averageAttributeOverviews ?? payload.average_attribute_overviews);
  const matchingAverage = averageRows.find((row) => row.position === playerRow.position) ?? averageRows[0];
  const positionAverage = matchingAverage ? parseAttributes(matchingAverage) ?? undefined : undefined;
  return { attributes, ...(positionAverage ? { positionAverage } : {}) };
}


/** Normalizes the attribute block returned by the external player-data service. */
export function parseExternalPlayerAttributeOverview(payload: unknown): {
  attributes: SofaScoreAttributeValues;
  positionAverage?: SofaScoreAttributeValues;
} | null {
  if (!isRecord(payload)) return null;
  const overview = payload.attribute_overviews ?? payload.attributeOverviews ?? payload;
  return parseSofaScoreAttributeOverview(overview);
}

/** Returns one exact player candidate from a search response; ambiguous names stay unresolved. */
export function findExactExternalPlayerCandidate(payload: unknown, requestedName: string): { id: string; name: string; slug: string } | null {
  if (!isRecord(payload) || !Array.isArray(payload.results)) return null;
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const wanted = normalize(requestedName);
  const matches = payload.results.flatMap((item) => {
    if (!isRecord(item)) return [];
    const entity = isRecord(item.entity) ? item.entity : item;
    const type = String(item.type ?? entity.type ?? '').toLowerCase();
    if (type !== 'player' && type !== 'players') return [];
    const name = typeof entity.name === 'string' ? entity.name : typeof item.name === 'string' ? item.name : '';
    const id = Number(entity.id ?? item.id);
    if (!name || normalize(name) !== wanted || !Number.isInteger(id) || id <= 0) return [];
    const slug = typeof entity.slug === 'string' ? entity.slug : typeof item.slug === 'string' ? item.slug : '';
    return [{ id: String(id), name, slug }];
  });
  const unique = [...new Map(matches.map((match) => [match.id, match])).values()];
  return unique.length === 1 ? unique[0] : null;
}

export function isSofaScoreAttributeSnapshot(value: unknown): value is SofaScoreAttributeSnapshot {
  if (!isRecord(value) || typeof value.playerId !== 'string' || typeof value.playerName !== 'string' ||
      typeof value.profileUrl !== 'string' || typeof value.retrievedAt !== 'string') return false;
  const attributes = value.attributes;
  return isRecord(attributes) && parseAttributes(attributes) !== null;
}
