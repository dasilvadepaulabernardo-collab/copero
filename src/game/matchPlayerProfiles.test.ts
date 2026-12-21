import test from 'node:test';
import assert from 'node:assert/strict';
import type { CareerState, LiveMatchState } from './types';
import { buildPostMatchPlayerRatings } from './matchPlayerProfiles';
import { getCurrentSquadPlayers, REAL_WORLD_PLAYERS_2026_27, simulateWorldPlayerOffseason } from './worldFootball';

const career = {
  id: 'career-test',
  playerName: 'Gabriel Costa',
  nationality: 'Brasil',
  naturalidade: 'São Paulo',
  position: 'ATA',
  age: 21,
  clubId: 'manchester-city',
  stats: { attacking: 78, creativity: 72, defending: 45, technical: 77, tactical: 68, stamina: 60 },
  preferredFoot: 'Destro',
  height: 178,
  weeklySalary: 100000,
  contractYearsLeft: 2,
  trophies: [],
  selecaoCaps: 0,
  careerMatches: 3,
  careerRatingSum: 20,
} as unknown as CareerState;

const match = {
  fixtureId: 'match-profile-test-001',
  homeClubId: 'manchester-city',
  awayClubId: 'arsenal',
  playerIsHome: true,
  playerRating: 8.2,
  minutesPlayed: 76,
  playerGoals: 1,
  playerAssists: 0,
  playerSaves: 0,
  playerAttacking: { shotsOnTarget: 2 },
  homeGoals: 2,
  awayGoals: 1,
  events: [
    { id: 'e1', minute: 25, type: 'GOAL', team: 'HOME', text: 'GOL DE Gabriel Costa! Finalização precisa.' },
    { id: 'e2', minute: 72, type: 'GOAL', team: 'AWAY', text: 'GOL DE Bukayo Saka! Assistência de Martin Ødegaard.' },
  ],
} as unknown as LiveMatchState;

test('post-match report includes both reference XIs and preserves the career player rating', () => {
  const report = buildPostMatchPlayerRatings(match, career);
  const user = report.find((entry) => entry.isCareerPlayer);
  assert.ok(report.length >= 22);
  assert.ok(user);
  assert.equal(user.rating, 8.2);
  assert.equal(user.minutesPlayed, 76);
  assert.equal(user.goals, 1);
  assert.ok(report.some((entry) => entry.name === 'Bukayo Saka' && entry.goals === 1));
});

test('NPC match ratings are reproducible for the same fixture and player', () => {
  const first = buildPostMatchPlayerRatings(match, career);
  const second = buildPostMatchPlayerRatings(match, career);
  assert.deepEqual(first, second);
});

test('structured scorer IDs assign goals even when the broadcast text has no player name', () => {
  const scorer = getCurrentSquadPlayers('arsenal').find((player) => player.position === 'ATA' || player.position === 'MEI');
  assert.ok(scorer);
  const structuredMatch = {
    ...match,
    playerGoals: 0,
    homeGoals: 1,
    awayGoals: 1,
    events: [{
      id: 'structured-goal', minute: 61, type: 'GOAL', team: 'AWAY',
      text: 'GOL! A bola morre no fundo da rede.', scorerId: scorer.id, scorerName: scorer.name,
    }],
  } as unknown as LiveMatchState;
  const report = buildPostMatchPlayerRatings(structuredMatch, career);
  const scorerEntry = report.find((entry) => entry.id === scorer.id);
  assert.equal(scorerEntry?.goals, 1);
  assert.equal(report.filter((entry) => entry.clubId === 'arsenal').reduce((sum, entry) => sum + entry.goals, 0), 1);
});

