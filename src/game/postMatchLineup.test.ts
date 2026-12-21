import test from 'node:test';
import assert from 'node:assert/strict';
import type { CareerState, LiveMatchState } from './types';
import {
  buildPostMatchLineup,
  buildPostMatchPlayerRatings,
  getCompactPlayerName,
  getImpactBarWidth,
  getRatingTier,
  layoutTeamHalf,
} from './matchPlayerProfiles';
import {
  computeMatchRating,
  emptyAttackingMetrics,
  emptyCreativityMetrics,
  emptyDefendingMetrics,
  emptyGoalkeepingMetrics,
  emptyMatchRatingFactors,
} from './engine';

const career = {
  id: 'career-lineup-test',
  playerName: 'Gabriel Costa',
  nationality: 'Brasil',
  naturalidade: 'São Paulo',
  position: 'ATA',
  age: 21,
  kitNumber: 9,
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
  fixtureId: 'lineup-test-001',
  homeClubId: 'manchester-city',
  awayClubId: 'arsenal',
  playerIsHome: true,
  playerRating: 8.2,
  minutesPlayed: 76,
  playerGoals: 1,
  playerAssists: 0,
  playerSaves: 0,
  playerAttacking: { goals: 1, shotsTotal: 4, shotsOnTarget: 2, shotsOffTarget: 2, expectedGoals: 0.9, dribbleAttempts: 4, dribblesCompleted: 3, touchesInBox: 7 },
  ratingFactors: { yellowCards: 1 },
  homeGoals: 2,
  awayGoals: 1,
  events: [
    { id: 'e1', minute: 25, type: 'GOAL', team: 'HOME', text: 'GOL DE Gabriel Costa! Finalização precisa.' },
    { id: 'e2', minute: 41, type: 'CARD', team: 'HOME', playerInvolved: true, text: 'Cartão amarelo para Gabriel Costa.' },
    { id: 'e3', minute: 72, type: 'GOAL', team: 'AWAY', text: 'GOL DE Bukayo Saka! Assistência de Martin Ødegaard.' },
    { id: 'e4', minute: 76, type: 'SUBSTITUTION', team: 'HOME', playerInvolved: true, text: 'SUBSTITUIÇÃO! Gabriel Costa deixa o gramado aos 76\'.' },
  ],
} as unknown as LiveMatchState;

const sumOf = (b: { shooting: number; passing: number; dribbling: number; defending: number; goalkeeping: number }) =>
  b.shooting + b.passing + b.dribbling + b.defending + b.goalkeeping;

test('every post-match entry carries a rating breakdown that adds up to its rating', () => {
  const entries = buildPostMatchPlayerRatings(match, career);
  assert.ok(entries.every((entry) => Number.isFinite(entry.rating)), 'no entry may show a NaN rating');
  for (const entry of entries.filter((item) => !item.isCareerPlayer)) {
    // rating = 6.84 + net impact + win/clean-sheet bonus (max 0.09), rounded to 1 decimal.
    const reconstructed = 6.84 + sumOf(entry.ratingBreakdown);
    if (entry.rating > 3.2 && entry.rating < 9.8) {
      assert.ok(Math.abs(reconstructed - entry.rating) <= 0.16, `${entry.name}: ${reconstructed} vs ${entry.rating}`);
    }
    if (entry.position === 'GOL') {
      assert.equal(entry.ratingBreakdown.shooting + entry.ratingBreakdown.passing + entry.ratingBreakdown.dribbling + entry.ratingBreakdown.defending, 0);
    } else {
      assert.equal(entry.ratingBreakdown.goalkeeping, 0);
    }
  }
});

test('the career entry keeps its recorded rating and gets shirt number, card and substitution details', () => {
  const user = buildPostMatchPlayerRatings(match, career).find((entry) => entry.isCareerPlayer)!;
  assert.equal(user.rating, 8.2);
  assert.equal(user.shirtNumber, 9);
  assert.equal(user.yellowCards, 1);
  assert.equal(user.redCards, 0);
  assert.equal(user.cardMinute, 41);
  assert.equal(user.substitutedOffMinute, 76);
  assert.ok(user.ratingBreakdown.shooting > 0, 'a goal and shots on target raise Shooting');
  assert.equal(user.ratingBreakdown.goalkeeping, 0);
  assert.equal(user.stats.attacking.shotsOnTarget, 2);
});

