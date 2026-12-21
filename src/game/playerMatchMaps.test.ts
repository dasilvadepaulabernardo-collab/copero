import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayerMatchMaps } from './playerMatchMaps';
import type { PostMatchPlayerEntry } from './matchPlayerProfiles';
import type { MatchSpatialAction } from './types';

const recordedActions: MatchSpatialAction[] = [];
for (let index = 0; index < 40; index += 1) {
  const fromX = 25 + (index % 8) * 5;
  const direction = index < 13 ? 1 : index < 26 ? -1 : 0;
  const toX = direction > 0 ? fromX + 12 : direction < 0 ? fromX - 12 : fromX + 2;
  recordedActions.push({ id: `pass-${index}`, minute: index + 1, playerId: 'map-test-player', playerName: 'Test Player', team: 'HOME', type: 'PASS', x: fromX, y: 20 + (index % 60), endX: toX, endY: 24 + (index % 55), successful: index < 34 });
}
for (let index = 0; index < 5; index += 1) recordedActions.push({ id: `dribble-${index}`, minute: 50 + index, playerId: 'map-test-player', playerName: 'Test Player', team: 'HOME', type: 'DRIBBLE', x: 45 + index, y: 35 + index, successful: index < 3 });
for (let index = 0; index < 3; index += 1) recordedActions.push({ id: `shot-${index}`, minute: 60 + index, playerId: 'map-test-player', playerName: 'Test Player', team: 'HOME', type: 'SHOT', x: 78 + index, y: 40 + index, onTarget: index < 2, goal: index === 0 });
for (const [type, count] of [['TACKLE', 2], ['INTERCEPTION', 1], ['RECOVERY', 3]] as const) {
  for (let index = 0; index < count; index += 1) recordedActions.push({ id: `${type}-${index}`, minute: 70 + index, playerId: 'map-test-player', playerName: 'Test Player', team: 'HOME', type, x: 35 + index, y: 50 + index, successful: true });
}

const entry: PostMatchPlayerEntry = {
  id: 'map-test-player', name: 'Test Player', clubId: 'test', position: 'MEI',
  rating: 7.4, minutesPlayed: 90, goals: 1, assists: 1, ownGoals: 0, saves: 0, shots: 3,
  isCareerPlayer: false, isGenerated: false, isStarter: true, yellowCards: 0, redCards: 0,
  ratingBreakdown: { shooting: 0.2, passing: 0.3, dribbling: 0.1, defending: 0, goalkeeping: 0 },
  spatialActions: recordedActions,
  stats: {
    attacking: { goals: 1, shotsTotal: 3, shotsOnTarget: 2, shotsOffTarget: 1, expectedGoals: 0.6, dribbleAttempts: 5, dribblesCompleted: 3, touchesInBox: 6 },
    creativity: { keyPasses: 2, assists: 1, expectedAssists: 0.4, passesAttempted: 40, passesCompleted: 34, progressivePasses: 5, crossesAndThroughBalls: 2 },
    defending: { tacklesWon: 2, interceptions: 1, clearances: 0, aerialDuelsWon: 0, blocksAndRecoveries: 3, duelsWon: 4, duelsTotal: 7 },
    goalkeeping: { saves: 0, shotsOnTargetFaced: 0, expectedGoalsOnTarget: 0, goalsConceded: 0, highClaims: 0, punches: 0 },
  },
};

test('match maps are reproducible for the same player and fixture', () => {
  assert.deepEqual(buildPlayerMatchMaps(entry, 'fixture-a'), buildPlayerMatchMaps(entry, 'fixture-a'));
});

test('match maps preserve action counts and valid pitch coordinates', () => {
  const maps = buildPlayerMatchMaps(entry, 'fixture-a');
  assert.equal(maps.totals.passes, 40);
  assert.equal(maps.totals.completedPasses, 34);
  assert.equal(maps.totals.failedPasses, 6);
  assert.equal(maps.totals.dribbles, 5);
  assert.equal(maps.totals.shots, 3);
  assert.equal(maps.totals.shotsOnTarget, 2);
  assert.equal(maps.totals.completedDribbles, 3);
  assert.equal(maps.passes.length, 40);
  assert.equal(maps.dribbles.length, 5);
  assert.equal(maps.shots.length, 3);
  for (const point of [...maps.heat, ...maps.passes.flatMap((pass) => [pass.from, pass.to]), ...maps.dribbles.map((dribble) => dribble.at), ...maps.defending.map((action) => action.at), ...maps.shots.map((shot) => shot.at)]) {
    assert.ok(point.x >= 4 && point.x <= 96);
    assert.ok(point.y >= 4 && point.y <= 96);
  }
});

