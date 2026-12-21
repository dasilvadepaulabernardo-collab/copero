import type { MatchSpatialAction } from './types';
import { getTeamAttackingDirection } from './tacticalPositioning';
import type { PostMatchPlayerEntry } from './matchPlayerProfiles';

export interface PitchPoint {
  x: number;
  y: number;
}

export interface PassMapAction {
  from: PitchPoint;
  to: PitchPoint;
  successful: boolean;
}

export interface DribbleMapAction {
  at: PitchPoint;
  successful: boolean;
}

export type DefensiveActionKind = 'tackle' | 'interception' | 'clearance' | 'aerial' | 'blocksRecoveries';
export interface DefensiveMapAction {
  at: PitchPoint;
  kind: DefensiveActionKind;
}

export interface ShotMapAction {
  at: PitchPoint;
  onTarget: boolean;
  goal: boolean;
}

export interface PlayerMatchMaps {
  heat: PitchPoint[];
  passes: PassMapAction[];
  dribbles: DribbleMapAction[];
  defending: DefensiveMapAction[];
  shots: ShotMapAction[];
  totals: {
    touches: number;
    passes: number;
    completedPasses: number;
    failedPasses: number;
    dribbles: number;
    completedDribbles: number;
    failedDribbles: number;
    defensiveActions: number;
    shots: number;
    shotsOnTarget: number;
    shotsOffTarget: number;
    defensiveByKind: Record<DefensiveActionKind, number>;
  };
}

const clamp = (value: number, min = 3, max = 97) => Math.max(min, Math.min(max, value));

/**
 * Player maps always use the player's attacking perspective: their own goal is
 * on the left and the opponent's goal is on the right. Raw match coordinates
 * are physical pitch coordinates and therefore flip at halftime.
 */
function attackingPerspectiveX(x: number, team: MatchSpatialAction['team'], minute: number): number {
  const direction = getTeamAttackingDirection(team === 'HOME', minute);
  return clamp(direction === 1 ? x : 100 - x);
}

const point = (action: MatchSpatialAction): PitchPoint => ({
  x: attackingPerspectiveX(action.x, action.team, action.minute),
  y: clamp(action.y),
});

function safeCount(value: number | undefined, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value as number)) : fallback;
}

