import type { CareerState, LiveMatchState } from './types';

export type MatchCondition = 'VERY_GOOD' | 'GOOD' | 'NORMAL' | 'POOR' | 'VERY_POOR';

export interface MatchConditionProfile {
  condition: MatchCondition;
  arrows: string;
  label: string;
  description: string;
  tone: 'excellent' | 'positive' | 'neutral' | 'warning' | 'danger';
  /** A small temporary modifier applied to the player's 2D6 execution target. */
  rollBonus: number;
}

/**
 * Rest is simulated day by day. Two energy points per calendar day means a
 * full 7-day week restores the usual 14-point match cost, while midweek
 * congestion still accumulates fatigue.
 */
export function recoverEnergyBetweenMatches(currentEnergy: number, restDays: number, stamina = 60): number {
  const safeRestDays = Math.max(0, Math.min(30, Math.floor(Number.isFinite(restDays) ? restDays : 0)));
  const safeStamina = Math.max(1, Math.min(100, Number.isFinite(stamina) ? stamina : 60));
  // Neutral stamina keeps the original +2 energy/day rule exactly unchanged.
  const recoveryPerDay = 2 * (1 + (safeStamina - 60) * 0.0075);
  const recovery = safeRestDays * recoveryPerDay;
  return Math.max(0, Math.min(100, Math.round(currentEnergy + recovery)));
}

/** Match load scales with minutes played; stamina 60 preserves the original 14/90 rate. */
export function calculateMatchEnergyCost(minutesPlayed: number, stamina = 60): number {
  const minutes = Math.max(0, Math.min(90, Number.isFinite(minutesPlayed) ? minutesPlayed : 0));
  const safeStamina = Math.max(1, Math.min(100, Number.isFinite(stamina) ? stamina : 60));
  const costMultiplier = Math.max(0.75, Math.min(1.25, 1 - (safeStamina - 60) * 0.005));
  return Math.round((minutes / 90) * 14 * costMultiplier);
}

/** Late-match execution modifier; stamina 60 is neutral and leaves old match rolls intact. */
export function getLateMatchStaminaModifier(stamina: number, minute: number): number {
  const safeStamina = Math.max(1, Math.min(100, Number.isFinite(stamina) ? stamina : 60));
  const fatigueProgress = Math.max(0, Math.min(1, (minute - 55) / 35));
  return Math.round(Math.max(-6, Math.min(4, (safeStamina - 60) * 0.1 * fatigueProgress)));
}

const CONDITION_PROFILES: Record<MatchCondition, MatchConditionProfile> = {
  VERY_GOOD: {
    condition: 'VERY_GOOD', arrows: '↑↑', label: 'Excelente',
    description: 'O jogador chega em uma condição acima do normal.',
    tone: 'excellent', rollBonus: 1,
  },
  GOOD: {
    condition: 'GOOD', arrows: '↑', label: 'Boa',
    description: 'A preparação recente favorece uma atuação consistente.',
    tone: 'positive', rollBonus: 0,
  },
  NORMAL: {
    condition: 'NORMAL', arrows: '→', label: 'Normal',
    description: 'O jogador está dentro da sua condição habitual.',
    tone: 'neutral', rollBonus: 0,
  },
  POOR: {
    condition: 'POOR', arrows: '↓', label: 'Baixa',
    description: 'O momento recente pede mais cuidado na execução.',
    tone: 'warning', rollBonus: 0,
  },
  VERY_POOR: {
    condition: 'VERY_POOR', arrows: '↓↓', label: 'Muito baixa',
    description: 'A condição atual pode dificultar ações exigentes.',
    tone: 'danger', rollBonus: -1,
  },
};

export function getMatchConditionProfile(condition: MatchCondition | undefined): MatchConditionProfile {
  return CONDITION_PROFILES[condition ?? 'NORMAL'];
}

/**
 * PES-inspired matchday condition. It is a temporary match state, not a
 * permanent attribute: energy, morale, recent ratings and recent results all
 * contribute, with a small seeded variation to avoid identical arrows forever.
 */
