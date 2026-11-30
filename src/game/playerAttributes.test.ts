import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePlayerAttributes, isValidPlayerAttributes } from './playerAttributes';
import { getCurrentSquadPlayers, simulateWorldPlayerOffseason } from './worldFootball';

test('player attributes are deterministic for the same player profile', () => {
  const player = { id: 'arthur-mendes', name: 'Arthur Mendes', position: 'VOL' as const, age: 25, overall: 44 };
  assert.deepEqual(generatePlayerAttributes(player), generatePlayerAttributes(player));
});

test("outfield attributes reflect the player position and stay within the playable range", () => {
  const striker = generatePlayerAttributes({ id: 'a', name: 'A', position: 'ATA', age: 22, overall: 84 });
  const centreBack = generatePlayerAttributes({ id: 'b', name: 'B', position: 'ZAG', age: 29, overall: 84 });
  assert.equal(striker.kind, 'OUTFIELD');
  assert.equal(centreBack.kind, 'OUTFIELD');
  if (striker.kind !== 'OUTFIELD' || centreBack.kind !== 'OUTFIELD') return;
  assert.ok(striker.attacking > striker.defending, 'a striker should lean toward attacking qualities');
  assert.ok(centreBack.defending > centreBack.attacking, 'a centre-back should lean toward defensive qualities');
  for (const profile of [striker, centreBack]) {
    for (const value of [profile.attacking, profile.creativity, profile.defending, profile.technical, profile.tactical]) {
      assert.ok(value >= 12 && value <= 99);
    }
  }
});

test('goalkeepers receive their own five attribute categories', () => {
  const keeper = generatePlayerAttributes({ id: 'gk-1', name: 'Goalkeeper', position: 'GOL', age: 30, overall: 87 });
  assert.equal(keeper.kind, 'GOALKEEPER');
  if (keeper.kind !== 'GOALKEEPER') return;
  for (const value of [keeper.saves, keeper.anticipation, keeper.ballDistribution, keeper.aerial, keeper.tactical]) {
    assert.ok(value >= 12 && value <= 99);
  }
});

test('every current squad member has attributes without network access', () => {
  const squad = getCurrentSquadPlayers('manchester-city');
  assert.ok(squad.length >= 22);
  assert.ok(squad.every((player) => player.playerAttributes));
});

test('season progression retains the starting profile and stores a developed profile', () => {
  const firstSeason = simulateWorldPlayerOffseason({}, 2);
  const secondSeason = simulateWorldPlayerOffseason(firstSeason, 3);
  const first = firstSeason.haaland;
  const second = secondSeason.haaland;
  assert.ok(first?.playerAttributes && first.basePlayerAttributes);
  assert.ok(second?.playerAttributes && second.basePlayerAttributes);
  assert.deepEqual(second.basePlayerAttributes, first.basePlayerAttributes);
  assert.ok(second.playerAttributes.kind === first.playerAttributes.kind);
});

test('missing age or level still produces a complete finite profile', () => {
  const profile = generatePlayerAttributes({
    id: 'legacy-player', name: 'Legacy Player', position: 'MEI', age: Number.NaN, overall: Number.NaN,
  });
  assert.equal(profile.kind, 'OUTFIELD');
  if (profile.kind !== 'OUTFIELD') return;
  for (const value of [profile.attacking, profile.creativity, profile.defending, profile.technical, profile.tactical]) {
    assert.ok(Number.isFinite(value));
    assert.ok(value >= 12 && value <= 99);
  }
});

test('attribute profile validation rejects incomplete or invalid saved values', () => {
  const valid = generatePlayerAttributes({ id: 'valid', name: 'Valid', position: 'ATA', age: 24, overall: 78 });
  assert.equal(isValidPlayerAttributes(valid), true);
  assert.equal(isValidPlayerAttributes({ kind: 'OUTFIELD', attacking: 77, creativity: 60 }), false);
  assert.equal(isValidPlayerAttributes({ kind: 'OUTFIELD', attacking: Number.NaN, creativity: 60, defending: 55, technical: 70, tactical: 65 }), false);
  assert.equal(isValidPlayerAttributes(null), false);
});