test('all player maps are mirrored to a stable attacking-right perspective after halftime', () => {
  const cases: Array<{ id: string; minute: number; team: 'HOME' | 'AWAY'; fromX: number; endX: number }> = [
    { id: 'home-first', minute: 25, team: 'HOME', fromX: 78, endX: 88 },
    { id: 'home-second', minute: 70, team: 'HOME', fromX: 22, endX: 12 },
    { id: 'away-first', minute: 25, team: 'AWAY', fromX: 22, endX: 12 },
    { id: 'away-second', minute: 70, team: 'AWAY', fromX: 78, endX: 88 },
  ];

  for (const candidate of cases) {
    const action: MatchSpatialAction = {
      id: candidate.id,
      minute: candidate.minute,
      playerId: entry.id,
      playerName: entry.name,
      team: candidate.team,
      type: 'PASS',
      x: candidate.fromX,
      y: 45,
      endX: candidate.endX,
      endY: 47,
      successful: true,
    };
    const maps = buildPlayerMatchMaps({
      ...entry,
      spatialActions: [action],
      stats: {
        ...entry.stats,
        creativity: { ...entry.stats.creativity, passesAttempted: 1, passesCompleted: 1 },
      },
    }, candidate.id);
    assert.equal(maps.passes.length, 1);
    assert.ok(maps.passes[0].from.x >= 78, `${candidate.id} origin should be toward opponent goal, got ${maps.passes[0].from.x}`);
    assert.ok(maps.passes[0].to.x >= 88, `${candidate.id} destination should remain toward opponent goal, got ${maps.passes[0].to.x}`);
  }
});

test('passing map includes forward, lateral and backward circulation', () => {
  const maps = buildPlayerMatchMaps(entry, 'fixture-a');
  const directions = maps.passes.map((pass) => Math.sign(pass.to.x - pass.from.x));
  assert.ok(directions.some((direction) => direction > 0), 'expected forward passes');
  assert.ok(directions.some((direction) => direction < 0), 'expected backward passes');
  assert.ok(maps.passes.some((pass) => Math.abs(pass.to.x - pass.from.x) <= 5), 'expected lateral/vertical passes');
});

test('players without recorded actions return clean empty visual layers', () => {
  const quiet = {
    ...entry,
    spatialActions: [],
    stats: {
      ...entry.stats,
      attacking: { ...entry.stats.attacking, shotsTotal: 0, shotsOnTarget: 0, shotsOffTarget: 0, dribbleAttempts: 0, dribblesCompleted: 0 },
      creativity: { ...entry.stats.creativity, passesAttempted: 0, passesCompleted: 0 },
      defending: { ...entry.stats.defending, tacklesWon: 0, interceptions: 0, clearances: 0, blocksAndRecoveries: 0 },
    },
  };
  const maps = buildPlayerMatchMaps(quiet, 'fixture-b');
  assert.equal(maps.passes.length, 0);
  assert.equal(maps.dribbles.length, 0);
  assert.equal(maps.defending.length, 0);
  assert.equal(maps.shots.length, 0);
});


test('map event counts and outcomes always match the official player stat line', () => {
  const mismatch: PostMatchPlayerEntry = {
    ...entry,
    spatialActions: [
      ...recordedActions.filter((action) => action.type === 'PASS').slice(0, 4),
      ...recordedActions.filter((action) => action.type === 'DRIBBLE').slice(0, 1),
      ...recordedActions.filter((action) => action.type === 'RECOVERY').slice(0, 1),
      ...recordedActions.filter((action) => action.type === 'INTERCEPTION').slice(0, 1),
    ],
    stats: {
      ...entry.stats,
      attacking: {
        ...entry.stats.attacking,
        goals: 0,
        shotsTotal: 1,
        shotsOnTarget: 1,
        shotsOffTarget: 0,
        dribbleAttempts: 3,
        dribblesCompleted: 1,
      },
      creativity: { ...entry.stats.creativity, passesAttempted: 62, passesCompleted: 55 },
      defending: {
        ...entry.stats.defending,
        tacklesWon: 0,
        interceptions: 1,
        clearances: 1,
        aerialDuelsWon: 2,
        blocksAndRecoveries: 3,
      },
    },
  };

  const maps = buildPlayerMatchMaps(mismatch, 'fixture-stat-alignment');
  assert.equal(maps.passes.length, 62);
  assert.equal(maps.passes.filter((pass) => pass.successful).length, 55);
  assert.equal(maps.passes.filter((pass) => !pass.successful).length, 7);
  assert.equal(maps.dribbles.length, 3);
  assert.equal(maps.dribbles.filter((dribble) => dribble.successful).length, 1);
  assert.equal(maps.shots.length, 1);
  assert.equal(maps.shots.filter((shot) => shot.onTarget).length, 1);
  assert.equal(maps.defending.length, 7);
  assert.equal(maps.totals.defensiveByKind.interception, 1);
  assert.equal(maps.totals.defensiveByKind.clearance, 1);
  assert.equal(maps.totals.defensiveByKind.aerial, 2);
  assert.equal(maps.totals.defensiveByKind.blocksRecoveries, 3);
});


