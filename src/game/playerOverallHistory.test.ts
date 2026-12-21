import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayerOverallHistory } from './playerOverallHistory';
import { PlayerStats, SeasonRecord } from './types';

const stats: PlayerStats = {
  attacking: 80,
  creativity: 70,
  defending: 50,
  technical: 75,
  tactical: 65,
  stamina: 60,
};

function seasonRecord(season: number, attributes?: PlayerStats): SeasonRecord {
  return {
    season,
    age: 17 + season,
    clubId: 'club-test',
    clubName: 'Clube Teste',
    division: 1,
    matches: 20,
    minutesPlayed: 1500,
    goals: 10,
    assists: 5,
    cleanSheets: 0,
    avgRating: 7,
    leaguePosition: 5,
    trophiesWon: [],
    ...(attributes ? { attributes } : {}),
  };
}

test('builds an ordered Overall timeline and appends the current live season', () => {
  const result = buildPlayerOverallHistory(
    [seasonRecord(2, { ...stats, attacking: 75 }), seasonRecord(1, stats)],
    3,
    { ...stats, attacking: 85 },
    'ATA'
  );

  assert.deepEqual(result.points.map((point) => point.season), [1, 2, 3]);
  assert.equal(result.points[0].overall, 72);
  assert.equal(result.points[1].overall, 70);
  assert.equal(result.points[2].seasonLabel, 'T3 · Atual');
  assert.equal(result.points[2].overall, 74);
  assert.equal(result.missingSnapshotCount, 0);
});

test('keeps legacy seasons visible without inventing historical Overall values', () => {
  const result = buildPlayerOverallHistory(
    [seasonRecord(3), seasonRecord(2, stats), seasonRecord(1)],
    4,
    stats,
    'ATA'
  );

  assert.deepEqual(
    result.points.map((point) => point.overall === null ? 'missing' : point.overall),
    ['missing', 72, 'missing', 72]
  );
  assert.equal(result.missingSnapshotCount, 2);
});

test('calculates Overall using the active position weights', () => {
  const attackingOverall = buildPlayerOverallHistory([], 1, stats, 'ATA').points[0].overall;
  const defendingOverall = buildPlayerOverallHistory([], 1, stats, 'ZAG').points[0].overall;

  assert.notEqual(attackingOverall, defendingOverall);
});

test('does not duplicate the current season if a malformed save contains it in history', () => {
  const result = buildPlayerOverallHistory(
    [seasonRecord(2, stats), seasonRecord(1, stats)],
    2,
    { ...stats, attacking: 90 },
    'ATA'
  );

  assert.deepEqual(result.points.map((point) => point.season), [1, 2]);
  assert.equal(result.points[1].overall, 76);
});


test('migrates legacy five-attribute season snapshots with neutral stamina', () => {
  const legacyStats = {
    attacking: stats.attacking,
    creativity: stats.creativity,
    defending: stats.defending,
    technical: stats.technical,
    tactical: stats.tactical,
  } as PlayerStats;
  const result = buildPlayerOverallHistory(
    [seasonRecord(1, legacyStats)],
    2,
    stats,
    'ATA'
  );

  assert.equal(result.points[0].overall, getExpectedLegacyOverall());
  assert.equal(result.missingSnapshotCount, 0);
});

function getExpectedLegacyOverall(): number {
  return buildPlayerOverallHistory([], 1, { ...stats, stamina: 60 }, 'ATA').points[0].overall!;
}