function pickTrackingPoint(
  index: number,
  count: number,
  tracking: MatchSpatialAction[],
  fallback: MatchSpatialAction[],
  playerId: string,
): { at: PitchPoint; minute: number } {
  const pool = tracking.length ? tracking : fallback;
  if (pool.length) {
    const sourceIndex = Math.min(pool.length - 1, Math.floor(((index + 0.5) / Math.max(1, count)) * pool.length));
    const sample = pool[sourceIndex];
    // Dense event maps need visible separation. Spread repeated actions around
    // the tracked location in a deterministic spiral so 60+ passes do not
    // collapse into a handful of indistinguishable SVG strokes.
    const angle = index * 2.399963229728653;
    const radius = Math.min(11, 1.4 + Math.sqrt(index + 1) * 1.15);
    const at = point({ ...sample, x: clamp(sample.x + Math.cos(angle) * radius), y: clamp(sample.y + Math.sin(angle) * radius) });
    return { at, minute: sample.minute };
  }

  // Legacy/partial saves may have statistics but no spatial snapshots. Keep the
  // map complete and reproducible, using a stable positional fallback rather
  // than silently displaying fewer actions than the match statistics.
  let hash = 2166136261;
  for (const char of `${playerId}:${index}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const normalized = hash >>> 0;
  return {
    at: { x: 12 + (normalized % 7600) / 100, y: 8 + ((normalized >>> 8) % 8400) / 100 },
    minute: Math.max(1, Math.min(90, Math.round(((index + 1) / Math.max(1, count)) * 90))),
  };
}

function outcomesWithRecordedFlags<T extends boolean | undefined>(
  recorded: Array<T>,
  total: number,
  successfulTotal: number,
): boolean[] {
  const count = Math.max(0, total);
  const result = Array<boolean | undefined>(count).fill(undefined);
  const explicit = Math.min(count, recorded.length);
  for (let index = 0; index < explicit; index += 1) {
    if (typeof recorded[index] === 'boolean') result[index] = recorded[index] as boolean;
  }
  const fixedTrue = result.filter((value) => value === true).length;
  const fixedFalse = result.filter((value) => value === false).length;
  let remainingTrue = Math.max(0, Math.min(count - fixedTrue - fixedFalse, successfulTotal - fixedTrue));
  for (let index = 0; index < count; index += 1) {
    if (result[index] !== undefined) continue;
    result[index] = remainingTrue > 0;
    if (remainingTrue > 0) remainingTrue -= 1;
  }
  return result as boolean[];
}

function coordinatesForType(
  type: MatchSpatialAction['type'],
  index: number,
  count: number,
  actions: MatchSpatialAction[],
  tracking: MatchSpatialAction[],
  playerId: string,
): { at: PitchPoint; minute: number; source?: MatchSpatialAction } {
  const matching = actions.filter((action) => action.type === type);
  const source = matching[index];
  if (source) return { at: point(source), minute: source.minute, source };
  return pickTrackingPoint(index, count, tracking, actions, playerId);
}

/**
 * Builds a complete map ledger from the same aggregate match metrics shown in
 * the stat panel. Recorded engine tracking snapshots provide the spatial
 * locations; the statistics are the source of truth for event counts/results.
 * This prevents an arbitrary sample of map events from disagreeing with 90'
 * match totals (e.g. 55/62 passes being rendered as 4/6).
 */
export function buildPlayerMatchMaps(entry: PostMatchPlayerEntry, _fixtureId = 'match'): PlayerMatchMaps {
  const actions = entry.spatialActions ?? [];
  const tracking = actions.filter((action) => action.type === 'TOUCH').sort((a, b) => a.minute - b.minute);
  const heat = (tracking.length ? tracking : actions).map(point);
  const attacking = entry.stats.attacking;
  const creativity = entry.stats.creativity;
  const defendingStats = entry.stats.defending;

  const passCount = safeCount(creativity.passesAttempted);
  const completedPasses = Math.min(passCount, safeCount(creativity.passesCompleted));
  const recordedPasses = actions.filter((action) => action.type === 'PASS');
  const passOutcomes = outcomesWithRecordedFlags(recordedPasses.map((action) => action.successful), passCount, completedPasses);
  const passes: PassMapAction[] = Array.from({ length: passCount }, (_, index) => {
    const origin = coordinatesForType('PASS', index, passCount, actions, tracking, entry.id);
    const destinationSource = origin.source?.endX !== undefined && origin.source.endY !== undefined
      ? {
          x: attackingPerspectiveX(origin.source.endX, origin.source.team, origin.source.minute),
          y: clamp(origin.source.endY),
        }
      : undefined;
    const direction = index % 5 === 0 ? -1 : index % 3 === 0 ? 0 : 1;
    const destination = destinationSource ?? {
      x: clamp(origin.at.x + direction * (7 + (index % 6) * 2)),
      y: clamp(origin.at.y + ((index % 4) - 1.5) * 4),
    };
    return { from: origin.at, to: destination, successful: passOutcomes[index] };
  });

  const dribbleCount = Math.max(safeCount(attacking.dribbleAttempts), safeCount(attacking.dribblesCompleted));
  const completedDribbles = Math.min(dribbleCount, safeCount(attacking.dribblesCompleted));
  const recordedDribbles = actions.filter((action) => action.type === 'DRIBBLE');
  const dribbleOutcomes = outcomesWithRecordedFlags(recordedDribbles.map((action) => action.successful), dribbleCount, completedDribbles);
  const dribbles: DribbleMapAction[] = Array.from({ length: dribbleCount }, (_, index) => ({
    at: coordinatesForType('DRIBBLE', index, dribbleCount, actions, tracking, entry.id).at,
    successful: dribbleOutcomes[index],
  }));

  // `shots` on the post-match entry is a legacy-safe fallback: some decision
  // outcomes increment shotsOnTarget before shotsTotal is materialized.
  // The detailed match stat line is canonical. `entry.shots` is a legacy summary
  // and may be stale after a partial/older save; using Math.max with it can draw
  // phantom shots or hide a real zero-shot line.
  const shotsCount = Math.max(safeCount(attacking.shotsTotal), safeCount(attacking.shotsOnTarget) + safeCount(attacking.shotsOffTarget), safeCount(attacking.shotsOnTarget));
  const shotsOnTarget = Math.min(shotsCount, Math.max(safeCount(attacking.goals), safeCount(attacking.shotsOnTarget)));
  const goalCount = Math.min(shotsOnTarget, safeCount(attacking.goals));
  const shotMinimumTerritory: Record<PostMatchPlayerEntry['position'], number> = {
    GOL: 50, ZAG: 64, VOL: 66, MEI: 68, ATA: 72,
  };
  const recordedShots = actions.filter((action) => action.type === 'SHOT');
  const shotOutcomes = outcomesWithRecordedFlags(recordedShots.map((action) => action.onTarget || action.goal), shotsCount, shotsOnTarget);
  const recordedGoals = outcomesWithRecordedFlags(recordedShots.map((action) => action.goal), shotsCount, goalCount);
  const shots: ShotMapAction[] = Array.from({ length: shotsCount }, (_, index) => {
    const location = coordinatesForType('SHOT', index, shotsCount, actions, tracking, entry.id);
    // `coordinatesForType` already converts physical coordinates to the
    // player's attacking perspective, so shots stay on the same visual end in
    // both halves and regardless of home/away status.
    const territory = location.at.x;
    // Old saves and decision events may have used the live ball location (often
    // midfield) as the shot origin. Keep the shot on the opponent's side while
    // retaining its lane and the role-specific minimum shooting territory.
    const safeTerritory = clamp(Math.max(territory, shotMinimumTerritory[entry.position]), 4, 96);
    const at = { x: safeTerritory, y: clamp(location.at.y, 12, 88) };
    return { at, onTarget: shotOutcomes[index] || recordedGoals[index], goal: recordedGoals[index] };
  });

  const defensiveByKind: Record<DefensiveActionKind, number> = {
    tackle: safeCount(defendingStats.tacklesWon),
    interception: safeCount(defendingStats.interceptions),
    clearance: safeCount(defendingStats.clearances),
    aerial: safeCount(defendingStats.aerialDuelsWon),
    // The engine exposes blocks and recoveries as one combined statistic.
    // Keep the category combined rather than fabricating a split the source
    // data cannot support. Every counted action still gets a map marker.
    blocksRecoveries: safeCount(defendingStats.blocksAndRecoveries),
  };
  const defending: DefensiveMapAction[] = [];
  (Object.keys(defensiveByKind) as DefensiveActionKind[]).forEach((kind) => {
    const count = defensiveByKind[kind];
    for (let index = 0; index < count; index += 1) {
      const type: MatchSpatialAction['type'] = kind === 'tackle' ? 'TACKLE'
        : kind === 'interception' ? 'INTERCEPTION'
          : kind === 'clearance' ? 'CLEARANCE'
            : kind === 'aerial' ? 'AERIAL'
              : 'BLOCK';
      defending.push({
        at: coordinatesForType(type, index, count, actions, tracking, `${entry.id}:${kind}`).at,
        kind,
      });
    }
  });

  return {
    heat,
    passes,
    dribbles,
    defending,
    shots,
    totals: {
      touches: heat.length,
      passes: passCount,
      completedPasses,
      failedPasses: passCount - completedPasses,
      dribbles: dribbleCount,
      completedDribbles,
      failedDribbles: dribbleCount - completedDribbles,
      defensiveActions: defending.length,
      shots: shotsCount,
      shotsOnTarget,
      shotsOffTarget: shotsCount - shotsOnTarget,
      defensiveByKind,
    },
  };
}