export function calculateMatchdayCondition(
  career: Pick<CareerState, 'energy' | 'morale' | 'recentRatings' | 'recentForm'>,
  rng: () => number = Math.random
): MatchCondition {
  const recentRatings = (career.recentRatings ?? []).slice(0, 4);
  const ratingScore = recentRatings.length > 0
    ? recentRatings.reduce((sum, entry) => sum + entry.rating, 0) / recentRatings.length * 10
    : 65;
  const formValues = (career.recentForm ?? []).slice(0, 4).map((result) =>
    result === 'V' ? 86 : result === 'E' ? 62 : 38
  );
  const formScore = formValues.length > 0
    ? formValues.reduce((sum, value) => sum + value, 0) / formValues.length
    : 55;
  const score =
    Math.max(0, Math.min(100, career.energy)) * 0.32 +
    Math.max(0, Math.min(100, career.morale)) * 0.18 +
    Math.max(0, Math.min(100, ratingScore)) * 0.30 +
    formScore * 0.20 +
    (rng() - 0.5) * 10;

  if (score >= 86) return 'VERY_GOOD';
  if (score >= 72) return 'GOOD';
  if (score >= 52) return 'NORMAL';
  if (score >= 38) return 'POOR';
  return 'VERY_POOR';
}

const TEAMWORK_ACTIONS = new Set([
  'through-pass',
  'cross',
  'lay-off',
  'wall-pass',
  'switch-play',
  'build-from-back',
  'attack-space',
  'offer-support',
  'create-lane',
  'protect-shape',
  'step-forward',
]);

/** High familiarity slightly helps coordinated actions; low familiarity makes them harder. */
export function getTeamworkRollAdjustment(actionKey: string, chemistry: number): number {
  if (!TEAMWORK_ACTIONS.has(actionKey)) return 0;
  if (chemistry >= 82) return -1;
  if (chemistry <= 28) return 1;
  return 0;
}

/**
 * Familiarity grows slowly through continuity and collective results. Individual
 * goals alone do not dominate it; minutes, team result and overall performance do.
 */
export function calculateTeamChemistryAfterMatch(
  currentChemistry: number | undefined,
  match: Pick<LiveMatchState, 'minutesPlayed' | 'playerRating' | 'playerAssists' | 'playerKeyPlays' | 'playerRedCard'>,
  outcome: 'V' | 'E' | 'D'
): number {
  const current = Math.max(0, Math.min(100, currentChemistry ?? 52));
  let delta = match.minutesPlayed >= 45 ? 0.22 : match.minutesPlayed >= 15 ? 0.10 : 0;
  if (outcome === 'V') delta += 0.22;
  else if (outcome === 'E') delta += 0.08;
  else delta -= 0.20;
  if (match.playerRating >= 7.5) delta += 0.16;
  else if (match.playerRating < 5.6) delta -= 0.35;
  if (match.playerAssists > 0 || match.playerKeyPlays >= 3) delta += 0.10;
  if (match.playerRedCard) delta -= 0.25;
  return Math.round(Math.max(15, Math.min(100, current + Math.max(-0.55, Math.min(0.65, delta)))));
}

/** A new club starts with partial familiarity, while preserving the player's experience. */
export function resetTeamChemistryForTransfer(currentChemistry: number | undefined): number {
  const current = Math.max(0, Math.min(100, currentChemistry ?? 52));
  return Math.round(Math.max(42, Math.min(58, 40 + current * 0.18)));
}

export function recoverTeamChemistryForNewSeason(currentChemistry: number | undefined): number {
  return Math.round(Math.max(15, Math.min(100, (currentChemistry ?? 52) + 1.5)));
}

export function getLiveMatchConditionRollBonus(match: Pick<LiveMatchState, 'preMatchCondition'>): number {
  return getMatchConditionProfile(match.preMatchCondition).rollBonus;
}