test('own goals are recorded against the defending player and never credited to an opponent scorer', () => {
  const ownGoalMatch = {
    ...match,
    playerGoals: 0,
    playerAssists: 0,
    homeGoals: 0,
    awayGoals: 1,
    events: [{
      id: 'own-goal', minute: 74, type: 'GOAL', team: 'AWAY', playerInvolved: true,
      text: 'GOL CONTRA DE Gabriel Costa! Desvio para a própria meta.',
      ownGoal: true, ownGoalPlayerId: `career:${career.id}`, ownGoalPlayerName: career.playerName,
    }],
  } as unknown as LiveMatchState;
  const report = buildPostMatchPlayerRatings(ownGoalMatch, career);
  const user = report.find((entry) => entry.isCareerPlayer);
  assert.equal(user?.ownGoals, 1);
  assert.equal(report.filter((entry) => entry.clubId === 'arsenal').reduce((sum, entry) => sum + entry.goals, 0), 0);
  assert.equal(report.filter((entry) => entry.clubId === 'arsenal').reduce((sum, entry) => sum + entry.ownGoals, 0), 0);
});

test('off-season simulation creates stable player profiles and evolves them by season', () => {
  const emptyFirst = simulateWorldPlayerOffseason({}, 2);
  const emptySecond = simulateWorldPlayerOffseason({}, 2);
  assert.deepEqual(emptyFirst, emptySecond);
  const mbappeBase = REAL_WORLD_PLAYERS_2026_27.find((player) => player.id === 'mbappe');
  assert.ok(emptyFirst.mbappe);
  assert.equal(emptyFirst.mbappe.age, (mbappeBase?.age ?? 0) + 1);
  assert.ok(emptyFirst.mbappe.playerAttributes, 'players receive a local profile without an external lookup');

  const baseline = {
    kind: 'OUTFIELD' as const,
    attacking: 88,
    creativity: 76,
    defending: 28,
    technical: 84,
    tactical: 69,
    stamina: 60,
  };
  const withSnapshot = {
    mbappe: {
      age: 27,
      overall: mbappeBase?.overall ?? 90,
      playerAttributes: baseline,
      basePlayerAttributes: baseline,
      attributesCreatedAt: '2026-11-26T12:00:00.000Z',
      lastUpdatedSeason: 1,
    },
  };
  const first = simulateWorldPlayerOffseason(withSnapshot, 2);
  const second = simulateWorldPlayerOffseason(withSnapshot, 2);
  assert.deepEqual(first, second, 'development is deterministic for a player and season');
  assert.ok(first.mbappe.playerAttributes);
  assert.ok(Object.entries(first.mbappe.playerAttributes)
    .filter(([key]) => key !== 'kind')
    .every(([, value]) => typeof value === 'number' && value >= 1 && value <= 100));
  const evolvedMadridProfile = getCurrentSquadPlayers('real-madrid', [], first).find((player) => player.id === 'mbappe');
  assert.deepEqual(evolvedMadridProfile?.playerAttributes, first.mbappe.playerAttributes);
  assert.deepEqual(first.mbappe.basePlayerAttributes, baseline, 'the initial profile remains preserved as a development reference');
});

test('Valencia and Athletic Bilbao use real 2026/27 squads for their post-match starting XIs', () => {
  const spanishLeagueMatch = {
    ...match,
    fixtureId: 'valencia-athletic-2026-27',
    homeClubId: 'valencia',
    awayClubId: 'athletic-bilbao',
    homeGoals: 0,
    awayGoals: 0,
    events: [],
  } as unknown as LiveMatchState;
  const valenciaCareer = { ...career, clubId: 'valencia' } as CareerState;
  const report = buildPostMatchPlayerRatings(spanishLeagueMatch, valenciaCareer);

  const valenciaStarters = report.filter((entry) => entry.clubId === 'valencia' && entry.isStarter);
  const athleticStarters = report.filter((entry) => entry.clubId === 'athletic-bilbao' && entry.isStarter);
  assert.equal(valenciaStarters.length, 11);
  assert.equal(athleticStarters.length, 11);
  assert.ok(valenciaStarters.every((entry) => !entry.isGenerated), 'Valencia starters must be real roster entries, not synthetic placeholders');
  assert.ok(athleticStarters.every((entry) => !entry.isGenerated), 'Athletic starters must be real roster entries, not synthetic placeholders');
  assert.ok(report.some((entry) => entry.clubId === 'valencia' && entry.name === 'Hugo Duro'));
  assert.ok(report.some((entry) => entry.clubId === 'athletic-bilbao' && entry.name === 'Nico Williams'));
});