test('shot map prefers the detailed stat line over the stale entry summary count', () => {
  const partial = {
    ...entry,
    shots: 2,
    stats: {
      ...entry.stats,
      attacking: { ...entry.stats.attacking, shotsTotal: 0, shotsOnTarget: 2, shotsOffTarget: 0 },
    },
  };
  const maps = buildPlayerMatchMaps(partial, 'shot-fallback');
  assert.equal(maps.shots.length, 2);
  assert.equal(maps.totals.shotsOnTarget, 2);
  const staleSummary = { ...partial, stats: { ...partial.stats, attacking: { ...partial.stats.attacking, shotsTotal: 0, shotsOnTarget: 0, shotsOffTarget: 0 } } };
  assert.equal(buildPlayerMatchMaps(staleSummary, 'stale-shot-summary').shots.length, 0);
});

test('dense pass maps separate repeated markers so arrows remain individually visible', () => {
  const dense = {
    ...entry,
    spatialActions: recordedActions.filter((action) => action.type === 'TOUCH'),
    stats: {
      ...entry.stats,
      creativity: { ...entry.stats.creativity, passesAttempted: 66, passesCompleted: 59 },
    },
  };
  const maps = buildPlayerMatchMaps(dense, 'dense-passes');
  assert.equal(maps.passes.length, 66);
  assert.equal(maps.passes.filter((pass) => pass.successful).length, 59);
  assert.ok(new Set(maps.passes.map((pass) => `${pass.from.x.toFixed(2)}:${pass.from.y.toFixed(2)}`)).size > 50);
});


test('shot map moves legacy midfield decision coordinates into the attacking shooting lane', () => {
  const midfieldShot: MatchSpatialAction = {
    id: 'midfield-shot', minute: 32, playerId: entry.id, playerName: entry.name,
    team: 'HOME', type: 'SHOT', x: 50, y: 50, onTarget: true,
  };
  const withMidfieldShot = {
    ...entry,
    spatialActions: [midfieldShot],
    shots: 1,
    stats: {
      ...entry.stats,
      attacking: { ...entry.stats.attacking, shotsTotal: 1, shotsOnTarget: 1, shotsOffTarget: 0, goals: 0 },
    },
  };
  const maps = buildPlayerMatchMaps(withMidfieldShot, 'legacy-midfield-shot');
  assert.equal(maps.shots.length, 1);
  assert.ok(maps.shots[0].at.x >= 68, `home first-half shot should be in its attacking territory, got ${maps.shots[0].at.x}`);
  assert.ok(Math.abs(maps.shots[0].at.x - 50) > 16, 'shot must not remain in the centre circle');
});

test('shot map respects away-side attacking direction and second-half direction changes', () => {
  const awayFirstHalf: MatchSpatialAction = {
    id: 'away-first-half-shot', minute: 22, playerId: entry.id, playerName: entry.name,
    team: 'AWAY', type: 'SHOT', x: 50, y: 42, onTarget: true,
  };
  const homeSecondHalf: MatchSpatialAction = {
    id: 'home-second-half-shot', minute: 72, playerId: entry.id, playerName: entry.name,
    team: 'HOME', type: 'SHOT', x: 50, y: 58, onTarget: true,
  };
  for (const [action, fixtureId] of [[awayFirstHalf, 'away-first-half'], [homeSecondHalf, 'home-second-half']] as const) {
    const candidate = {
      ...entry,
      spatialActions: [action],
      shots: 1,
      stats: {
        ...entry.stats,
        attacking: { ...entry.stats.attacking, shotsTotal: 1, shotsOnTarget: 1, shotsOffTarget: 0, goals: 0 },
      },
    };
    const maps = buildPlayerMatchMaps(candidate, fixtureId);
    assert.equal(maps.shots.length, 1);
    assert.ok(maps.shots[0].at.x >= 68, `${fixtureId} should be normalized to attack toward the right, got ${maps.shots[0].at.x}`);
    assert.ok(Math.abs(maps.shots[0].at.x - 50) > 16);
  }
});



