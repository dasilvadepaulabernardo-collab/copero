import { getPlayerLevel } from './engine';
import { PlayerStats, Position, SeasonRecord } from './types';

export interface PlayerOverallHistoryPoint {
  season: number;
  seasonLabel: string;
  overall: number | null;
}

export interface PlayerOverallHistoryResult {
  points: PlayerOverallHistoryPoint[];
  /** Completed seasons from legacy saves that do not have an attribute snapshot. */
  missingSnapshotCount: number;
}

function hasPlayerStatsSnapshot(value: unknown): value is PlayerStats {
  if (!value || typeof value !== 'object') return false;
  const stats = value as Partial<PlayerStats>;
  return (
    ['attacking', 'creativity', 'defending', 'technical', 'tactical'] as const
  ).every((key) => typeof stats[key] === 'number' && Number.isFinite(stats[key]));
}

/**
 * Builds one Overall point per completed season plus the player's live Overall.
 * Historical OVR values use the exact same position-weighted calculation as
 * the career engine. Old saves without attribute snapshots remain visible as
 * gaps instead of receiving invented/reconstructed values.
 */
export function buildPlayerOverallHistory(
  history: SeasonRecord[],
  currentSeason: number,
  currentStats: PlayerStats,
  position: Position
): PlayerOverallHistoryResult {
  const completedSeasons = new Map<number, SeasonRecord>();

  // Career history is newest-first. Keep the first record if a legacy save
  // happens to contain a duplicate season entry.
  for (const record of history) {
    if (
      Number.isInteger(record.season) &&
      record.season > 0 &&
      record.season < currentSeason &&
      !completedSeasons.has(record.season)
    ) {
      completedSeasons.set(record.season, record);
    }
  }

  const orderedRecords = [...completedSeasons.values()].sort(
    (a, b) => a.season - b.season
  );
  const points: PlayerOverallHistoryPoint[] = orderedRecords.map((record) => ({
    season: record.season,
    seasonLabel: `T${record.season}`,
    overall: hasPlayerStatsSnapshot(record.attributes)
      ? getPlayerLevel(record.attributes, position)
      : null,
  }));

  points.push({
    season: currentSeason,
    seasonLabel: `T${currentSeason} · Atual`,
    overall: getPlayerLevel(currentStats, position),
  });

  return {
    points,
    missingSnapshotCount: points.filter(
      (point) => point.season !== currentSeason && point.overall === null
    ).length,
  };
}
