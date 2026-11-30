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

export function isValidPlayerAttributes(value: unknown): value is PlayerAttributeValues {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Record<string, unknown>;
  const keys = profile.kind === 'GOALKEEPER'
    ? ['saves', 'anticipation', 'ballDistribution', 'aerial', 'tactical']
    : profile.kind === 'OUTFIELD'
      ? ['attacking', 'creativity', 'defending', 'technical', 'tactical']
      : [];
  return keys.length === 5 && keys.every((key) => {
    const rating = profile[key];
    return typeof rating === 'number' && Number.isFinite(rating) && rating >= 1 && rating <= 100;
  });
}

/** Creates a stable in-world attribute profile from the player's level, age and position. */
export function generatePlayerAttributes(player: PlayerAttributeSeed): PlayerAttributeValues {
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
    };
    return attributes;
  }

  const roleOffsets: Record<Exclude<Position, 'GOL'>, Record<keyof Omit<OutfieldPlayerAttributes, 'kind'>, number>> = {
    ATA: { attacking: 8, creativity: 0, defending: -21, technical: 3, tactical: -3 },
    MEI: { attacking: -5, creativity: 8, defending: -13, technical: 4, tactical: 3 },
    VOL: { attacking: -14, creativity: 1, defending: 8, technical: -2, tactical: 7 },
    ZAG: { attacking: -25, creativity: -11, defending: 11, technical: -7, tactical: 8 },
  };

  const offsets = roleOffsets[player.position];
  const attributes: OutfieldPlayerAttributes = {
    kind: 'OUTFIELD',
    attacking: clampAttribute(level + offsets.attacking + variation(seed, 'attacking', 5)),
    creativity: clampAttribute(level + offsets.creativity + variation(seed, 'creativity', 5)),
    defending: clampAttribute(level + offsets.defending + variation(seed, 'defending', 5)),
    technical: clampAttribute(level + offsets.technical + youthTechnicalBonus + variation(seed, 'technical', 5)),
    tactical: clampAttribute(level + offsets.tactical + ageTacticalBonus + variation(seed, 'tactical', 5)),
  };

  // Give each player a distinct standout quality instead of creating identical position templates.
  const specialties: Record<Exclude<Position, 'GOL'>, Array<keyof Omit<OutfieldPlayerAttributes, 'kind'>>> = {
    ATA: ['attacking', 'technical', 'creativity'],
    MEI: ['creativity', 'technical', 'tactical'],
    VOL: ['defending', 'tactical', 'creativity'],
    ZAG: ['defending', 'tactical', 'technical'],
  };
  const specialty = specialties[player.position][hashValue(`${seed}:specialty`) % specialties[player.position].length];
  attributes[specialty] = clampAttribute(attributes[specialty] + 3 + (hashValue(`${seed}:boost`) % 4));

  return attributes;
}