test('shot maps always show the opponent goal on the right across home/away and both halves', () => {
  const cases: Array<{ id: string; minute: number; team: 'HOME' | 'AWAY'; x: number }> = [
    { id: 'home-first', minute: 30, team: 'HOME', x: 82 },
    { id: 'home-second', minute: 70, team: 'HOME', x: 18 },
    { id: 'away-first', minute: 30, team: 'AWAY', x: 18 },
    { id: 'away-second', minute: 70, team: 'AWAY', x: 82 },
  ];

  for (const candidate of cases) {
    const action: MatchSpatialAction = {
      id: candidate.id,
      minute: candidate.minute,
      playerId: entry.id,
      playerName: entry.name,
      team: candidate.team,
      type: 'SHOT',
      x: candidate.x,
      y: 48,
      onTarget: true,
    };
    const maps = buildPlayerMatchMaps({
      ...entry,
      spatialActions: [action],
      stats: {
        ...entry.stats,
        attacking: { ...entry.stats.attacking, goals: 0, shotsTotal: 1, shotsOnTarget: 1, shotsOffTarget: 0 },
      },
    }, candidate.id);
    assert.equal(maps.shots.length, 1);
    assert.ok(maps.shots[0].at.x >= 68, `${candidate.id} should show the shot in the opponent half, got x=${maps.shots[0].at.x}`);
  }
});

test('shot map normalizes touch-sample fallback when old saves have no explicit shot event', () => {
  const midfieldTouch: MatchSpatialAction = {
    id: 'midfield-touch', minute: 41, playerId: entry.id, playerName: entry.name,
    team: 'HOME', type: 'TOUCH', x: 49, y: 51,
  };
  const candidate = {
    ...entry,
    spatialActions: [midfieldTouch],
    shots: 2,
    stats: {
      ...entry.stats,
      attacking: { ...entry.stats.attacking, shotsTotal: 2, shotsOnTarget: 2, shotsOffTarget: 0, goals: 0 },
    },
  };
  const maps = buildPlayerMatchMaps(candidate, 'shot-touch-fallback');
  assert.equal(maps.shots.length, 2);
  assert.ok(maps.shots.every((shot) => shot.at.x >= 68));
});


test('recorded outcomes stay attached to their own pass, dribble and shot events', () => {
  const orderedActions: MatchSpatialAction[] = [
    { id: 'pass-fail-first', minute: 4, playerId: entry.id, playerName: entry.name, team: 'HOME', type: 'PASS', x: 30, y: 30, endX: 40, endY: 30, successful: false },
    { id: 'pass-success-second', minute: 8, playerId: entry.id, playerName: entry.name, team: 'HOME', type: 'PASS', x: 35, y: 35, endX: 45, endY: 35, successful: true },
    { id: 'pass-success-third', minute: 11, playerId: entry.id, playerName: entry.name, team: 'HOME', type: 'PASS', x: 40, y: 40, endX: 50, endY: 40, successful: true },
    { id: 'shot-off-target', minute: 12, playerId: entry.id, playerName: entry.name, team: 'HOME', type: 'SHOT', x: 75, y: 45, onTarget: false, goal: false },
    { id: 'shot-goal', minute: 55, playerId: entry.id, playerName: entry.name, team: 'HOME', type: 'SHOT', x: 85, y: 55, onTarget: true, goal: true },
  ];
  const candidate = {
    ...entry,
    spatialActions: orderedActions,
    stats: {
      ...entry.stats,
      attacking: { ...entry.stats.attacking, goals: 1, shotsTotal: 2, shotsOnTarget: 1, shotsOffTarget: 1 },
      creativity: { ...entry.stats.creativity, passesAttempted: 3, passesCompleted: 2 },
    },
  };
  const maps = buildPlayerMatchMaps(candidate, 'recorded-outcomes');
  assert.deepEqual(maps.passes.map((pass) => pass.successful), [false, true, true]);
  assert.deepEqual(maps.shots.map((shot) => [shot.onTarget, shot.goal]), [[false, false], [true, true]]);
});
