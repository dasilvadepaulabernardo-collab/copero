import type { LiveMatchState } from './types';
import { cryptoRandom } from './rng';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function calculate2d6SuccessRate(requiredRoll: number): number {
  if (requiredRoll <= 2) return 100;
  if (requiredRoll > 12) return 0;
  let winningCombos = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      if (d1 + d2 >= requiredRoll) {
        winningCombos += 1;
      }
    }
  }
  return Math.round((winningCombos / 36) * 100);
}

export function roll2d6(rng: () => number = cryptoRandom): {
  dice: [number, number];
  sum: number;
} {
  const d1 = clamp(Math.floor(rng() * 6) + 1, 1, 6);
  const d2 = clamp(Math.floor(rng() * 6) + 1, 1, 6);
  return { dice: [d1, d2], sum: d1 + d2 };
}

export function shouldTriggerRealtimeDecision(
  match: LiveMatchState,
  nextMinute: number,
  stepMinutes: number = 1.5,
  rng: () => number = cryptoRandom
): boolean {
  if (match.playerRedCard) return false;
  if (nextMinute < 6 || nextMinute >= 89) return false;

  // A full match should offer several meaningful moments, not just one.
  // Cap the total and require breathing room so menus do not arrive back-to-back.
  const triggeredMinutes = match.decisionMinutesTriggered ?? [];
  if (triggeredMinutes.length >= 4) return false;
  const lastTriggeredMinute = triggeredMinutes[triggeredMinutes.length - 1];
  if (lastTriggeredMinute !== undefined && nextMinute - lastTriggeredMinute < 12) return false;

  const scoreDiff = Math.abs(match.homeGoals - match.awayGoals);
  const tensionBoost =
    (match.isKnockout ? 0.015 : 0) +
    (scoreDiff <= 1 && nextMinute >= 62 ? 0.02 : 0) +
    (nextMinute >= 28 ? 0.025 : 0);

  // Approximate 2-4 moments in a 90-minute appearance. The late-match tension
  // boost raises the likelihood without forcing identical event timestamps.
  const per15MinChance = clamp(0.04 + tensionBoost, 0.035, 0.12);
  const scaledChance = 1 - Math.pow(1 - per15MinChance, Math.max(0.5, stepMinutes / 1.5));
  return rng() < scaledChance;
}