test('NPC players never receive an invented shirt number', () => {
  const npcs = buildPostMatchPlayerRatings(match, career).filter((entry) => !entry.isCareerPlayer);
  assert.ok(npcs.length >= 20);
  assert.ok(npcs.every((entry) => entry.shirtNumber === undefined));
});

test('lineup has two full XIs, ordered goalkeeper to attack, with one best player', () => {
  const entries = buildPostMatchPlayerRatings(match, career);
  const lineup = buildPostMatchLineup(entries, match);

  for (const team of [lineup.home, lineup.away]) {
    const starters = team.rows.flatMap((row) => row.players);
    assert.equal(starters.length, 11);
    assert.equal(team.rows[0].position, 'GOL');
    assert.equal(team.rows[0].players.length, 1);
    assert.deepEqual(team.rows.map((row) => row.position), ['GOL', 'ZAG', 'VOL', 'MEI', 'ATA']);
    assert.equal(team.formation, '4-2-1-3');
    assert.ok(starters.every((entry) => entry.clubId === team.clubId && entry.isStarter));
    const mean = starters.reduce((total, entry) => total + entry.rating, 0) / 11;
    assert.equal(team.averageRating, Number(mean.toFixed(2)));
  }

  assert.equal(lineup.home.clubId, 'manchester-city');
  assert.equal(lineup.home.goals, 2);
  assert.equal(lineup.away.goals, 1);
  assert.equal(lineup.home.rows.flatMap((row) => row.players).filter((entry) => entry.isCareerPlayer).length, 1);

  const best = entries.find((entry) => entry.id === lineup.bestPlayerId)!;
  assert.ok(entries.every((entry) => entry.rating <= best.rating));
});

test('lineup is reproducible and keeps non-starters out of the XI', () => {
  const entries = buildPostMatchPlayerRatings(match, career);
  assert.deepEqual(buildPostMatchLineup(entries, match), buildPostMatchLineup(buildPostMatchPlayerRatings(match, career), match));
  const lineup = buildPostMatchLineup(entries, match);
  const startersIds = new Set([...lineup.home.rows, ...lineup.away.rows].flatMap((row) => row.players.map((p) => p.id)));
  assert.ok([...lineup.home.others, ...lineup.away.others].every((entry) => !startersIds.has(entry.id) && !entry.isStarter));
});

test('pitch layout puts home on top, mirrors away and keeps goalkeepers nearest their goal', () => {
  const lineup = buildPostMatchLineup(buildPostMatchPlayerRatings(match, career), match);
  const home = layoutTeamHalf(lineup.home, false);
  const away = layoutTeamHalf(lineup.away, true);

  assert.ok(home.every((placed) => placed.y > 0 && placed.y < 50));
  assert.ok(away.every((placed) => placed.y > 50 && placed.y < 100));
  assert.ok([...home, ...away].every((placed) => placed.x > 0 && placed.x < 100));

  const homeGk = home.find((placed) => placed.entry.position === 'GOL')!;
  const homeAta = home.filter((placed) => placed.entry.position === 'ATA');
  assert.ok(homeGk.y < Math.min(...homeAta.map((placed) => placed.y)));
  const awayGk = away.find((placed) => placed.entry.position === 'GOL')!;
  const awayAta = away.filter((placed) => placed.entry.position === 'ATA');
  assert.ok(awayGk.y > Math.max(...awayAta.map((placed) => placed.y)));

  // mirrored rows are exact reflections of the home rows
  assert.deepEqual(
    home.map((placed) => placed.y).sort((a, b) => a - b),
    away.map((placed) => 100 - placed.y).sort((a, b) => a - b)
  );
  // players in the same row never share a slot
  const slots = new Set(home.map((placed) => `${placed.y}:${placed.x}`));
  assert.equal(slots.size, home.length);
});

