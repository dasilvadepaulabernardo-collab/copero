import type {
  Position,
  PlayerAttributeValues,
  GoalkeeperPlayerAttributes,
  OutfieldPlayerAttributes,
} from './types';

export interface PlayerAttributeSeed {
  id: string;
  name: string;
  position: Position;
  age: number;
  overall: number;
}

function hashValue(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function variation(seed: string, attribute: string, range = 5): number {
  return (hashValue(`${seed}:${attribute}`) % (range * 2 + 1)) - range;
}

function clampAttribute(value: number): number {
  return Math.max(12, Math.min(99, Math.round(value)));
}

function profileRating(profile: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = profile[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 100) {
      return Math.round(value);
    }
  }
  return null;
}

/**
 * Upgrades a saved five-value profile to the six-value schema. Missing stamina
 * is deliberately neutral (60), so old NPC profiles keep their prior behavior.
 */
export function normalizePlayerAttributes(value: unknown): PlayerAttributeValues | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const profile = value as Record<string, unknown>;
  const stamina = profileRating(profile, 'stamina', 'resistance', 'resistencia', 'endurance', 'physical') ?? 60;

  if (profile.kind === 'GOALKEEPER') {
    const saves = profileRating(profile, 'saves');
    const anticipation = profileRating(profile, 'anticipation');
    const ballDistribution = profileRating(profile, 'ballDistribution', 'ball_distribution');
    const aerial = profileRating(profile, 'aerial');
    const tactical = profileRating(profile, 'intensity', 'tactical');
    if ([saves, anticipation, ballDistribution, aerial, tactical].some((rating) => rating === null)) return undefined;
    return {
      kind: 'GOALKEEPER', saves: saves!, anticipation: anticipation!,
      ballDistribution: ballDistribution!, aerial: aerial!, tactical: tactical!, stamina,
    };
  }

  if (profile.kind === 'OUTFIELD') {
    const attacking = profileRating(profile, 'shooting', 'attacking');
    const creativity = profileRating(profile, 'passing', 'creativity');
    const defending = profileRating(profile, 'defending');
    const technical = profileRating(profile, 'dribbling', 'technical');
    const tactical = profileRating(profile, 'intensity', 'tactical');
    if ([attacking, creativity, defending, technical, tactical].some((rating) => rating === null)) return undefined;
    return {
      kind: 'OUTFIELD', attacking: attacking!, creativity: creativity!,
      defending: defending!, technical: technical!, tactical: tactical!, stamina,
    };
  }
  return undefined;
}

export function isValidPlayerAttributes(value: unknown): value is PlayerAttributeValues {
  const normalized = normalizePlayerAttributes(value);
  if (!normalized) return false;
  return typeof (value as Record<string, unknown>).stamina === 'number' &&
    Number.isFinite((value as Record<string, number>).stamina) &&
    (value as Record<string, number>).stamina >= 1 &&
    (value as Record<string, number>).stamina <= 100;
}

/** Creates a stable in-world attribute profile from the player's level, age and position. */
export function generatePlayerAttributes(player: PlayerAttributeSeed): PlayerAttributeValues {
  // Calibrated profiles for elite forwards. Sofascore does not publish these six
  // attributes as a single rating; these values translate observable match data
  // into a balanced 0-100 game scale rather than treating percentiles as ratings.
  const calibratedProfiles: Record<string, OutfieldPlayerAttributes> = {
    rodrygo: { kind: 'OUTFIELD', attacking: 82, creativity: 86, defending: 52, technical: 85, tactical: 76, stamina: 78 },
    vinicius: { kind: 'OUTFIELD', attacking: 89, creativity: 80, defending: 45, technical: 95, tactical: 79, stamina: 84 },
    haaland: { kind: 'OUTFIELD', attacking: 98, creativity: 72, defending: 42, technical: 78, tactical: 77, stamina: 80 },
  };
  const calibrated = calibratedProfiles[player.id];
  if (calibrated && player.position !== 'GOL') return { ...calibrated };

  const seed = `${player.id}:${player.name}`;
  const rawOverall = Number.isFinite(player.overall) ? player.overall : 60;
  const age = Number.isFinite(player.age) ? player.age : 24;
  const level = Math.max(35, Math.min(96, rawOverall));
  const ageTacticalBonus = age >= 29 ? Math.min(4, Math.floor((age - 27) / 2)) : 0;
  const youthTechnicalBonus = age <= 22 ? 2 : 0;

  if (player.position === 'GOL') {
    const attributes: GoalkeeperPlayerAttributes = {
      kind: 'GOALKEEPER',
      saves: clampAttribute(level + 3 + variation(seed, 'saves', 4)),
      anticipation: clampAttribute(level + variation(seed, 'anticipation', 5)),
      ballDistribution: clampAttribute(level - 5 + variation(seed, 'distribution', 7)),
      aerial: clampAttribute(level - 2 + variation(seed, 'aerial', 6)),
      tactical: clampAttribute(level + ageTacticalBonus + variation(seed, 'tactical', 4)),
      stamina: clampAttribute(level - 5 + variation(seed, 'stamina', 5)),
    };
    return attributes;
  }

  const roleOffsets: Record<Exclude<Position, 'GOL'>, Record<keyof Omit<OutfieldPlayerAttributes, 'kind'>, number>> = {
    ATA: { attacking: 8, creativity: 0, defending: -21, technical: 3, tactical: -3, stamina: 2 },
    MEI: { attacking: -5, creativity: 8, defending: -13, technical: 4, tactical: 3, stamina: 1 },
    VOL: { attacking: -14, creativity: 1, defending: 8, technical: -2, tactical: 7, stamina: 6 },
    ZAG: { attacking: -25, creativity: -11, defending: 11, technical: -7, tactical: 8, stamina: 3 },
  };

  const offsets = roleOffsets[player.position];
  const attributes: OutfieldPlayerAttributes = {
    kind: 'OUTFIELD',
    attacking: clampAttribute(level + offsets.attacking + variation(seed, 'attacking', 5)),
    creativity: clampAttribute(level + offsets.creativity + variation(seed, 'creativity', 5)),
    defending: clampAttribute(level + offsets.defending + variation(seed, 'defending', 5)),
    technical: clampAttribute(level + offsets.technical + youthTechnicalBonus + variation(seed, 'technical', 5)),
    tactical: clampAttribute(level + offsets.tactical + ageTacticalBonus + variation(seed, 'tactical', 5)),
    stamina: clampAttribute(level + offsets.stamina + variation(seed, 'stamina', 5)),
  };

  // Give each player a distinct standout quality instead of creating identical position templates.
  const specialties: Record<Exclude<Position, 'GOL'>, Array<keyof Omit<OutfieldPlayerAttributes, 'kind'>>> = {
    ATA: ['attacking', 'technical', 'stamina'],
    MEI: ['creativity', 'technical', 'stamina'],
    VOL: ['defending', 'tactical', 'stamina'],
    ZAG: ['defending', 'tactical', 'stamina'],
  };
  const specialty = specialties[player.position][hashValue(`${seed}:specialty`) % specialties[player.position].length];
  attributes[specialty] = clampAttribute(attributes[specialty] + 3 + (hashValue(`${seed}:boost`) % 4));

  return attributes;
}
