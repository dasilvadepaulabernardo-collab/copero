import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePlayerAttributes, isValidPlayerAttributes, normalizePlayerAttributes } from './playerAttributes';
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
    for (const value of [profile.attacking, profile.creativity, profile.defending, profile.technical, profile.tactical, profile.stamina]) {
      assert.ok(value >= 12 && value <= 99);
    }
  }
});

test('goalkeepers receive their own six attribute categories', () => {
  const keeper = generatePlayerAttributes({ id: 'gk-1', name: 'Goalkeeper', position: 'GOL', age: 30, overall: 87 });
  assert.equal(keeper.kind, 'GOALKEEPER');
  if (keeper.kind !== 'GOALKEEPER') return;
  for (const value of [keeper.saves, keeper.anticipation, keeper.ballDistribution, keeper.aerial, keeper.tactical, keeper.stamina]) {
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

test('missing age or level still produces a complete finite six-attribute profile', () => {
  const profile = generatePlayerAttributes({
    id: 'legacy-player', name: 'Legacy Player', position: 'MEI', age: Number.NaN, overall: Number.NaN,
  });
  assert.equal(profile.kind, 'OUTFIELD');
  if (profile.kind !== 'OUTFIELD') return;
  for (const value of [profile.attacking, profile.creativity, profile.defending, profile.technical, profile.tactical, profile.stamina]) {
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


test('five-attribute NPC saves migrate with neutral stamina and preserve supplied resistance aliases', () => {
  const legacy = {
    kind: 'OUTFIELD' as const,
    attacking: 80, creativity: 71, defending: 44, technical: 79, tactical: 68,
  };
  assert.deepEqual(normalizePlayerAttributes(legacy), { ...legacy, stamina: 60 });
  assert.equal(normalizePlayerAttributes({ ...legacy, resistance: 83 })?.stamina, 83);
});


test('normalizes the new attribute names while preserving legacy internal storage', () => {
  const normalized = normalizePlayerAttributes({
    kind: 'OUTFIELD', shooting: 81, passing: 77, dribbling: 73,
    defending: 52, stamina: 68, intensity: 84,
  });
  assert.deepEqual(normalized, {
    kind: 'OUTFIELD', attacking: 81, creativity: 77, technical: 73,
    defending: 52, stamina: 68, tactical: 84,
  });
});


test('elite forward profiles are calibrated and preserve distinct strengths', () => {
  const rodrygo = generatePlayerAttributes({ id: 'rodrygo', name: 'Rodrygo', position: 'ATA', age: 25, overall: 91 });
  const vini = generatePlayerAttributes({ id: 'vinicius', name: 'Vinícius Júnior', position: 'ATA', age: 26, overall: 89 });
  const haaland = generatePlayerAttributes({ id: 'haaland', name: 'Erling Haaland', position: 'ATA', age: 26, overall: 96 });
  assert.equal(rodrygo.kind, 'OUTFIELD');
  assert.equal(vini.kind, 'OUTFIELD');
  assert.equal(haaland.kind, 'OUTFIELD');
  if (rodrygo.kind !== 'OUTFIELD' || vini.kind !== 'OUTFIELD' || haaland.kind !== 'OUTFIELD') return;
  assert.ok(haaland.attacking > rodrygo.attacking);
  assert.ok(vini.technical > vini.creativity, 'Vinícius should be a dribbling-first winger, not a 99 passer');
  assert.ok(rodrygo.technical > rodrygo.creativity - 3);
  assert.ok(rodrygo.attacking < 90, 'Rodrygo should not out-rate elite finishers by default');
});