test('rating categories attribute each action to the right Sofascore category', () => {
  const base = {
    minute: 90,
    finished: true,
    position: 'MEI' as const,
    playerWon: false,
    cleanSheet: false,
    attacking: emptyAttackingMetrics(),
    creativity: emptyCreativityMetrics(),
    defending: emptyDefendingMetrics(),
    factors: emptyMatchRatingFactors(),
    minutesPlayed: 90,
  };
  const reference = computeMatchRating(base).breakdown!;

  const missed = computeMatchRating({ ...base, factors: { ...base.factors, bigChancesMissed: 2 } });
  assert.ok(missed.breakdown!.shooting < reference.shooting);
  assert.equal(missed.breakdown!.defending, reference.defending);

  const redCard = computeMatchRating({ ...base, factors: { ...base.factors, redCards: 1 } });
  assert.ok(redCard.breakdown!.defending < reference.defending);
  assert.equal(redCard.breakdown!.shooting, reference.shooting);

  const failedDribbles = computeMatchRating({ ...base, factors: { ...base.factors, unsuccessfulDribbles: 4 } });
  assert.ok(failedDribbles.breakdown!.dribbling < reference.dribbling);

  const assists = computeMatchRating({ ...base, creativity: { ...base.creativity, assists: 2, keyPasses: 4 } });
  assert.ok(assists.breakdown!.passing > reference.passing);

  const goalkeeper = computeMatchRating({
    ...base,
    position: 'GOL',
    goalkeeping: { ...emptyGoalkeepingMetrics(), saves: 6, shotsOnTargetFaced: 6, expectedGoalsOnTarget: 2.1 },
  }).breakdown!;
  assert.ok(goalkeeper.goalkeeping > 0);
  assert.equal(goalkeeper.shooting + goalkeeper.passing + goalkeeper.dribbling + goalkeeper.defending, 0);
});

test('rating tiers, compact names and impact bars', () => {
  assert.equal(getRatingTier(8.3), 'elite');
  assert.equal(getRatingTier(8), 'elite');
  assert.equal(getRatingTier(7.99), 'good');
  assert.equal(getRatingTier(7), 'good');
  assert.equal(getRatingTier(6.9), 'average');
  assert.equal(getRatingTier(6.5), 'average');
  assert.equal(getRatingTier(6.4), 'poor');
  assert.equal(getRatingTier(6), 'poor');
  assert.equal(getRatingTier(5.9), 'bad');

  assert.equal(getCompactPlayerName('Kevin Tzolakis'), 'K. Tzolakis');
  assert.equal(getCompactPlayerName('Virgil van Dijk'), 'V. van Dijk');
  assert.equal(getCompactPlayerName('Alisson'), 'Alisson');
  assert.equal(getCompactPlayerName(''), '');

  assert.equal(getImpactBarWidth(0), 0);
  assert.equal(getImpactBarWidth(0.6), 25);
  assert.equal(getImpactBarWidth(-0.6), 25);
  assert.equal(getImpactBarWidth(5), 50);
  assert.equal(getImpactBarWidth(Number.NaN), 0);
});


test('the post-match team lineup exposes substitution details for both teams', () => {
  const matchWithSubs = {
    ...match,
    substitutions: [
      { id: 'sub-home', minute: 62, team: 'HOME' as const, outgoingPlayerId: 'h-out', outgoingPlayerName: 'Jogador que saiu', incomingPlayerId: 'h-in', incomingPlayerName: 'Jogador que entrou', position: 'ATA' as const },
      { id: 'sub-away', minute: 71, team: 'AWAY' as const, outgoingPlayerId: 'a-out', outgoingPlayerName: 'Outro que saiu', incomingPlayerId: 'a-in', incomingPlayerName: 'Outro que entrou', position: 'MEI' as const },
    ],
  } as LiveMatchState;
  const lineup = buildPostMatchLineup(buildPostMatchPlayerRatings(matchWithSubs, career), matchWithSubs);
  assert.equal(lineup.home.substitutions.length, 1);
  assert.equal(lineup.home.substitutions[0].incomingPlayerName, 'Jogador que entrou');
  assert.equal(lineup.away.substitutions.length, 1);
  assert.equal(lineup.away.substitutions[0].minute, 71);
});
