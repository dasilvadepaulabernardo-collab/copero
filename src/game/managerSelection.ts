import type { Position } from './types';

export interface SelectionCandidate {
  overall: number;
  age: number;
  position: Position;
  recentFormRating?: number;
  energy?: number;
  injuredDays?: number;
}

/** Coach selection score: ability leads, but form, availability and development stage matter. */
export function getManagerSelectionScore(player: SelectionCandidate, competitionImportance = 1): number {
  if ((player.injuredDays ?? 0) > 0) return Number.NEGATIVE_INFINITY;
  const age = player.age;
  const ageAdjustment = age < 18 ? -5 : age < 20 ? -3.5 : age < 22 ? -1.5 : age <= 29 ? 1 : age <= 32 ? 0 : -1.5 - (age - 32) * 0.6;
  const form = player.recentFormRating == null ? 0 : Math.max(-4, Math.min(4, (player.recentFormRating - 6.5) * 2));
  const energy = player.energy == null ? 0 : Math.max(-5, Math.min(2, (player.energy - 70) * 0.12));
  const youthPressure = age < 21 ? Math.max(0, competitionImportance - 1) * -1.5 : 0;
  return player.overall + ageAdjustment + form + energy + youthPressure;
}
