import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCareer } from './engine';
import { buildFallbackCareerLore } from './realtimeCareerAI';

function makeSeededRng(seed = 42): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeCareer() {
  return createInitialCareer({
    playerName: 'bernardinho',
    position: 'ATA',
    archetype: 'MAESTRO',
    startingClubId: 'figueirense',
    naturalidade: 'Brasília, Brasil',
  }, makeSeededRng(912));
}

test('local career profile is built from birthplace, first club, position and current attributes', () => {
  const career = {
    ...makeCareer(),
    stats: { attacking: 75, creativity: 62, defending: 39, technical: 73, tactical: 58, stamina: 60 },
  };
  const lore = buildFallbackCareerLore(career);

  assert.equal(lore.generatedByAI, false);
  assert.equal(lore.localProfileVersion, 3);
  assert.match(lore.origin, /Brasília, Brasil/);
  assert.match(lore.origin, /Figueirense/);
  assert.match(lore.origin, /Bernardinho/);
  assert.match(lore.personality, /Dribbling \(73\)/);
  assert.match(lore.personality, /Shooting \(75\)/);
  assert.match(lore.ambition, /Figueirense/);
  assert.doesNotMatch(lore.origin, /carregando a paixão pelo futebol muito antes|transformou os treinos em rotina/);
});

test('local career profile changes its story when the player changes clubs and develops', () => {
  const initial = makeCareer();
  const originalLore = buildFallbackCareerLore(initial);
  const movedCareer = {
    ...initial,
    clubId: 'remo',
    season: 3,
    careerMatches: 48,
    careerGoals: 20,
    careerAssists: 45,
    careerRatingSum: 388.8,
    stats: { attacking: 75, creativity: 86, defending: 39, technical: 73, tactical: 58, stamina: 60 },
    clubStints: [
      ...(initial.clubStints ?? []),
      {
        id: 'new-stint', clubId: 'remo', clubName: 'Remo', leagueName: 'Brasileirão Série A',
        startSeason: 3, endSeason: 3, startAge: 19, endAge: 19, matches: 0,
        minutesPlayed: 0, goals: 0, assists: 0, ratingSum: 0, trophies: [], isCurrent: true,
      },
    ],
  };
  const updatedLore = buildFallbackCareerLore(movedCareer);

  assert.notEqual(updatedLore.origin, originalLore.origin);
  assert.match(updatedLore.origin, /Figueirense/);
  assert.match(updatedLore.origin, /Remo/);
  assert.match(updatedLore.origin, /48 partidas/);
  assert.match(updatedLore.origin, /20 gols e 45 assistências/);
  assert.match(updatedLore.personality, /Passing \(86\)/);
  assert.match(updatedLore.ambition, /Remo/);
});
