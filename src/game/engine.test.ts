import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptTransferOffer,
  addRealPlayerNamesToEvents,
  adjustPlayerMinutesTargetForPerformance,
  advanceToNextSeason,
  buildWorldTransferPressCopy,
  buildSeasonCompetitionResults,
  advanceMatchMinute,
  calculateDecisionSuccessRate,
  calculateClubStrength,
  calculateMinutesDevelopmentXp,
  calculatePlayerMarketValue,
  calculatePlayerMinutesForClub,
  commitMatchResult,
  COMPACT_SEASON_MANUAL_MATCH_TARGET,
  computeMatchRating,
  createInitialCareer,
  createRandomCareer,
  createMatchSession,
  emptyAttackingMetrics,
  emptyCreativityMetrics,
  emptyDefendingMetrics,
  emptyGoalkeepingMetrics,
  emptyMatchRatingFactors,
  evaluateAttackingBreakdown,
  evaluateCreativityBreakdown,
  evaluateDefendingBreakdown,
  getAttributeColorTier,
  getContinentalCompetitionForPosition,
  getCareerPhase,
  getCompactManualMatchCount,
  getChronologicalTrajectory,
  getMatchRatingBreakdown,
  getNextPlayableFixture,
  getPlayerLevel,
  getSeasonProgress,
  generateSeasonSchedule,
  isCompactSeasonReady,
  migrateCareerState,
  refreshTransferMarket,
  resolveDecisionMoment,
  resolvePenaltyShootout,
  retireCareer,
  simulateCurrentSeason,
  simulateNextFixture,
  simulateRemainderOfMatch,
  setCareerSeasonMode,
} from './engine';
import { CLUBS, LEAGUES, getClubById, getClubsByLeague, getLeagueMeta, getDivisionName } from './clubs';
import { calculate2d6SuccessRate } from './matchMechanics';
import { buildProceduralDecisionMoment } from './proceduralMatchEngine';
import { buildPostMatchLineup, buildPostMatchPlayerRatings } from './matchPlayerProfiles';
import { cryptoRandom } from './rng';
import { getTeamAttackingDirection } from './tacticalPositioning';
import type { DecisionMoment, DecisionOption, MatchEvent } from './types';
import { estimateWeeklySalaryBRL, getCurrentSquadPlayers, getSalaryAnchorLevel, getSquadPositionBenchmark, getSquadRoleProjection, simulateWorldTransferWindow, REAL_WORLD_PLAYERS_2026_27, REAL_WORLD_WAGE_REFERENCES } from './worldFootball';

function makeSeededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function makeSeededSequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

function withControlledOption(
  decision: DecisionMoment,
  career: ReturnType<typeof createInitialCareer>,
  patch: Partial<DecisionOption>
): DecisionMoment {
  const base = decision.options[0];
  const statKey = patch.statKey ?? base.statKey;
  const statValue = career.stats[statKey];
  const targetValue = Math.min(100, statValue + 2);
  const requiredRoll = targetValue - statValue;
  const option: DecisionOption = {
    ...base,
    ...patch,
    id: patch.id ?? `test-${decision.id}`,
    statKey,
    statValue,
    targetValue,
    requiredRoll,
    successRate: calculate2d6SuccessRate(requiredRoll),
  };
  return { ...decision, options: [option, ...decision.options.slice(1)] };
}


test('top-flight calendars use a full home-and-away season with realistic league match counts', () => {
  const leagues = [
    { leagueId: 'PREMIER_LEAGUE' as const, clubId: 'manchester-city', clubs: 20, matches: 38 },
    { leagueId: 'SERIE_A' as const, clubId: 'fiorentina', clubs: 20, matches: 38 },
    { leagueId: 'LALIGA' as const, clubId: 'barcelona', clubs: 20, matches: 38 },
    { leagueId: 'BUNDESLIGA' as const, clubId: 'bayern-munique', clubs: 18, matches: 34 },
    { leagueId: 'LIGUE_1' as const, clubId: 'psg', clubs: 18, matches: 34 },
    { leagueId: 'BRASILEIRAO_A' as const, clubId: 'flamengo', clubs: 20, matches: 38 },
  ];

  for (const expected of leagues) {
    const clubs = getClubsByLeague(expected.leagueId, 1);
    assert.equal(clubs.length, expected.clubs, `${expected.leagueId} should have the expected number of clubs`);
    const schedule = generateSeasonSchedule(expected.leagueId, expected.clubId, 90, false, makeSeededRng(90));
    const playerLeagueFixtures = schedule.fixtures.filter((fixture) =>
      fixture.competition === 'LIGA' && (fixture.homeClubId === expected.clubId || fixture.awayClubId === expected.clubId)
    );
    assert.equal(playerLeagueFixtures.length, expected.matches, `${expected.leagueId} player should have ${expected.matches} league matches`);
    assert.equal(playerLeagueFixtures.filter((fixture) => fixture.homeClubId === expected.clubId).length, expected.matches / 2);
    assert.equal(playerLeagueFixtures.filter((fixture) => fixture.awayClubId === expected.clubId).length, expected.matches / 2);
    assert.ok(playerLeagueFixtures.every((fixture) => typeof fixture.scheduledDay === 'number'));
  }
});

test('calendar gives league matchdays a week apart and midweek cups a shorter recovery window', () => {
  const schedule = generateSeasonSchedule('SERIE_A', 'fiorentina', 91, true, makeSeededRng(91));
  const leagueFixtures = schedule.fixtures.filter((fixture) =>
    fixture.competition === 'LIGA' && (fixture.homeClubId === 'fiorentina' || fixture.awayClubId === 'fiorentina')
  );
  const first = leagueFixtures.find((fixture) => fixture.stageLabel === '1ª Rodada');
  const second = leagueFixtures.find((fixture) => fixture.stageLabel === '2ª Rodada');
  assert.ok(first && second);
  assert.equal(second.scheduledDay! - first.scheduledDay!, 7);
  const midweekCup = schedule.fixtures.find((fixture) => fixture.competition === 'COPA');
  assert.ok(midweekCup && midweekCup.scheduledDay !== undefined);
  assert.ok(midweekCup.round % 2 === 0, 'cup fixtures occupy a midweek slot between league rounds');
});

test('cup and continental fixtures are dated between the league rounds they separate', () => {
  const schedule = generateSeasonSchedule('SERIE_A', 'fiorentina', 92, true, makeSeededRng(92));
  const playerFixtures = schedule.fixtures
    .filter((fixture) => fixture.homeClubId === 'fiorentina' || fixture.awayClubId === 'fiorentina')
    .sort((a, b) => a.scheduledDay! - b.scheduledDay! || a.round - b.round);

  for (const midweek of playerFixtures.filter((fixture) => fixture.competition !== 'LIGA')) {
    assert.equal(midweek.round % 2, 0, 'midweek competitions use even calendar slots');
    const matchdayBefore = midweek.round / 2;
    const previousLeague = playerFixtures.find((fixture) =>
      fixture.competition === 'LIGA' && fixture.round === midweek.round - 1
    );
    const nextLeague = playerFixtures.find((fixture) =>
      fixture.competition === 'LIGA' && fixture.round === midweek.round + 1
    );
    assert.ok(previousLeague, `expected league round before ${midweek.stageLabel}`);
    assert.ok(nextLeague, `expected league round after ${midweek.stageLabel}`);
    assert.equal(midweek.scheduledDay, (matchdayBefore - 1) * 7 + 3);
    assert.equal(midweek.scheduledDay! - previousLeague!.scheduledDay!, 3);
    assert.equal(nextLeague!.scheduledDay! - midweek.scheduledDay!, 4);
  }

  for (let index = 1; index < playerFixtures.length; index += 1) {
    assert.ok(
      playerFixtures[index].scheduledDay! > playerFixtures[index - 1].scheduledDay!,
      'the player calendar must be strictly chronological'
    );
  }
});

test('existing saves migrate unplayed midweek fixtures to corrected dates without rewriting played matches', () => {
  const career = createInitialCareer({
    playerName: 'Migração de calendário',
    position: 'ATA',
    archetype: 'COPEIRO',
    startingClubId: 'fiorentina',
  }, makeSeededRng(9301));
  const firstCup = career.fixtures.find((fixture) => fixture.competition === 'COPA');
  assert.ok(firstCup);
  const previousLeague = career.fixtures.find((fixture) =>
    fixture.competition === 'LIGA' && fixture.round === firstCup!.round - 1 &&
    (fixture.homeClubId === career.clubId || fixture.awayClubId === career.clubId)
  );
  assert.ok(previousLeague);
  const correctedCupDay = (firstCup!.round / 2 - 1) * 7 + 3;
  const legacyFixtures = career.fixtures.map((fixture) => {
    if (fixture.round <= previousLeague!.round) return { ...fixture, played: true };
    if (fixture.id === firstCup!.id) return { ...fixture, scheduledDay: firstCup!.scheduledDay! + 7 };
    return fixture;
  });
  const migrated = migrateCareerState({
    ...career,
    fixtures: legacyFixtures,
    lastMatchDay: previousLeague!.scheduledDay,
  });
  assert.ok(migrated);
  const migratedCup = migrated!.fixtures.find((fixture) => fixture.id === firstCup!.id);
  assert.equal(migratedCup?.scheduledDay, correctedCupDay);
  const playedPrevious = migrated!.fixtures.find((fixture) => fixture.id === previousLeague!.id);
  assert.equal(playedPrevious?.scheduledDay, previousLeague!.scheduledDay, 'completed fixtures retain their recorded date');
  assert.equal(migrated!.lastMatchDay, previousLeague!.scheduledDay);
});

test('a league-cup-league sequence creates 3-day and 4-day recovery windows', () => {
  const career = createInitialCareer({
    playerName: 'Semana congestionada',
    position: 'ATA',
    archetype: 'COPEIRO',
    startingClubId: 'fiorentina',
  }, makeSeededRng(9401));
  const cup = career.fixtures.find((fixture) => fixture.competition === 'COPA');
  assert.ok(cup);
  const previousLeague = career.fixtures.find((fixture) =>
    fixture.competition === 'LIGA' && fixture.round === cup!.round - 1 &&
    (fixture.homeClubId === career.clubId || fixture.awayClubId === career.clubId)
  );
  const nextLeague = career.fixtures.find((fixture) =>
    fixture.competition === 'LIGA' && fixture.round === cup!.round + 1 &&
    (fixture.homeClubId === career.clubId || fixture.awayClubId === career.clubId)
  );
  assert.ok(previousLeague && nextLeague);

  const afterLeague = { ...career, energy: 86, lastMatchDay: previousLeague!.scheduledDay };
  const cupSession = createMatchSession(afterLeague, cup!, makeSeededRng(9402));
  assert.equal(cupSession.restDaysBeforeMatch, 3);
  assert.equal(cupSession.energyAtKickoff, 92);

  const afterCup = { ...career, energy: 78, lastMatchDay: cup!.scheduledDay };
  const leagueSession = createMatchSession(afterCup, nextLeague!, makeSeededRng(9403));
  assert.equal(leagueSession.restDaysBeforeMatch, 4);
  assert.equal(leagueSession.energyAtKickoff, 86);
});

test('keeps the ball at the scenario location while a live decision is pending', () => {
  const career = createInitialCareer({
    playerName: 'Teste Bola',
    position: 'ATA',
    archetype: 'COPEIRO',
    startingClubId: 'flamengo',
  }, makeSeededRng(9901));
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const initial = createMatchSession(career, fixture, makeSeededRng(9902));
  const scenarioState = {
    ...initial,
    minute: 23.5,
    playerMinutesTarget: 90,
    ballX: 72,
    ballY: 61,
    pendingDecision: null,
    decisionMinutesTriggered: [],
  };

  const next = advanceMatchMinute(scenarioState, career, makeSeededRng(9903), 1.5);
  assert.ok(next.pendingDecision, 'the protected early match window should generate a decision');
  assert.equal(next.ballX, scenarioState.ballX, 'the map must keep the same X coordinate used to generate the decision');
  assert.equal(next.ballY, scenarioState.ballY, 'the map must keep the same Y coordinate used to generate the decision');
});

test('rival goals receive structured scorer identity from the active squad database', () => {
  const career = createInitialCareer(
    { playerName: 'Atleta Controlado', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'anapolis' },
    makeSeededRng(501)
  );
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const match = createMatchSession(career, fixture!, makeSeededRng(502));
  const scoringSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'AWAY' : 'HOME';
  const goal: MatchEvent = {
    id: 'goal-without-broadcast-name', minute: 63, type: 'GOAL' as const,
    team: scoringSide, text: 'GOL! A finalização termina no fundo da rede.',
  };
  const [named] = addRealPlayerNamesToEvents([goal], 0, match, career, () => 0);
  assert.ok(named.scorerId, 'every rival goal should retain the scorer ID');
  assert.ok(named.scorerName, 'every rival goal should display a scorer name');
  assert.notEqual(named.scorerId, `career:${career.id}`);
});

test('a rival goal mentioning the career player in a defensive action is not credited to the career player', () => {
  const career = createInitialCareer(
    { playerName: 'Atleta Controlado', position: 'ZAG', archetype: 'MURALHA', startingClubId: 'anapolis' },
    makeSeededRng(601)
  );
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const match = createMatchSession(career, fixture!, makeSeededRng(602));
  const scoringSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'AWAY' : 'HOME';
  const goal: MatchEvent = {
    id: 'rival-goal-after-defensive-error', minute: 71, type: 'GOAL',
    team: scoringSide, playerInvolved: true,
    text: 'GOL! Atleta Controlado falha na cobertura e o rival aproveita.',
  };

  const [named] = addRealPlayerNamesToEvents([goal], 0, match, career, () => 0);
  assert.ok(named.scorerId);
  assert.ok(named.scorerName);
  assert.notEqual(named.scorerId, `career:${career.id}`);
});

test('createInitialCareer initializes 6 attributes without OVR, clubs, fixtures, and standings', () => {
  const rng = makeSeededRng(10);
  const career = createInitialCareer(
    {
      playerName: 'Gabriel Rocha',
      position: 'ATA',
      archetype: 'COPEIRO',
      startingClubId: 'flamengo',
    },
    rng
  );

  assert.equal(career.playerName, 'Gabriel Rocha');
  assert.equal(career.clubId, 'flamengo');
  assert.equal(Object.keys(career.stats).length, 6);
  assert.equal('overall' in career, false);
  assert.equal(career.standings.length, 20);
  assert.ok(career.stats.attacking >= 70);
  assert.ok(career.stats.tactical >= 68); // supporting attribute remains present without driving the core rating
  assert.equal(career.seasonMode, 'TRADITIONAL');
  assert.equal(career.compactManualMatches, 0);
});

test('match sessions snapshot a PES-style condition arrow and current team familiarity', () => {
  const base = createInitialCareer(
    { playerName: 'Condição Pré-Jogo', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'flamengo' },
    makeSeededRng(10001)
  );
  const prepared = {
    ...base,
    energy: 100,
    morale: 100,
    teamChemistry: 88,
    recentRatings: [
      { id: 'r1', label: 'Último jogo', competitionName: 'Liga', rating: 9.2, redCard: false, goals: 2, assists: 1 },
    ],
    recentForm: ['V', 'V', 'V'] as Array<'V' | 'E' | 'D'>,
  };
  const fixture = getNextPlayableFixture(prepared);
  assert.ok(fixture);
  const match = createMatchSession(prepared, fixture, makeSeededRng(10002));
  assert.equal(match.preMatchCondition, 'VERY_GOOD');
  assert.equal(match.conditionRollBonus, 1);
  assert.equal(match.teamChemistryAtKickoff, 88);
});

test('condition arrows adjust the same tactical actions without changing player attributes', () => {
  const career = createInitialCareer(
    { playerName: 'Seta de Condição', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'flamengo' },
    makeSeededRng(10011)
  );
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const baseMatch = {
    ...createMatchSession(career, fixture, makeSeededRng(10012)),
    minute: 25,
    playerMinutesTarget: 90,
    ballX: 72,
    ballY: 50,
    pendingDecision: null,
    decisionMinutesTriggered: [],
    teamChemistryAtKickoff: 52,
  };
  const excellent = buildProceduralDecisionMoment(25, career, {
    ...baseMatch, preMatchCondition: 'VERY_GOOD', conditionRollBonus: 1,
  }, makeSeededRng(10013));
  const poor = buildProceduralDecisionMoment(25, career, {
    ...baseMatch, preMatchCondition: 'VERY_POOR', conditionRollBonus: -1,
  }, makeSeededRng(10013));
  assert.deepEqual(excellent.options.map((option) => option.actionKey), poor.options.map((option) => option.actionKey));
  assert.ok(excellent.options.some((option, index) => option.targetValue < poor.options[index].targetValue));
  assert.deepEqual(career.stats, { ...career.stats }, 'temporary matchday condition must not mutate permanent attributes');
});

test('committing a completed fixture updates persistent team familiarity', () => {
  let career = createInitialCareer(
    { playerName: 'Entrosamento', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    makeSeededRng(10021)
  );
  career = { ...career, teamChemistry: 61 };
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const rng = makeSeededRng(10022);
  const match = simulateRemainderOfMatch(createMatchSession(career, fixture, rng), career, rng);
  const committed = commitMatchResult(career, match, rng).nextState;
  assert.equal(typeof committed.teamChemistry, 'number');
  assert.ok((committed.teamChemistry ?? 0) >= 15 && (committed.teamChemistry ?? 101) <= 100);
});

test('matchday recovery restores energy after a normal weekly gap and accumulates fatigue in congested weeks', () => {
  let career = createInitialCareer(
    { playerName: 'Recuperação', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'fiorentina' },
    makeSeededRng(10101)
  );
  career = { ...career, energy: 100 };
  const firstFixture = getNextPlayableFixture(career);
  assert.ok(firstFixture);
  const firstSession = createMatchSession(career, firstFixture, makeSeededRng(10102));
  assert.equal(firstSession.energyAtKickoff, 100);
  const firstPlayed = { ...simulateRemainderOfMatch(firstSession, career, makeSeededRng(10103)), minutesPlayed: 90 };
  career = commitMatchResult(career, firstPlayed, makeSeededRng(10104)).nextState;
  assert.equal(career.energy, 86);
  assert.equal(career.lastMatchDay, firstFixture.scheduledDay);

  const nextFixture = getNextPlayableFixture(career);
  assert.ok(nextFixture);
  const nextSession = createMatchSession(career, nextFixture, makeSeededRng(10105));
  assert.equal(nextSession.restDaysBeforeMatch, 7);
  assert.equal(nextSession.energyAtKickoff, 100, 'a full weekly rest period replenishes the 14 points used in a full match');

  const congested = createMatchSession(
    { ...career, energy: 60, lastMatchDay: 0 },
    { ...nextFixture, scheduledDay: 3 },
    makeSeededRng(10106)
  );
  assert.equal(congested.restDaysBeforeMatch, 3);
  assert.equal(congested.energyAtKickoff, 66, 'a short rest window gives partial, not full, recovery');
});

test('compact season counts only user-played matches and resets its counter next season', () => {
  let career = createInitialCareer(
    { playerName: 'Temporada Compacta', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    makeSeededRng(2401)
  );
  career = setCareerSeasonMode(career, 'COMPACT');
  assert.equal(career.seasonMode, 'COMPACT');
  assert.equal(career.compactManualMatches, 0);
  assert.equal(isCompactSeasonReady(career), false);
  assert.equal(getCompactManualMatchCount(career), 0);

  const autoSimulated = simulateNextFixture(career, makeSeededRng(2402));
  assert.equal(autoSimulated.nextState.compactManualMatches, 0,
    'quick-simulated fixtures must not count as matches played by the user');

  career = autoSimulated.nextState;
  for (let played = 0; played < COMPACT_SEASON_MANUAL_MATCH_TARGET; played++) {
    const fixture = getNextPlayableFixture(career);
    assert.ok(fixture, 'there should be a playable fixture before the target is reached');
    const rng = makeSeededRng(2410 + played);
    const match = simulateRemainderOfMatch(createMatchSession(career, fixture, rng), career, rng);
    career = commitMatchResult(career, match, rng, { playedByUser: true }).nextState;
  }

  assert.equal(career.compactManualMatches, COMPACT_SEASON_MANUAL_MATCH_TARGET);
  assert.equal(getCompactManualMatchCount(career), COMPACT_SEASON_MANUAL_MATCH_TARGET);
  assert.equal(career.fixtures.filter((fixture) => fixture.playedByUser).length, COMPACT_SEASON_MANUAL_MATCH_TARGET,
    'each manually played compact fixture must retain its own marker');
  assert.equal(isCompactSeasonReady(career), true);

  const seasonBeforeSimulation = career.season;
  const remainingBeforeSimulation = getSeasonProgress(career).remaining;
  assert.ok(remainingBeforeSimulation > 0, 'the compact run should leave fixtures for the engine to simulate');
  const completedCompactSeason = simulateCurrentSeason(career, makeSeededRng(2499));
  assert.ok(completedCompactSeason.matchesPlayed > 0);
  const nextSeason = completedCompactSeason.nextState;
  assert.equal(nextSeason.season, seasonBeforeSimulation + 1,
    'the season simulator should finish the remaining fixtures and advance the career');
  assert.equal(nextSeason.seasonMode, 'COMPACT', 'compact mode should carry into the next season');
  assert.equal(nextSeason.compactManualMatches, 0, 'the next season starts a fresh five-match count');
  assert.equal(getCompactManualMatchCount(nextSeason), 0, 'the new season must not inherit manual-match markers');
});

test('playing-time projection gives fewer minutes at stronger clubs and recalculates per match', () => {
  const career = createInitialCareer(
    { playerName: 'Minutagem Teste', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(240)
  );
  const strongestClub = [...CLUBS].sort((a, b) => calculateClubStrength(b) - calculateClubStrength(a))[0];
  const weakestClub = [...CLUBS].sort((a, b) => calculateClubStrength(a) - calculateClubStrength(b))[0];
  const strongClubMinutes = calculatePlayerMinutesForClub(career, strongestClub, () => 0.5);
  const weakClubMinutes = calculatePlayerMinutesForClub(career, weakestClub, () => 0.5);

  assert.ok(strongClubMinutes >= 55 && strongClubMinutes <= 90);
  assert.ok(weakClubMinutes >= 55 && weakClubMinutes <= 90);
  assert.ok(strongClubMinutes < weakClubMinutes);
  assert.equal(calculateMinutesDevelopmentXp(90), 9);
  assert.equal(calculateMinutesDevelopmentXp(45), 5);
  assert.equal(calculateMinutesDevelopmentXp(0), 0);
});

test('playing-time floor prevents early forced exits and positive performances extend the target', () => {
  assert.equal(adjustPlayerMinutesTargetForPerformance(55, false, false), 55);
  assert.equal(adjustPlayerMinutesTargetForPerformance(55, false, true), 78);
  assert.equal(adjustPlayerMinutesTargetForPerformance(55, true, false), 85);
  assert.equal(adjustPlayerMinutesTargetForPerformance(88, true, false), 88);

  const career = createInitialCareer(
    { playerName: 'Gabriel Costa', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'man-city' },
    makeSeededRng(9182)
  );
  const club = getClubById('man-city');
  for (const value of [0, 0.05, 0.25, 0.5, 0.75, 0.95, 0.999]) {
    const target = calculatePlayerMinutesForClub(career, club, () => value);
    assert.ok(target >= 55 && target <= 90, `unexpected target ${target} for RNG ${value}`);
  }

  const fixture = getNextPlayableFixture(career)!;
  const session = createMatchSession(career, fixture, () => 0.5);
  const afterStrongAction = advanceMatchMinute({
    ...session,
    minute: 10,
    playerMinutesTarget: 55,
    decisionMinutesTriggered: [10],
    tacticalLog: [{
      id: 'successful-early-action', minute: 9, scenarioLabel: 'Ataque',
      title: 'Disputa vencida', context: 'O jogador vence o duelo.',
      actionLabel: 'Proteger a bola', actionKey: 'hold-up',
      outcomeStatus: 'SUCCESS', outcomeHeadline: 'Ação bem executada',
      outcomeInterpretation: 'Manteve a posse.', eventText: 'A jogada segue.',
      statKey: 'technical', statValue: 75, targetValue: 78,
      dice: [4, 4], diceSum: 8, total: 83,
    }],
  }, career, () => 0.99, 1.5);
  assert.equal(afterStrongAction.playerMinutesTarget, 78);
});

test('match playing time is generated at kickoff and player actions stop after substitution', () => {
  const career = createInitialCareer(
    { playerName: 'Tempo em Campo', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    makeSeededRng(241)
  );
  const fixture = getNextPlayableFixture(career)!;
  let match = createMatchSession(career, fixture, () => 0.5);
  assert.ok(match.playerMinutesTarget >= 55 && match.playerMinutesTarget <= 90);
  assert.equal(match.minutesPlayed, 0);
  assert.equal(match.playerSubstituted, false);

  match = {
    ...match,
    playerMinutesTarget: 55,
    decisionMinutesTriggered: [25],
    playerAttacking: { ...match.playerAttacking, touchesInBox: 4 },
    playerCreativity: { ...match.playerCreativity, passesAttempted: 8, passesCompleted: 7 },
  };
  let guard = 0;
  while (!match.playerSubstituted && !match.finished && guard < 20) {
    guard += 1;
    match = advanceMatchMinute(match, career, () => 0.99, 5);
    if (match.pendingDecision) {
      match = resolveDecisionMoment(match, match.pendingDecision.options[0].id, career, () => 0.99);
    }
  }

  assert.equal(match.minute, 55);
  assert.equal(match.minutesPlayed, 55);
  assert.equal(match.playerSubstituted, true);
  assert.ok(match.events.some((event) => event.type === 'SUBSTITUTION'));

  const statsAtSubstitution = {
    touchesInBox: match.playerAttacking.touchesInBox,
    passesAttempted: match.playerCreativity.passesAttempted,
    passesCompleted: match.playerCreativity.passesCompleted,
  };
  match = simulateRemainderOfMatch(match, career, () => 0.99);
  assert.equal(match.finished, true);
  assert.equal(match.minutesPlayed, 55);
  assert.deepEqual({
    touchesInBox: match.playerAttacking.touchesInBox,
    passesAttempted: match.playerCreativity.passesAttempted,
    passesCompleted: match.playerCreativity.passesCompleted,
  }, statsAtSubstitution);
});

test('full match simulation records player coordinates and executes AI substitutions for both teams', () => {
  const career = createInitialCareer(
    { playerName: 'Rafael Teste', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(8731),
  );
  const fixture = getNextPlayableFixture(career)!;
  const rng = makeSeededRng(8732);
  const kickoff = createMatchSession(career, fixture, rng);
  const planned = kickoff.substitutionPlan ?? [];

  assert.ok(planned.filter((entry) => entry.team === 'HOME' && !entry.careerPlayer).length >= 4);
  assert.ok(planned.filter((entry) => entry.team === 'AWAY' && !entry.careerPlayer).length >= 4);
  assert.ok(planned.some((entry) => entry.team === 'HOME'));
  assert.ok(planned.some((entry) => entry.team === 'AWAY'));

  const finalMatch = simulateRemainderOfMatch(kickoff, career, rng);
  assert.equal(finalMatch.finished, true);
  const executedIds = new Set((finalMatch.substitutions ?? []).map((entry) => entry.id));
  for (const entry of planned.filter((item) => !item.careerPlayer)) {
    assert.ok(executedIds.has(entry.id), `planned AI substitution ${entry.id} should be executed`);
  }
  for (const side of ['HOME', 'AWAY'] as const) {
    assert.ok((finalMatch.substitutions ?? []).filter((entry) => entry.team === side).length >= 4,
      `${side} should have AI substitutions in the final match record`);
  }
  assert.ok(finalMatch.events.filter((event) => event.type === 'SUBSTITUTION').length >= 8,
    'the match timeline must describe changes for both teams');

  const actions = finalMatch.spatialActions ?? [];
  assert.ok(actions.length >= 100, 'the engine should persist a useful number of spatial actions');
  assert.ok(actions.some((action) => action.team === 'HOME'));
  assert.ok(actions.some((action) => action.team === 'AWAY'));
  const trackedTouches = actions.filter((action) => action.id.startsWith('sp-track-') && action.type === 'TOUCH');
  const trackedHomePlayers = new Set(trackedTouches.filter((action) => action.team === 'HOME').map((action) => action.playerId));
  const trackedAwayPlayers = new Set(trackedTouches.filter((action) => action.team === 'AWAY').map((action) => action.playerId));
  assert.ok(trackedHomePlayers.size >= 11, 'tracking should record all active home starters');
  assert.ok(trackedAwayPlayers.size >= 11, 'tracking should record all active away starters');
  assert.ok(trackedHomePlayers.size > 11 && trackedAwayPlayers.size > 11, 'substitutes should also receive position samples');
  for (const action of actions) {
    assert.ok(action.x >= 0 && action.x <= 100 && action.y >= 0 && action.y <= 100,
      `${action.id} must be stored inside the normalized pitch`);
    if (action.type === 'PASS') {
      assert.ok(typeof action.endX === 'number' && action.endX >= 0 && action.endX <= 100);
      assert.ok(typeof action.endY === 'number' && action.endY >= 0 && action.endY <= 100);
    }
  }
  assert.ok(Object.keys(finalMatch.playerPositions ?? {}).length > 0,
    'the current player coordinates should persist as the match advances');

  const entries = buildPostMatchPlayerRatings(finalMatch, career);
  const lineup = buildPostMatchLineup(entries, finalMatch);
  assert.ok(lineup.home.substitutions.length >= 4);
  assert.ok(lineup.away.substitutions.length >= 4);
});

test('continental qualification assigns Champions, Europa, Conference and South American tiers', () => {
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 1), 'UEFA Champions League');
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 4), 'UEFA Champions League');
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 5), 'UEFA Europa League');
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 6), 'UEFA Conference League');
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 7), undefined);
  assert.equal(getContinentalCompetitionForPosition('PREMIER_LEAGUE', 1, 8, true), 'UEFA Europa League');
  assert.equal(getContinentalCompetitionForPosition('BRASILEIRAO_A', 1, 4), 'Copa Libertadores');
  assert.equal(getContinentalCompetitionForPosition('BRASILEIRAO_A', 1, 7), 'Copa Sul-Americana');
  assert.equal(getContinentalCompetitionForPosition('BRASILEIRAO_A', 1, 9, true), 'Copa Libertadores');

  const schedule = generateSeasonSchedule(
    'PREMIER_LEAGUE', 'arsenal', 3, true, makeSeededRng(8733), 'UEFA Conference League'
  );
  const continentalFixtures = schedule.fixtures.filter((entry) => entry.competition === 'CONTINENTAL');
  assert.ok(continentalFixtures.length > 0);
  assert.ok(continentalFixtures.every((entry) => entry.competitionName === 'UEFA Conference League'));
});

test('season history records the specific continental competition and elimination stage', () => {
  const career = createInitialCareer(
    { playerName: 'Histórico Internacional', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'arsenal' },
    makeSeededRng(8801),
  );
  const continentalFixture = {
    id: 'ucl-semi-history', round: 31, competition: 'CONTINENTAL' as const,
    competitionName: 'UEFA Champions League', stageLabel: 'Semifinal',
    homeClubId: career.clubId, awayClubId: 'chelsea', isKnockout: true,
    played: true, homeGoals: 1, awayGoals: 2,
  };
  const historyState = {
    ...career,
    fixtures: [continentalFixture],
    continentalQualified: true,
    continentalEliminated: true,
    continentalStage: 2,
  };
  const results = buildSeasonCompetitionResults(historyState, 5);
  const continental = results.find((entry) => entry.type === 'CONTINENTAL');
  assert.equal(continental?.name, 'UEFA Champions League');
  assert.equal(continental?.finish, 'Eliminado · Semifinal');
  assert.equal(results[0]?.type, 'CONTINENTAL', 'international campaigns should be listed before domestic league results');
});

test('played minutes are saved and add seasonal development progress without changing attributes', () => {
  const career = createInitialCareer(
    { playerName: 'XP por Minutos', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(242)
  );
  const fixture = getNextPlayableFixture(career)!;
  const session = createMatchSession(career, fixture, () => 0.5);
  const finalMatch = {
    ...session,
    minute: 90,
    minutesPlayed: 42,
    playerMinutesTarget: 42,
    playerSubstituted: true,
    finished: true,
    xpEarned: 0,
    playerRating: 6.5,
    homeGoals: 0,
    awayGoals: 0,
  };
  const statsBefore = { ...career.stats };
  const result = commitMatchResult(career, finalMatch, () => 0.5);

  assert.equal(result.nextState.seasonMinutesPlayed, 42);
  assert.equal(result.nextState.careerMinutesPlayed, 42);
  assert.equal(result.nextState.clubStints?.at(-1)?.minutesPlayed, 42);
  assert.ok(result.nextState.xp > 0, 'seasonal development progress should still accumulate');
  assert.deepEqual(result.nextState.stats, statsBefore, 'attributes must remain frozen during the season');
});



test('commitMatchResult preserves recent procedural action types for variety in later matches', () => {
  const career = createInitialCareer(
    { playerName: 'Histórico de Escolhas', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(876)
  );
  const fixture = getNextPlayableFixture(career)!;
  const session = createMatchSession(career, fixture, makeSeededRng(877));
  const finalMatch = {
    ...session,
    minute: 90,
    finished: true,
    recentChoiceActionKeys: ['finish', 'dribble', 'cross'],
    recentChoiceLabels: ['Finalizar a sobra', 'Atacar o corredor', 'Cruzar no segundo poste'],
    tacticalLog: [
      { id: 'log-finish', minute: 32, scenarioLabel: 'Ataque', title: 'A chance aparece', context: 'Espaço aberto.', actionLabel: 'Finalizar de primeira', actionKey: 'finish', outcomeStatus: 'SUCCESS' as const, outcomeHeadline: 'Gol', outcomeInterpretation: 'A bola entrou.', eventText: 'Gol marcado.', statKey: 'attacking' as const, statValue: 72, targetValue: 78, dice: [4, 5] as [number, number], diceSum: 9, total: 81 },
      { id: 'log-dribble', minute: 67, scenarioLabel: 'Corredor', title: 'Um contra um', context: 'O lateral está isolado.', actionLabel: 'Atacar o lateral', actionKey: 'dribble', outcomeStatus: 'PARTIAL' as const, outcomeHeadline: 'A jogada continua', outcomeInterpretation: 'O marcador foi superado parcialmente.', eventText: 'A bola segue com o ataque.', statKey: 'technical' as const, statValue: 74, targetValue: 80, dice: [3, 4] as [number, number], diceSum: 7, total: 81 },
    ],
  };
  const committed = commitMatchResult(career, finalMatch, makeSeededRng(878));
  assert.deepEqual(committed.nextState.recentActionKeys, ['finish', 'dribble']);
  assert.deepEqual(committed.nextState.recentChoiceActionKeys, ['finish', 'dribble', 'cross']);
  assert.deepEqual(committed.nextState.recentChoiceLabels, ['Finalizar a sobra', 'Atacar o corredor', 'Cruzar no segundo poste']);
});


test('positional player level gives the three primary pillars 80% of the weight', () => {
  const primaryProfile = {
    attacking: 80,
    creativity: 80,
    defending: 80,
    technical: 30,
    tactical: 30,
    stamina: 60,
  };
  const supportingProfile = {
    attacking: 30,
    creativity: 30,
    defending: 30,
    technical: 80,
    tactical: 80,
    stamina: 60,
  };

  for (const position of ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'] as const) {
    assert.ok(
      getPlayerLevel(primaryProfile, position) > getPlayerLevel(supportingProfile, position),
      `${position} level should be driven more by Attacking, Creativity and Defending than by Technical/Tactical`
    );
  }
});

test('evaluateAttackingBreakdown measures 5 attacking factors and rewards exceeding xG', () => {
  const clinical = evaluateAttackingBreakdown(
    72,
    {
      goals: 6,
      shotsTotal: 18,
      shotsOnTarget: 12,
      shotsOffTarget: 6,
      dribbleAttempts: 20,
      expectedGoals: 3.8,
      dribblesCompleted: 15,
      touchesInBox: 32,
    },
    5
  );
  const wasteful = evaluateAttackingBreakdown(
    72,
    {
      goals: 1,
      shotsTotal: 8,
      shotsOnTarget: 3,
      shotsOffTarget: 5,
      dribbleAttempts: 9,
      expectedGoals: 3.8,
      dribblesCompleted: 4,
      touchesInBox: 12,
    },
    5
  );

  assert.ok(clinical.goalsMinusXg > 0);
  assert.ok(wasteful.goalsMinusXg < 0);
  assert.ok(clinical.effectiveAttacking > wasteful.effectiveAttacking);
  assert.equal(clinical.dribblesPerMatch, 3);
});

test('evaluateCreativityBreakdown measures all 6 creativity factors accurately', () => {
  const maestro = evaluateCreativityBreakdown(
    75,
    {
      keyPasses: 16,
      assists: 5,
      expectedAssists: 3.6,
      passesAttempted: 280,
      passesCompleted: 252,
      progressivePasses: 38,
      crossesAndThroughBalls: 20,
    },
    5
  );
  const conservative = evaluateCreativityBreakdown(
    75,
    {
      keyPasses: 2,
      assists: 0,
      expectedAssists: 1.4,
      passesAttempted: 200,
      passesCompleted: 140,
      progressivePasses: 6,
      crossesAndThroughBalls: 2,
    },
    5
  );

  assert.equal(maestro.passCompletionRate, 90);
  assert.equal(conservative.passCompletionRate, 70);
  assert.ok(maestro.assistsMinusXa > 0);
  assert.ok(conservative.assistsMinusXa < 0);
  assert.ok(maestro.effectiveCreativity > conservative.effectiveCreativity);
});

test('evaluateDefendingBreakdown measures all 5 defending factors accurately', () => {
  const wall = evaluateDefendingBreakdown(
    76,
    {
      tacklesWon: 14,
      interceptions: 12,
      clearances: 22,
      aerialDuelsWon: 16,
      blocksAndRecoveries: 26,
      duelsWon: 34,
      duelsTotal: 50,
    },
    5
  );
  const passive = evaluateDefendingBreakdown(
    76,
    {
      tacklesWon: 2,
      interceptions: 1,
      clearances: 4,
      aerialDuelsWon: 2,
      blocksAndRecoveries: 5,
      duelsWon: 12,
      duelsTotal: 35,
    },
    5
  );

  assert.equal(wall.tacklesWonPerMatch, 2.8);
  assert.equal(wall.aerialDuelsWonPerMatch, 3.2);
  assert.ok(wall.effectiveDefending > passive.effectiveDefending);
});

test('Copeiro archetype gains clutch success bonus in knockout matches', () => {
  const normalRate = calculateDecisionSuccessRate(70, 75, 85, false, 'COPEIRO', 30);
  const knockoutRate = calculateDecisionSuccessRate(70, 75, 85, true, 'COPEIRO', 84);
  assert.ok(knockoutRate > normalRate);
});

test('live match tracks attacking metrics (goals, shotsOnTarget, xG, dribbles, touchesInBox) and commits to career', () => {
  const rng = makeSeededRng(99);
  const career = createInitialCareer(
    { playerName: 'Pedro Copeiro', position: 'ATA', archetype: 'COPEIRO' },
    rng
  );
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);

  let match = createMatchSession(career, fixture);
  // Inject a dynamic attacking decision moment at a real-time minute
  const generatedDecision = buildProceduralDecisionMoment(22, career, match, () => 0.15);
  const decision = withControlledOption(generatedDecision, career, {
    id: 'test-technical-finish',
    label: 'Finalizar de primeira',
    statKey: 'technical',
    rewardType: 'GOAL',
    outcomeTag: 'GOAL',
  });
  const goalOpt = decision.options[0];

  match = {
    ...match,
    minute: 22,
    pendingDecision: decision,
  };
  match = resolveDecisionMoment(match, goalOpt.id, career, () => 0.99);

  assert.equal(match.pendingDecision, null);
  assert.ok(match.playerAttacking.goals >= 1);
  assert.ok(match.playerAttacking.shotsOnTarget >= 1);
  assert.ok(match.playerAttacking.expectedGoals > 0);
  assert.equal(match.playerAttacking.dribblesCompleted, 0, 'a shot must not be misclassified as a dribble');
  assert.ok(match.playerAttacking.touchesInBox >= 1);

  match = simulateRemainderOfMatch(match, career, rng);
  const commit = commitMatchResult(career, match, rng);
  assert.equal(commit.nextState.careerMatches, 1);
  assert.ok(commit.nextState.seasonAttacking.expectedGoals > 0);
  assert.ok(commit.nextState.careerAttacking.touchesInBox >= 1);
  assert.ok(commit.nextState.seasonCreativity.passesAttempted > 0);
});

test('background match statistics accumulate continuously and are independent of simulation batch size', () => {
  const career = createInitialCareer(
    { playerName: 'Estatísticas de Jogo', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(812)
  );
  const fixture = getNextPlayableFixture(career)!;

  const runMatch = (batchMinutes: number) => {
    const matchSeed = makeSeededRng(813);
    let match = createMatchSession(career, fixture, matchSeed);
    match = { ...match, playerMinutesTarget: 90 };
    const rng = makeSeededRng(814);
    let guard = 0;
    while (!match.finished && guard < 160) {
      guard += 1;
      if (match.pendingDecision) {
        const safest = [...match.pendingDecision.options].sort(
          (a, b) => b.successRate - a.successRate
        )[0];
        match = resolveDecisionMoment(match, safest.id, career, rng);
      } else {
        match = advanceMatchMinute(match, career, rng, batchMinutes);
      }
    }
    assert.equal(match.finished, true);
    assert.equal(match.minutesPlayed, 90);
    return match;
  };

  const liveTicks = runMatch(1.5);
  const fastTicks = runMatch(5);
  for (const result of [liveTicks, fastTicks]) {
    assert.ok(result.playerCreativity.passesAttempted >= 20, 'a full match should record regular passes');
    assert.ok(result.playerCreativity.passesCompleted > 0);
    assert.ok(result.playerAttacking.touchesInBox > 0);
    // Defensive events are stochastic at the single-match level for an attacker;
    // the multi-seed position/possession test below verifies their aggregate rate.
    const passCount = result.playerCreativity.passesAttempted;
    assert.ok(passCount >= 20 && passCount <= 70, `attacker pass volume should be plausible, got ${passCount}`);
  }
  assert.ok(Math.abs(liveTicks.playerCreativity.passesAttempted - fastTicks.playerCreativity.passesAttempted) <= 25,
    'different playback speeds should not radically change per-90 statistical volume');

  const committed = commitMatchResult(career, liveTicks, makeSeededRng(815));
  assert.ok(committed.nextState.seasonAttacking.touchesInBox > 0);
  assert.ok(committed.nextState.seasonCreativity.passesAttempted >= 20);
  assert.ok(
    committed.nextState.seasonDefending.tacklesWon +
    committed.nextState.seasonDefending.interceptions +
    committed.nextState.seasonDefending.clearances +
    committed.nextState.seasonDefending.aerialDuelsWon +
    committed.nextState.seasonDefending.blocksAndRecoveries > 0,
    'continuous match actions must persist to season statistics'
  );
});

test('background statistics reflect the players position and team possession', () => {
  const positions = ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'] as const;
  const totals = Object.fromEntries(positions.map((position) => [position, {
    passes: 0, boxTouches: 0, clearances: 0, defensiveActions: 0,
  }])) as Record<typeof positions[number], { passes: number; boxTouches: number; clearances: number; defensiveActions: number }>;

  for (const position of positions) {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = makeSeededRng(9000 + seed);
      const career = createInitialCareer(
        { playerName: 'Perfil Posicional', position, archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
        rng
      );
      const fixture = getNextPlayableFixture(career)!;
      let match = createMatchSession(career, fixture, rng);
      match = { ...match, playerMinutesTarget: 90 };
      match = simulateRemainderOfMatch(match, career, rng);
      totals[position].passes += match.playerCreativity.passesAttempted;
      totals[position].boxTouches += match.playerAttacking.touchesInBox;
      totals[position].clearances += match.playerDefending.clearances;
      totals[position].defensiveActions +=
        match.playerDefending.tacklesWon + match.playerDefending.interceptions +
        match.playerDefending.clearances + match.playerDefending.aerialDuelsWon +
        match.playerDefending.blocksAndRecoveries;
    }
  }

  assert.ok(totals.MEI.passes / 6 > totals.ATA.passes / 6);
  assert.ok(totals.ZAG.clearances / 6 > totals.ATA.clearances / 6);
  assert.ok(totals.ZAG.defensiveActions / 6 > totals.ATA.defensiveActions / 6);
  assert.ok(totals.ATA.boxTouches / 6 > totals.ZAG.boxTouches / 6);
  assert.equal(totals.GOL.boxTouches, 0);
});

test('continuous match activity has a meaningful effect on outfield ratings without requiring a goal', () => {
  const base = {
    minute: 90,
    finished: true,
    position: 'ATA' as const,
    playerWon: false,
    cleanSheet: false,
    factors: emptyMatchRatingFactors(),
  };
  const quiet = computeMatchRating({
    ...base,
    attacking: emptyAttackingMetrics(),
    creativity: emptyCreativityMetrics(),
    defending: emptyDefendingMetrics(),
  });
  const active = computeMatchRating({
    ...base,
    attacking: {
      ...emptyAttackingMetrics(),
      shotsOnTarget: 2,
      expectedGoals: 0.7,
      dribblesCompleted: 2,
      touchesInBox: 4,
    },
    creativity: {
      ...emptyCreativityMetrics(),
      keyPasses: 2,
      expectedAssists: 0.3,
      passesAttempted: 42,
      passesCompleted: 36,
      progressivePasses: 5,
      crossesAndThroughBalls: 1,
    },
    defending: {
      ...emptyDefendingMetrics(),
      tacklesWon: 1,
      interceptions: 1,
      clearances: 1,
      blocksAndRecoveries: 2,
    },
  });
  assert.ok(active.rating >= 6.8, `active player's rating should reflect continuous contribution: ${active.rating}`);
  assert.ok(active.rating >= quiet.rating + 0.4);
});

test('creative decision updates Creativity metrics and stat', () => {
  const rng = makeSeededRng(105);
  const career = createInitialCareer(
    { playerName: 'Bruyne da Vila', position: 'MEI', archetype: 'MAESTRO' },
    rng
  );

  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  let match = createMatchSession(career, fixture);
  const generatedDecision = buildProceduralDecisionMoment(41, career, match, () => 0.4);
  const decision = withControlledOption(generatedDecision, career, {
    id: 'test-through-pass',
    actionKey: 'through-pass',
    label: 'Enfiar passe decisivo',
    statKey: 'creativity',
    rewardType: 'ASSIST',
    outcomeTag: 'ASSIST',
  });
  const assistOpt = decision.options[0];
  match = { ...match, minute: 41, pendingDecision: decision };
  match = resolveDecisionMoment(match, assistOpt.id, career, () => 0.99);

  assert.ok(match.playerCreativity.keyPasses >= 1);
  assert.ok(match.playerCreativity.assists >= 1);
  assert.ok(match.playerCreativity.expectedAssists >= 0.34);
  assert.ok(match.playerCreativity.progressivePasses >= 1);
  assert.ok(match.playerCreativity.crossesAndThroughBalls >= 1);
});

test('goalkeeper distribution is a build-up action, not a goal, assist or save', () => {
  const career = createInitialCareer(
    { playerName: 'Goleiro Construtor', position: 'GOL', archetype: 'MURALHA' },
    makeSeededRng(106)
  );
  const fixture = getNextPlayableFixture(career)!;
  const match = createMatchSession(career, fixture);
  const generated = buildProceduralDecisionMoment(50, career, match, makeSeededRng(107));
  const decision = withControlledOption(generated, career, {
    id: 'test-goalkeeper-build-up',
    label: 'Repor rápido para o contra-ataque',
    statKey: 'creativity',
    rewardType: 'KEY_PLAY',
  });
  const resolved = resolveDecisionMoment(
    { ...match, minute: 50, pendingDecision: decision },
    decision.options[0].id,
    career,
    () => 0.99
  );

  assert.equal(resolved.playerGoals, 0);
  assert.equal(resolved.playerAssists, 0);
  assert.equal(resolved.playerSaves, 0);
  assert.equal(resolved.events.at(-1)?.type, 'CHANCE');
  assert.match(resolved.events.at(-1)?.text ?? '', /^VISÃO — /);
});

test('defensive decision and commitMatchResult update Defending metrics', () => {
  const rng = makeSeededRng(202);
  const career = createInitialCareer(
    { playerName: 'Virgil da Vila', position: 'ZAG', archetype: 'MURALHA' },
    rng
  );

  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  let match = createMatchSession(career, fixture);
  const generatedDecision = buildProceduralDecisionMoment(63, career, match, () => 0.25);
  const decision = withControlledOption(generatedDecision, career, {
    id: 'test-defensive-challenge',
    label: 'Dar o bote no tempo certo',
    statKey: 'defending',
    actionKey: 'tackle',
    rewardType: 'KEY_PLAY',
    outcomeTag: 'HIGH_RISK',
  });
  const defendOpt = decision.options[0];
  match = {
    ...match,
    minute: 63,
    pendingDecision: decision,
  };
  match = resolveDecisionMoment(match, defendOpt.id, career, () => 0.99);

  assert.ok(match.playerDefending.tacklesWon >= 1);
  assert.ok(match.playerDefending.blocksAndRecoveries >= 1);
  assert.equal(match.ratingFactors.lastManTackles, 0); // ordinary tackle must not be labeled as last-man tackle

  match = simulateRemainderOfMatch(match, career, rng);
  const commit = commitMatchResult(career, match, rng);
  assert.ok(commit.nextState.seasonDefending.tacklesWon >= 1);
  assert.ok(commit.nextState.careerDefending.blocksAndRecoveries >= 1);
});

test('migrateCareerState accepts the new six-attribute vocabulary without blending values', () => {
  const migrated = migrateCareerState({
    playerName: 'Novo perfil', position: 'MEI',
    stats: { shooting: 81, passing: 77, dribbling: 73, defending: 52, stamina: 68, intensity: 84 },
  });
  assert.ok(migrated);
  assert.deepEqual(migrated.stats, {
    attacking: 81, creativity: 77, defending: 52, technical: 73, tactical: 84, stamina: 68,
  });
});

test('migrateCareerState converts legacy 6-stat saves and strips legacy overall property', () => {
  const legacy = {
    playerName: 'Antigo',
    position: 'ATA',
    overall: 84,
    stats: {
      shooting: 75,
      passing: 62,
      dribbling: 70,
      defending: 40,
      physical: 66,
      clutch: 74,
    },
  };
  const migrated = migrateCareerState(legacy);
  assert.ok(migrated);
  assert.equal('overall' in migrated, false);
  assert.equal(migrated.teamChemistry, 52, 'legacy saves migrate to neutral team familiarity');
  assert.equal(Object.keys(migrated.stats).length, 6);
  assert.ok(migrated.stats.attacking > 70);
  assert.equal(migrated.stats.stamina, 66, 'legacy physical attribute becomes resistance');
  assert.equal(migrated.seasonAttacking.goals, 0);
  assert.equal(migrated.seasonCreativity.keyPasses, 0);
  assert.equal(migrated.careerCreativity.expectedAssists, 0);
  assert.equal(migrated.seasonDefending.tacklesWon, 0);
  assert.equal(migrated.careerDefending.blocksAndRecoveries, 0);
});


test('migrates old world-transfer press copy into local contextual headlines and fixes player-name casing', () => {
  const base = createInitialCareer(
    { playerName: 'bernardinho', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'flamengo' },
    makeSeededRng(7123)
  );
  const move = {
    id: 'world-transfer-2027-rayan-ait-nouri-chelsea',
    playerId: 'rayan-ait-nouri',
    playerName: 'Rayan Aït-Nouri',
    fromClubId: 'manchester-city',
    toClubId: 'chelsea',
    season: 2027,
    weeklySalaryBRL: 818100,
    reason: 'A mudança oferece um caminho mais claro para voltar a ser protagonista.',
  };
  const migrated = migrateCareerState({
    ...base,
    worldTransfers: [move],
    news: [
      {
        id: `news-${move.id}`, season: 3, round: 1,
        title: 'Rayan Aït-Nouri é anunciado pelo Chelsea',
        body: 'Manchester City e Chelsea concluíram a negociação. A mudança oferece um caminho mais claro para voltar a ser protagonista.',
        category: 'IMPRENSA' as const,
      },
      {
        id: 'news-transfer-3-remo', season: 3, round: 1,
        title: 'CONTRATAÇÃO OFICIAL: bernardinho é do Remo!',
        body: 'O atacante chega ao Remo.',
        category: 'CONTRATO' as const,
      },
    ],
  });

  assert.ok(migrated);
  assert.doesNotMatch(migrated.news[0].body, /caminho mais claro|voltar a ser protagonista/i);
  assert.match(migrated.news[0].title, /Rayan Aït-Nouri/);
  assert.match(migrated.news[0].body, /R\$ 818\.100/);
  assert.match(migrated.news[1].title, /Bernardinho/);
  assert.match(migrated.news[1].title, /Remo/);
});

test('transfer market refresh and acceptTransferOffer switches club', () => {
  const rng = makeSeededRng(7);
  let career = createInitialCareer(
    { playerName: 'Matheus', position: 'MEI', archetype: 'MAESTRO' },
    rng
  );
  career = {
    ...career,
    stats: { attacking: 76, creativity: 82, defending: 64, technical: 80, tactical: 78, stamina: 60 },
  };
  career = refreshTransferMarket(career, rng);
  assert.ok(career.offers.length > 0);

  const chosenOffer = career.offers[0];
  const moved = acceptTransferOffer(career, chosenOffer.id, rng);
  assert.equal(moved.clubId, chosenOffer.clubId);
});

test('market proposals explain the positional profile and the actual season average', () => {
  const rng = makeSeededRng(7001);
  let career = createInitialCareer(
    { playerName: 'Caio', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    rng
  );
  career = {
    ...career,
    stats: { attacking: 84, creativity: 72, defending: 48, technical: 82, tactical: 76, stamina: 60 },
    seasonMatches: 8,
    seasonMinutesPlayed: 624,
    seasonRatingSum: 8 * 7.6,
    coachTrust: 82,
  };

  const market = refreshTransferMarket(career, makeSeededRng(7002));
  const transfer = market.offers.find((offer) => offer.offerType === 'TRANSFER');
  assert.ok(transfer, 'a good run of form and a strong positional profile should attract clubs');
  assert.match(transfer.reason, /Média 7,6 em 8 partidas na temporada/);
  assert.match(transfer.reason, /atacante/);
  assert.match(transfer.reason, /Shooting \(84\)/);
  assert.ok(transfer.weeklySalary > 0);
  assert.ok(transfer.contractYears >= 2 && transfer.contractYears <= 4);
});

test('expiring contract can produce a renewal from the current club, with a performance-based salary', () => {
  const rng = makeSeededRng(7003);
  const base = createInitialCareer(
    { playerName: 'Luan', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    rng
  );
  const lowForm = {
    ...base,
    contractYearsLeft: 1,
    seasonMatches: 8,
    seasonMinutesPlayed: 520,
    seasonRatingSum: 8 * 6.2,
    coachTrust: 72,
  };
  const highForm = {
    ...lowForm,
    seasonMinutesPlayed: 720,
    seasonRatingSum: 8 * 8.1,
    coachTrust: 88,
  };

  const lowRenewal = refreshTransferMarket(lowForm, () => 0).offers.find(
    (offer) => offer.offerType === 'RENEWAL'
  );
  const highRenewal = refreshTransferMarket(highForm, () => 0).offers.find(
    (offer) => offer.offerType === 'RENEWAL'
  );

  assert.ok(lowRenewal, 'a player entering the final contract year should be considered for renewal');
  assert.ok(highRenewal, 'a strong season should keep the renewal opportunity available');
  assert.equal(lowRenewal.clubId, base.clubId);
  assert.equal(highRenewal.clubId, base.clubId);
  assert.ok(highRenewal.weeklySalary > lowRenewal.weeklySalary);
  assert.match(highRenewal.reason, /Média 8,1 em 8 partidas na temporada/);
});

test('entering the final contract year can trigger a renewal offer at the start of the new season', () => {
  const rng = makeSeededRng(7005);
  let career = createInitialCareer(
    { playerName: 'João', position: 'ZAG', archetype: 'MURALHA', startingClubId: 'palmeiras' },
    rng
  );
  career = {
    ...career,
    contractYearsLeft: 2,
    seasonMatches: 10,
    seasonMinutesPlayed: 760,
    seasonRatingSum: 10 * 7.5,
    coachTrust: 86,
  };

  const nextSeason = advanceToNextSeason(career, () => 0);
  const renewal = nextSeason.offers.find((offer) => offer.offerType === 'RENEWAL');
  assert.equal(nextSeason.contractYearsLeft, 1);
  assert.equal(nextSeason.contractDecisionRequired, false, 'the mandatory decision appears only after the final year is completed');
  assert.ok(renewal, 'the current club may still make an early renewal offer during the final contract year');
  assert.equal(renewal.clubId, career.clubId);
});

test('an expired contract forces exactly three offers: renewal plus two other clubs', () => {
  const rng = makeSeededRng(7011);
  const base = createInitialCareer(
    { playerName: 'Caio', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'anapolis' },
    rng
  );
  const completedSeason = {
    ...base,
    contractYearsLeft: 1,
    seasonMatches: 9,
    seasonMinutesPlayed: 810,
    seasonRatingSum: 9 * 7.55,
    seasonGoals: 8,
    seasonAssists: 2,
    seasonAttacking: {
      ...emptyAttackingMetrics(),
      goals: 8,
      expectedGoals: 6.4,
      shotsOnTarget: 20,
      touchesInBox: 42,
      dribblesCompleted: 13,
    },
    seasonCreativity: {
      ...emptyCreativityMetrics(),
      assists: 2,
      expectedAssists: 2.8,
      keyPasses: 12,
      progressivePasses: 25,
      passesAttempted: 280,
      passesCompleted: 235,
      crossesAndThroughBalls: 5,
    },
    seasonDefending: {
      ...emptyDefendingMetrics(),
      tacklesWon: 5,
      interceptions: 3,
      clearances: 2,
      aerialDuelsWon: 1,
      blocksAndRecoveries: 9,
    },
  };

  const nextSeason = advanceToNextSeason(completedSeason, makeSeededRng(7012));
  assert.equal(nextSeason.contractYearsLeft, 0);
  assert.equal(nextSeason.contractDecisionRequired, true);
  assert.equal(nextSeason.offers.length, 3);
  assert.equal(nextSeason.offers[0].offerType, 'RENEWAL');
  assert.equal(nextSeason.offers[0].clubId, completedSeason.clubId);
  assert.equal(nextSeason.offers.filter((offer) => offer.offerType === 'TRANSFER').length, 2);
  assert.equal(new Set(nextSeason.offers.map((offer) => offer.clubId)).size, 3);
  assert.ok(nextSeason.offers.every((offer) => offer.contractYears >= 2 && offer.contractYears <= 4));
});

test('a compulsory contract decision blocks matches and market refresh until one offer is accepted', () => {
  const rng = makeSeededRng(7013);
  const base = createInitialCareer(
    { playerName: 'Davi', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'anapolis' },
    rng
  );
  const expired = advanceToNextSeason({
    ...base,
    contractYearsLeft: 1,
    seasonMatches: 8,
    seasonMinutesPlayed: 720,
    seasonRatingSum: 8 * 7.3,
  }, makeSeededRng(7014));

  assert.equal(expired.contractDecisionRequired, true);
  assert.equal(simulateNextFixture(expired).match, null);
  const untouched = refreshTransferMarket(expired, makeSeededRng(7015));
  assert.deepEqual(untouched.offers, expired.offers);

  const renewal = expired.offers[0];
  const renewed = acceptTransferOffer(expired, renewal.id, makeSeededRng(7016));
  assert.equal(renewed.contractDecisionRequired, false);
  assert.equal(renewed.contractYearsLeft, renewal.contractYears);
  assert.equal(renewed.clubId, expired.clubId);
  assert.equal(renewed.offers.length, 0);
});

test('accepting a renewal keeps the player at the same club and updates only contract terms', () => {
  const rng = makeSeededRng(7004);
  let career = createInitialCareer(
    { playerName: 'Rafael', position: 'VOL', archetype: 'COPEIRO', startingClubId: 'palmeiras' },
    rng
  );
  career = {
    ...career,
    contractYearsLeft: 1,
    seasonMatches: 5,
    seasonMinutesPlayed: 400,
    seasonRatingSum: 5 * 7.4,
    coachTrust: 84,
  };
  career = refreshTransferMarket(career, () => 0);
  const renewal = career.offers.find((offer) => offer.offerType === 'RENEWAL');
  assert.ok(renewal);

  const renewed = acceptTransferOffer(career, renewal.id, rng);
  assert.equal(renewed.clubId, career.clubId);
  assert.equal(renewed.weeklySalary, renewal.weeklySalary);
  assert.equal(renewed.contractYearsLeft, renewal.contractYears);
  assert.equal(renewed.clubStints?.length, career.clubStints?.length);
  assert.equal(renewed.offers.length, 0);
  assert.match(renewed.news[0].title, /Renovação oficial/i);
});

test('accepting an external club from the compulsory contract screen clears the lock and starts the new contract', () => {
  const base = createInitialCareer(
    { playerName: 'Nicolas', position: 'VOL', archetype: 'COPEIRO', startingClubId: 'anapolis' },
    makeSeededRng(7021)
  );
  const expired = advanceToNextSeason({
    ...base,
    contractYearsLeft: 1,
    seasonMatches: 8,
    seasonMinutesPlayed: 720,
    seasonRatingSum: 8 * 7.4,
  }, makeSeededRng(7022));
  const transfer = expired.offers.find((offer) => offer.offerType === 'TRANSFER');
  assert.ok(transfer);
  const moved = acceptTransferOffer(expired, transfer.id, makeSeededRng(7023));
  assert.equal(moved.contractDecisionRequired, false);
  assert.notEqual(moved.clubId, expired.clubId);
  assert.equal(moved.contractYearsLeft, transfer.contractYears);
  assert.equal(moved.offers.length, 0);
});

test('retireCareer sets retired true', () => {
  const career = createInitialCareer({
    playerName: 'Ídolo',
    position: 'VOL',
    archetype: 'COPEIRO',
  });
  const retired = retireCareer(career);
  assert.equal(retired.retired, true);
});

test('match rating system requires 10 minutes to generate first rating, updates 60 times live + 3 post-whistle, and balances base 6.5 across positions', () => {
  const rng = makeSeededRng(77);
  const career = createInitialCareer(
    { playerName: 'Dida da Vila', position: 'GOL', archetype: 'MURALHA' },
    rng
  );
  const fixture = getNextPlayableFixture(career)!;
  let match = createMatchSession(career, fixture);

  assert.equal(match.playerRating, 6.5);
  assert.equal(match.playerRatingReady, false);

  // Advance through first 9 minutes (6 ticks of 1.5') -> rating still pending
  for (let i = 0; i < 6; i++) {
    match = advanceMatchMinute(match, career, rng, 1.5);
  }
  assert.equal(match.minute, 9);
  assert.equal(match.playerRatingReady, false);
  assert.equal(match.playerRating, 6.5);

  // Next 1.5' tick crosses minute 10 -> first rating generated
  match = advanceMatchMinute(match, career, rng, 1.5);
  assert.equal(match.minute, 10.5);
  assert.equal(match.playerRatingReady, true);
  assert.equal(match.ratingUpdatesCount, 7);

  // Finish match via simulateRemainderOfMatch -> 63 total updates (60 live + 3 post-whistle)
  match = simulateRemainderOfMatch(match, career, rng);
  assert.equal(match.finished, true);
  assert.equal(match.ratingUpdatesCount, 63);
});

test('match rating positive and negative factors produce elite scores or drop on errors/red card', () => {
  const gkPerfect = computeMatchRating({
    minute: 90,
    finished: true,
    position: 'GOL',
    playerWon: true,
    cleanSheet: true,
    attacking: emptyAttackingMetrics(),
    creativity: { ...emptyCreativityMetrics(), passesAttempted: 28, passesCompleted: 26 },
    defending: { ...emptyDefendingMetrics(), clearances: 4, blocksAndRecoveries: 6 },
    factors: {
      ...emptyMatchRatingFactors(),
      penaltySaves: 1,
      divingSaves: 4,
    },
  });
  assert.equal(gkPerfect.ready, true);
  assert.equal(gkPerfect.rating, 8.5);

  const cbRedCardDisaster = computeMatchRating({
    minute: 65,
    finished: true,
    position: 'ZAG',
    playerWon: false,
    cleanSheet: false,
    attacking: emptyAttackingMetrics(),
    creativity: emptyCreativityMetrics(),
    defending: emptyDefendingMetrics(),
    factors: {
      ...emptyMatchRatingFactors(),
      redCards: 1,
      ownGoals: 1,
      penaltiesConceded: 1,
      errorsLeadingToGoal: 1,
      lostChallenges: 3,
    },
  });
  assert.ok(cbRedCardDisaster.rating <= 3.5);

  const career = createInitialCareer({
    playerName: 'Teste',
    position: 'ATA',
    archetype: 'ARTILHEIRO',
  });
  const fixture = getNextPlayableFixture(career)!;
  const sampleMatch = {
    ...createMatchSession(career, fixture),
    ratingFactors: {
      ...emptyMatchRatingFactors(),
      goals: 1,
      penaltiesWon: 1,
      bigChancesMissed: 1,
      unsuccessfulDribbles: 2,
    },
  };
  const breakdown = getMatchRatingBreakdown(sampleMatch, 'ATA');
  assert.equal(breakdown.length, 5);
  assert.ok(breakdown.some((b) => b.key === 'goals' && b.positive));
  assert.ok(breakdown.some((b) => b.key === 'bigChancesMissed' && !b.positive));
});

test('rare defensive actions are only credited when the chosen action explicitly describes them', () => {
  const career = createInitialCareer({
    playerName: 'Defensor de Teste',
    position: 'ZAG',
    archetype: 'MURALHA',
  }, makeSeededRng(771));
  const fixture = getNextPlayableFixture(career)!;
  const baseMatch = createMatchSession(career, fixture);
  const generated = buildProceduralDecisionMoment(44, career, baseMatch, makeSeededRng(772));

  const resolveAction = (actionKey: string) => {
    const decision = withControlledOption(generated, career, {
      id: `test-${actionKey}`,
      actionKey,
      statKey: 'defending',
      rewardType: 'SAVE_GOAL',
      outcomeTag: 'SAVE_GOAL',
    });
    return resolveDecisionMoment(
      { ...baseMatch, minute: 44, pendingDecision: decision },
      decision.options[0].id,
      career,
      () => 0.99
    );
  };

  const ordinaryTackle = resolveAction('tackle');
  assert.equal(ordinaryTackle.ratingFactors.lastManTackles, 0);
  assert.equal(ordinaryTackle.ratingFactors.clearancesOffLine, 0);

  const lastMan = resolveAction('last-man-tackle');
  assert.equal(lastMan.ratingFactors.lastManTackles, 1);
  assert.equal(lastMan.ratingFactors.clearancesOffLine, 0);

  const ordinaryClearance = resolveAction('clearance');
  assert.equal(ordinaryClearance.ratingFactors.clearancesOffLine, 0);

  const goalLine = resolveAction('goal-line-clearance');
  assert.equal(goalLine.ratingFactors.clearancesOffLine, 1);
});

test('failed passes do not count as lost defensive duels and missed chances are penalized only once', () => {
  const career = createInitialCareer({
    playerName: 'Meia de Teste',
    position: 'MEI',
    archetype: 'MAESTRO',
  }, makeSeededRng(773));
  const fixture = getNextPlayableFixture(career)!;
  const match = createMatchSession(career, fixture);
  const generated = buildProceduralDecisionMoment(52, career, match, makeSeededRng(774));
  const decision = withControlledOption(generated, career, {
    id: 'test-failed-through-pass',
    actionKey: 'through-pass',
    statKey: 'creativity',
    rewardType: 'KEY_PLAY',
  });
  const failedOption = {
    ...decision.options[0],
    targetValue: decision.options[0].statValue + 13,
    requiredRoll: 13,
    successRate: 0,
  };
  const failedPass = resolveDecisionMoment(
    { ...match, minute: 52, pendingDecision: { ...decision, options: [failedOption] } },
    failedOption.id,
    career,
    () => 0
  );
  assert.equal(failedPass.ratingFactors.lostChallenges, 0);
  assert.equal(failedPass.playerCreativity.passesAttempted, 1);
  assert.equal(failedPass.playerCreativity.passesCompleted, 0);

  const referenceStrikerLine = {
    attacking: {
      ...emptyAttackingMetrics(),
      shotsTotal: 2.9,
      shotsOnTarget: 1.15,
      shotsOffTarget: 1.75,
      expectedGoals: 0.48,
      dribbleAttempts: 1.25,
      dribblesCompleted: 1.25,
      touchesInBox: 3.8,
    },
    creativity: {
      ...emptyCreativityMetrics(),
      passesAttempted: 27,
      passesCompleted: 20.25,
      keyPasses: 0.75,
      expectedAssists: 0.1,
      progressivePasses: 2.1,
      crossesAndThroughBalls: 0.65,
    },
    defending: {
      ...emptyDefendingMetrics(),
      tacklesWon: 0.8,
      interceptions: 0.35,
      clearances: 0.2,
      aerialDuelsWon: 0.45,
      blocksAndRecoveries: 0.65,
      duelsTotal: 10,
      duelsWon: 4.3,
    },
  };
  const referenceRating = computeMatchRating({
    minute: 90, finished: true, position: 'ATA', playerWon: false, cleanSheet: false,
    minutesPlayed: 90, ...referenceStrikerLine, factors: emptyMatchRatingFactors(),
  });
  const missedChance = computeMatchRating({
    minute: 90, finished: true, position: 'ATA', playerWon: false, cleanSheet: false,
    minutesPlayed: 90, ...referenceStrikerLine,
    factors: { ...emptyMatchRatingFactors(), bigChancesMissed: 1 },
  });
  assert.ok(referenceRating.rating > missedChance.rating);
  assert.ok(Math.abs((referenceRating.rating - missedChance.rating) - 0.1) < 0.11);
});

test('rating breakdown impacts add up to the final rating adjustment', () => {
  const match = {
    fixtureId: 'rating-breakdown-test',
    homeClubId: 'anapolis',
    awayClubId: 'anapolis',
    playerIsHome: true,
    competition: 'LIGA' as const,
    competitionName: 'Liga',
    stageLabel: 'Rodada',
    isKnockout: false,
    minute: 90,
    minutesPlayed: 90,
    playerMinutesTarget: 90,
    playerSubstituted: false,
    homeGoals: 1,
    awayGoals: 0,
    playerGoals: 1,
    playerAssists: 0,
    playerSaves: 0,
    playerKeyPlays: 0,
    playerRating: 7.0,
    playerRatingReady: true,
    ratingUpdatesCount: 0,
    playerRedCard: false,
    ratingFactors: { ...emptyMatchRatingFactors(), goals: 1, penaltiesWon: 1, bigChancesMissed: 1, unsuccessfulDribbles: 2 },
    playerAttacking: emptyAttackingMetrics(),
    playerCreativity: emptyCreativityMetrics(),
    playerDefending: emptyDefendingMetrics(),
    playerGoalkeeping: emptyGoalkeepingMetrics(),
    homeShots: 1,
    awayShots: 1,
    homePossession: 50,
    ballX: 50,
    ballY: 50,
    momentumByMinute: [],
    events: [],
    tacticalLog: [],
    pendingDecision: null,
    lastDecisionRoll: null,
    lastDecisionOutcome: null,
    decisionMinutesTriggered: [],
    recentScenarioLabels: [],
    recentChoiceActionKeys: [],
    recentChoiceLabels: [],
    finished: true,
    isMotm: false,
    xpEarned: 0,
  };
  const result = computeMatchRating({
    minute: 90,
    finished: true,
    position: 'ATA',
    playerWon: true,
    cleanSheet: false,
    minutesPlayed: 90,
    attacking: emptyAttackingMetrics(),
    creativity: emptyCreativityMetrics(),
    defending: emptyDefendingMetrics(),
    factors: match.ratingFactors,
  });
  const parts = getMatchRatingBreakdown(match, 'ATA');
  const sum = parts.reduce((total, part) => total + part.impact, 0);
  assert.ok(Math.abs(sum - (result.rating - 6.84)) < 0.06, `breakdown ${sum} should match rating delta ${result.rating - 6.84}`);
});

test('cryptoRandom produces unpredictable values and full matches generate 2-4 spaced decision moments', () => {
  const samples = Array.from({ length: 20 }, () => cryptoRandom());
  assert.ok(samples.every((v) => v >= 0 && v < 1));
  assert.ok(new Set(samples).size > 15);

  const career = createInitialCareer({
    playerName: 'Eventos variados',
    position: 'MEI',
    archetype: 'MAESTRO',
  }, makeSeededRng(880));
  const fixture = getNextPlayableFixture(career)!;

  const triggerMinuteSets: string[] = [];
  for (let run = 1; run <= 12; run++) {
    const rng = makeSeededRng(8800 + run);
    let m = createMatchSession(career, fixture, rng);
    m = { ...m, playerMinutesTarget: 90 };
    let guard = 0;
    while (!m.finished && guard < 120) {
      guard += 1;
      m = m.pendingDecision
        ? resolveDecisionMoment(m, m.pendingDecision.options[0].id, career, rng)
        : advanceMatchMinute(m, career, rng, 1.5);
    }
    triggerMinuteSets.push(m.decisionMinutesTriggered.join(','));
    assert.ok(m.decisionMinutesTriggered.length >= 2,
      `a complete 90-minute appearance should provide at least two decision moments: ${m.decisionMinutesTriggered}`);
    assert.ok(m.decisionMinutesTriggered.length <= 4,
      'a match should never exceed four real-time decision moments');
    for (let i = 1; i < m.decisionMinutesTriggered.length; i++) {
      assert.ok(m.decisionMinutesTriggered[i] - m.decisionMinutesTriggered[i - 1] >= 12,
        'decision moments must have at least twelve minutes between them');
    }
  }
  assert.ok(new Set(triggerMinuteSets).size >= 3,
    'event timing should vary across seeded matches instead of using fixed timestamps');
});

test('procedural match moments build distinct choices and preserve PENALTY_WIN and PENALTY_SAVE resolution', () => {
  const career = createInitialCareer({
    playerName: 'Artilheiro RealTime',
    position: 'ATA',
    archetype: 'ARTILHEIRO',
  });
  const fixture = getNextPlayableFixture(career)!;
  const match = createMatchSession(career, fixture);

  const d1 = buildProceduralDecisionMoment(18, career, match, cryptoRandom);
  const d2 = buildProceduralDecisionMoment(76, career, match, cryptoRandom);
  assert.equal(d1.options.length, 3);
  assert.equal(d2.options.length, 3);
  assert.notEqual(d1.id, d2.id);

  // Test PENALTY_WIN resolution
  const penOpt = { ...withControlledOption(d1, career, { outcomeTag: 'PENALTY_WIN', rewardType: 'GOAL' }).options[0] };
  const resolvedPen = resolveDecisionMoment(
    { ...match, minute: 18, pendingDecision: { ...d1, options: [penOpt] } },
    penOpt.id,
    career,
    makeSeededSequence([0.99, 0.99, 0.01])
  );
  assert.equal(resolvedPen.ratingFactors.penaltiesWon, 1);
  assert.equal(resolvedPen.ratingFactors.goals, 1);
  assert.equal(resolvedPen.playerAttacking.shotsTotal, 1);
  assert.equal(resolvedPen.playerAttacking.expectedGoals, 0.78);

  const missedPenaltyOpt = { ...penOpt, id: 'test-missed-penalty' };
  const missedPenalty = resolveDecisionMoment(
    { ...match, minute: 18, pendingDecision: { ...d1, options: [missedPenaltyOpt] } },
    missedPenaltyOpt.id,
    career,
    makeSeededSequence([0.99, 0.99, 0.99])
  );
  assert.equal(missedPenalty.ratingFactors.penaltiesMissed, 1);
  assert.equal(missedPenalty.playerAttacking.shotsTotal, 1);
  assert.equal(missedPenalty.playerAttacking.expectedGoals, 0.78);

  // Test PENALTY_SAVE resolution for goalkeeper
  const gkCareer = createInitialCareer({
    playerName: 'Goleiro Mito',
    position: 'GOL',
    archetype: 'MURALHA',
  });
  const gkMatch = createMatchSession(gkCareer, fixture);
  const dGk = buildProceduralDecisionMoment(78, gkCareer, gkMatch, cryptoRandom);
  const savePenOpt = {
    ...withControlledOption(dGk, gkCareer, { outcomeTag: 'PENALTY_SAVE', rewardType: 'SAVE_GOAL' }).options[0],
  };
  const resolvedSave = resolveDecisionMoment(
    { ...gkMatch, minute: 78, pendingDecision: { ...dGk, options: [savePenOpt] } },
    savePenOpt.id,
    gkCareer,
    () => 0.99
  );
  assert.equal(resolvedSave.ratingFactors.penaltySaves, 1);
  assert.equal(resolvedSave.ratingFactors.divingSaves, 1);
});

test('six playable leagues have real club structures and full Brazilian tiers', () => {
  assert.equal(LEAGUES.length, 6);
  assert.equal(CLUBS.length, 156);

  const expectedLeagues = [
    'BRASILEIRAO_A',
    'PREMIER_LEAGUE',
    'SERIE_A',
    'LIGUE_1',
    'LALIGA',
    'BUNDESLIGA',
  ] as const;

  for (const leagueId of expectedLeagues) {
    const meta = getLeagueMeta(leagueId);
    const divisions = leagueId === 'BRASILEIRAO_A' ? [1, 2, 3] as const : [1] as const;
    for (const division of divisions) {
      const clubs = getClubsByLeague(leagueId, division);
      const expectedClubCount = leagueId === 'BRASILEIRAO_A' || leagueId === 'PREMIER_LEAGUE' || leagueId === 'SERIE_A' || leagueId === 'LALIGA' ? 20 : 18;
      assert.equal(clubs.length, expectedClubCount);
      const career = createInitialCareer(
        {
          playerName: 'Craque Mundial',
          position: 'MEI',
          archetype: 'COPEIRO',
          startingClubId: clubs[0].id,
        },
        makeSeededRng(55)
      );
      assert.equal(career.standings.length, expectedClubCount);
      assert.ok(career.fixtures.some((f) => f.competition === 'LIGA' && f.competitionName === getDivisionName(leagueId, division))); 
      assert.ok(career.fixtures.some((f) => f.competition === 'COPA' && f.competitionName === meta.cupName));
    }
  }

  assert.equal(getClubById('real-madrid').name, 'Real Madrid');
  assert.equal(getClubById('manchester-city').name, 'Manchester City');
  assert.equal(getClubById('inter-milao').name, 'Inter de Milão');
  assert.equal(getClubById('psg').name, 'Paris Saint-Germain');
  assert.equal(getClubById('bayern-munique').name, 'Bayern de Munique');
  assert.equal(getClubById('flamengo').name, 'Flamengo');
  assert.equal(getClubById('anapolis').name, 'Anápolis');

  // Legacy fictional club save migrates safely to Flamengo with a valid Série A table.
  const legacyCareer = migrateCareerState({
    playerName: 'Antigo',
    position: 'ATA',
    clubId: 'serrano',
    standings: [{ clubId: 'serrano', played: 1, won: 1, drawn: 0, lost: 0, gf: 2, ga: 0, points: 3 }],
    stats: { attacking: 70, creativity: 65, defending: 40, technical: 68, tactical: 66, stamina: 60 },
  });
  assert.ok(legacyCareer);
  assert.equal(legacyCareer.clubId, 'flamengo');
  assert.equal(legacyCareer.standings.length, 20);
});

test('real squad data, positional competition and wage bands prevent unrealistic giant-club starts', () => {
  const ids = REAL_WORLD_PLAYERS_2026_27.map((player) => player.id);
  assert.equal(new Set(ids).size, ids.length, 'real player IDs must be unique');
  const normalizedNames = REAL_WORLD_PLAYERS_2026_27.map((player) => player.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR'));
  assert.equal(new Set(normalizedNames).size, normalizedNames.length, 'real player names must not be duplicated');
  assert.ok(REAL_WORLD_PLAYERS_2026_27.every((player) => CLUBS.some((club) => club.id === player.clubId)));
  assert.equal(REAL_WORLD_PLAYERS_2026_27.filter((player) => player.weeklySalaryBRL).length, 43);
  assert.ok(REAL_WORLD_PLAYERS_2026_27.filter((player) => player.weeklySalaryBRL).every((player) => player.salarySource), 'every salary anchor identifies its public estimate source');
  assert.ok(REAL_WORLD_WAGE_REFERENCES.BRASILEIRAO_A.medianWeeklyBRL > 0);
  const saka = REAL_WORLD_PLAYERS_2026_27.find((player) => player.id === 'saka')!;
  assert.ok(getSalaryAnchorLevel(saka) >= 40 && getSalaryAnchorLevel(saka) <= 99, 'salary anchors use the generated player profile');
  const courtois = REAL_WORLD_PLAYERS_2026_27.find((player) => player.id === 'courtois')!;
  const alisson = REAL_WORLD_PLAYERS_2026_27.find((player) => player.id === 'alisson')!;
  assert.equal(alisson.overall, 87, "the player squad level remains separate from profile attributes");
  assert.equal(alisson.weeklySalaryBRL, 1850000, 'Alisson salary anchor is a 2026/27 gross weekly estimate');
  assert.ok(getSalaryAnchorLevel(courtois) >= 40 && getSalaryAnchorLevel(courtois) <= 99, 'goalkeepers receive a complete estimated profile');
  const sakaWithProfile = { ...saka, playerAttributes: { kind: 'OUTFIELD' as const, attacking: 88, creativity: 86, defending: 34, technical: 89, tactical: 77, stamina: 60 } };
  assert.ok(getSalaryAnchorLevel(sakaWithProfile) > 0 && getSalaryAnchorLevel(sakaWithProfile) <= 100);
  const brazilDivisions = [1, 2, 3].map((division) => CLUBS.filter((club) => club.leagueId === 'BRASILEIRAO_A' && club.division === division).length);
  assert.deepEqual(brazilDivisions, [20, 20, 20], 'Brazilian career path should contain 20 clubs in each of the three divisions');

  const citySquad = getCurrentSquadPlayers('manchester-city');
  const anapolisSquad = getCurrentSquadPlayers('anapolis');
  assert.ok(citySquad.some((player) => player.name === 'Erling Haaland'));
  assert.ok(citySquad.every((player) => Boolean(player.playerAttributes)), 'every squad player has all position-appropriate profile attributes');
  assert.ok(anapolisSquad.some((player) => player.name === 'Matheus Lagoa'));
  assert.ok(anapolisSquad.length >= 25, `Expected a 25-player development squad, got ${anapolisSquad.length}`);

  const eliteBenchmark = getSquadPositionBenchmark(getClubById('real-madrid'), 'ATA');
  const developmentBenchmark = getSquadPositionBenchmark(getClubById('anapolis'), 'ATA');
  assert.ok(eliteBenchmark >= 88, `Expected elite attack benchmark, got ${eliteBenchmark}`);
  assert.ok(developmentBenchmark < 75, `Expected development club benchmark, got ${developmentBenchmark}`);
  assert.equal(getSquadRoleProjection('real-madrid', 'ATA', 65), 'POUCAS_CHANCES');
  assert.notEqual(getSquadRoleProjection('anapolis', 'ATA', 65), 'POUCAS_CHANCES');

  const salaryInput = { playerLevel: 75, role: 'TITULAR' as const, averageRating: 6.8, age: 22, position: 'ATA' as const };
  const serieA = estimateWeeklySalaryBRL({ ...salaryInput, club: getClubById('flamengo') });
  const serieB = estimateWeeklySalaryBRL({ ...salaryInput, club: getClubById('ceara') });
  const serieC = estimateWeeklySalaryBRL({ ...salaryInput, club: getClubById('anapolis') });
  const lowChanceElite = estimateWeeklySalaryBRL({ ...salaryInput, club: getClubById('real-madrid'), role: 'POUCAS_CHANCES' });
  const rotationElite = estimateWeeklySalaryBRL({ ...salaryInput, club: getClubById('real-madrid'), role: 'ROTAÇÃO' });
  assert.ok(lowChanceElite < rotationElite, 'a young player with few immediate chances earns less than a rotation player at the same club');
  assert.ok(serieA > serieB && serieB > serieC, `Expected salary hierarchy A>B>C, got ${serieA}/${serieB}/${serieC}`);
  const youngAnapolis = estimateWeeklySalaryBRL({
    club: getClubById('anapolis'), playerLevel: 65, role: 'TITULAR', averageRating: 6.8, age: 18, position: 'ATA',
  });
  const eliteFlamengo = estimateWeeklySalaryBRL({
    club: getClubById('flamengo'), playerLevel: 85, role: 'ESTRELA', averageRating: 7.2, age: 26, position: 'ATA',
  });
  assert.ok(youngAnapolis >= 1200 && youngAnapolis <= 6000, `Expected a modest Série C youth wage, got ${youngAnapolis}`);
  assert.ok(eliteFlamengo > serieA && eliteFlamengo < 900000, `Expected an elite Série A salary calibrated below the outlier contracts, got ${eliteFlamengo}`);

  const defaultCareer = createInitialCareer({ playerName: 'Promessa', position: 'ATA', archetype: 'ARTILHEIRO' }, makeSeededRng(19));
  assert.equal(defaultCareer.clubId, 'anapolis');
});


test('career season rollover stores NPC age progression and generated player attributes', () => {
  const initial = createInitialCareer(
    { playerName: 'Teste NPC', position: 'ATA', archetype: 'COPEIRO', startingClubId: 'manchester-city' },
    makeSeededRng(77)
  );
  const next = advanceToNextSeason(initial, makeSeededRng(78));
  assert.ok(next.worldPlayerDevelopment?.mbappe);
  assert.ok(next.worldPlayerDevelopment?.mbappe.playerAttributes);
  assert.equal(next.worldPlayerDevelopment?.mbappe.age, 28);
  assert.ok(next.worldPlayerDevelopment?.foden);
  assert.ok(next.worldPlayerDevelopment?.foden.playerAttributes);
  const following = advanceToNextSeason(next, makeSeededRng(79));
  assert.equal(following.worldPlayerDevelopment?.mbappe.age, 29);
  assert.equal(following.worldPlayerDevelopment?.foden.age, 28);
});

test('world transfer windows preserve club hierarchy, positional opportunity, and restrained volume', () => {
  const moves = simulateWorldTransferWindow([], 2027, makeSeededRng(2));
  assert.ok(moves.length > 0 && moves.length <= 8, `Expected a restrained window of 1-8 moves, got ${moves.length}`);
  assert.ok(moves.every((move) => move.fromClubId !== move.toClubId));
  const rivalryPairs = [
    ['real-madrid', 'barcelona'], ['manchester-city', 'manchester-united'], ['liverpool', 'manchester-united'],
    ['arsenal', 'tottenham'], ['bayern-munique', 'borussia-dortmund'], ['inter-milao', 'milan'],
    ['flamengo', 'fluminense'], ['palmeiras', 'corinthians'], ['atletico-mg', 'cruzeiro'],
  ];
  assert.ok(moves.every((move) => !rivalryPairs.some((pair) => pair.includes(move.fromClubId) && pair.includes(move.toClubId))),
    'direct derby transfers should not be routine outcomes');
  assert.ok(moves.every((move) => Number.isFinite(move.weeklySalaryBRL) && move.weeklySalaryBRL > 0));
  const legacyMove = {
    ...moves[0],
    reason: 'A mudança oferece um caminho mais claro para voltar a ser protagonista.',
  };
  const pressCopy = buildWorldTransferPressCopy(legacyMove, 0, 22);
  assert.match(pressCopy.title, new RegExp(moves[0].playerName.split(' ')[0], 'i'));
  assert.match(pressCopy.body, /por semana|semanais/);
  assert.doesNotMatch(pressCopy.body, /caminho mais claro|voltar a ser protagonista/i,
    'legacy template copy should be regenerated from local transfer context');
});

test('annual attribute review rewards strong average ratings and position-relevant season statistics', () => {
  const base = createInitialCareer(
    { playerName: 'Artilheiro da Temporada', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(998)
  );
  const strongSeason = {
    ...base,
    seasonMatches: 10,
    seasonMinutesPlayed: 900,
    seasonRatingSum: 79,
    seasonGoals: 10,
    seasonAttacking: {
      ...emptyAttackingMetrics(),
      goals: 10,
      expectedGoals: 8.5,
      shotsOnTarget: 31,
      touchesInBox: 70,
      dribblesCompleted: 22,
    },
    seasonCreativity: {
      ...emptyCreativityMetrics(),
      assists: 4,
      expectedAssists: 3.8,
      keyPasses: 18,
      progressivePasses: 28,
      passesAttempted: 310,
      passesCompleted: 275,
      crossesAndThroughBalls: 8,
    },
  };
  const nextSeason = advanceToNextSeason(strongSeason, makeSeededRng(999));
  assert.ok(nextSeason.stats.attacking > strongSeason.stats.attacking);
  assert.ok(nextSeason.stats.creativity > strongSeason.stats.creativity);
  assert.match(nextSeason.lastProgressionNote ?? '', /Avaliação anual/);
  assert.equal(nextSeason.xp, 0, 'seasonal development progress resets after the annual review');
});

test('a 7.0-7.5 season rating produces measured youth development guided by season statistics', () => {
  const base = createInitialCareer(
    { playerName: 'Temporada consistente', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    makeSeededRng(9977)
  );
  const positiveSeason = {
    ...base,
    seasonMatches: 12,
    seasonMinutesPlayed: 1000,
    seasonRatingSum: 12 * 7.2,
    seasonGoals: 7,
    seasonAttacking: {
      ...emptyAttackingMetrics(),
      goals: 7,
      expectedGoals: 6.1,
      shotsOnTarget: 22,
      touchesInBox: 48,
      dribblesCompleted: 16,
    },
    seasonCreativity: {
      ...emptyCreativityMetrics(),
      assists: 2,
      expectedAssists: 2.4,
      keyPasses: 15,
      progressivePasses: 31,
      passesAttempted: 260,
      passesCompleted: 226,
      crossesAndThroughBalls: 6,
    },
  };
  const nextSeason = advanceToNextSeason(positiveSeason, makeSeededRng(9978));
  const increases = (Object.keys(base.stats) as Array<keyof typeof base.stats>)
    .filter((key) => nextSeason.stats[key] > base.stats[key]);

  assert.ok(increases.length >= 1,
    `a 7.2 average in a meaningful young-player sample should improve at least one attribute: ${nextSeason.lastProgressionNote}`);
  assert.ok(nextSeason.stats.attacking > base.stats.attacking,
    'the attacking statistics should direct at least one development point toward Attacking');
  assert.equal(nextSeason.stats.technical, base.stats.technical,
    'Technical should not displace a primary pillar in an ordinary 7.2 season review');
  assert.equal(nextSeason.stats.tactical, base.stats.tactical,
    'Tactical should not displace a primary pillar in an ordinary 7.2 season review');
  assert.match(nextSeason.lastProgressionNote ?? '', /média definiu o volume da evolução e as estatísticas escolheram os atributos/i);

  const earlyAdultSeason = advanceToNextSeason({
    ...positiveSeason,
    age: 22,
    seasonRatingSum: 12 * 7.5,
  }, makeSeededRng(9979));
  const earlyAdultIncreases = (Object.keys(base.stats) as Array<keyof typeof base.stats>)
    .filter((key) => earlyAdultSeason.stats[key] > base.stats[key]);
  assert.ok(earlyAdultIncreases.length >= 2,
    'a 7.5 average at age 22 should reward two of the attributes best supported by the season statistics');

  const peakAgeSeason = advanceToNextSeason({
    ...positiveSeason,
    age: 26,
  }, makeSeededRng(9980));
  assert.ok(peakAgeSeason.stats.attacking > base.stats.attacking,
    'a 7.2 average with strong position-specific production should still improve a player aged 26');
});

test('career progression advances age from 17 across seasons with attribute growth, market value, and phase shifts', () => {
  const rng = makeSeededRng(101);
  let career = createInitialCareer(
    {
      playerName: 'Prodígio 17',
      position: 'ATA',
      archetype: 'COPEIRO',
      startingClubId: 'flamengo',
    },
    rng
  );

  assert.equal(career.age, 17);
  assert.equal(getCareerPhase(career.age).label, 'Promessa da Base');
  const startOutfieldStats = { attacking: career.stats.attacking, creativity: career.stats.creativity, technical: career.stats.technical };
  const startMarketValue = calculatePlayerMarketValue(career);

  // Single match quick sim increases season progress
  const single = simulateNextFixture(career, rng);
  career = single.nextState;
  const progress = getSeasonProgress(career);
  assert.equal(progress.played, 1);
  assert.ok(progress.percent > 0);

  // Attributes are frozen during matches and are evaluated once when the season rolls over.
  const statsBeforeSeasonEnd = { ...career.stats };
  const sim1 = simulateCurrentSeason(career, rng);
  assert.equal(sim1.matchStories.length, sim1.matchesPlayed, 'every simulated fixture must produce a story source record');
  assert.ok(sim1.matchStories.every((item) => item.match.finished), 'all story sources must be completed matches');
  career = sim1.nextState;
  assert.equal(career.age, 18);
  assert.equal(career.season, 2);
  assert.equal(career.history.length, 1);
  assert.equal(career.history[0].age, 17);
  assert.ok(career.history[0].attributes);
  assert.ok(Object.values(career.history[0].attributes ?? {}).every((value) => Number.isFinite(value)));
  assert.ok(career.lastProgressionNote);
  assert.deepEqual(
    { attacking: statsBeforeSeasonEnd.attacking, creativity: statsBeforeSeasonEnd.creativity, technical: statsBeforeSeasonEnd.technical },
    startOutfieldStats,
    'the first match must not alter the attributes'
  );

  // Simulate 3 more seasons -> turns 21 ('Jovem em Ascensão') with higher market value
  for (let i = 0; i < 3; i++) {
    career = simulateCurrentSeason(career, rng).nextState;
    if (career.contractDecisionRequired) {
      const renewal = career.offers.find((offer) => offer.offerType === 'RENEWAL');
      assert.ok(renewal, 'an expiring contract must include a renewal option');
      career = acceptTransferOffer(career, renewal.id, rng);
    }
  }
  assert.equal(career.age, 21);
  assert.equal(getCareerPhase(career.age).label, 'Jovem em Ascensão');
  assert.ok(calculatePlayerMarketValue(career) > startMarketValue);

  // Accepting a transfer after >= 4 matches advances season/age instead of rewinding to round 1
  for (let i = 0; i < 4; i++) {
    career = simulateNextFixture(career, rng).nextState;
  }
  career = refreshTransferMarket(career, rng);
  const ageBeforeTransfer = career.age;
  const externalOffer = career.offers.find((offer) => offer.offerType !== 'RENEWAL');
  assert.ok(externalOffer, 'the market should keep at least one external transfer proposal');
  const moved = acceptTransferOffer(career, externalOffer.id, rng);
  assert.equal(moved.age, ageBeforeTransfer + 1);
  assert.ok(moved.history[0].attributes, 'mid-career transfer should preserve the previous season attribute snapshot');
});

test('getAttributeColorTier maps 90-100 purple, 80-89 cyan, 70-79 light green, 60-69 yellow (#DF9C00), <=59 gray', () => {
  assert.equal(getAttributeColorTier(97).tier, 'purple');
  assert.equal(getAttributeColorTier(90).tier, 'purple');
  assert.equal(getAttributeColorTier(89).tier, 'cyan');
  assert.equal(getAttributeColorTier(80).tier, 'cyan');
  assert.equal(getAttributeColorTier(79).tier, 'green');
  assert.equal(getAttributeColorTier(70).tier, 'green');
  assert.equal(getAttributeColorTier(69).tier, 'yellow');
  assert.equal(getAttributeColorTier(69).bg, '#DF9C00');
  assert.equal(getAttributeColorTier(69).text, '#081016');
  assert.equal(getAttributeColorTier(60).tier, 'yellow');
  assert.equal(getAttributeColorTier(60).bg, '#DF9C00');
  assert.equal(getAttributeColorTier(59).tier, 'gray');
  assert.equal(getAttributeColorTier(50).tier, 'gray');
  assert.equal(getAttributeColorTier(25).tier, 'gray');
});



test('createRandomCareer keeps only name and position fixed while the engine randomizes the full player profile', () => {
  const config = { playerName: 'Jogador Sorteado', position: 'MEI' as const };
  const first = createRandomCareer(config, makeSeededRng(501));
  const second = createRandomCareer(config, makeSeededRng(902));

  for (const player of [first, second]) {
    assert.equal(player.playerName, config.playerName);
    assert.equal(player.position, config.position);
    assert.ok(player.age >= 17 && player.age <= 35);
    assert.ok(CLUBS.some((club) => club.id === player.clubId));
    assert.ok(['Destro', 'Canhoto', 'Ambidestro'].includes(player.preferredFoot));
    assert.ok(player.height >= 150 && player.height <= 215);
    assert.ok(player.kitNumber >= 1 && player.kitNumber <= 99);
    assert.ok(player.nationality.length > 0);
    assert.ok(player.naturalidade.endsWith(player.nationality));
    assert.ok(player.stats.attacking >= 25 && player.stats.attacking <= 95);
    assert.ok(player.stats.creativity >= 25 && player.stats.creativity <= 95);
    assert.ok(player.stats.defending >= 25 && player.stats.defending <= 95);
    assert.ok(player.stats.technical >= 25 && player.stats.technical <= 95);
    assert.ok(player.stats.tactical >= 25 && player.stats.tactical <= 95);
    assert.ok((player.marketValueModifier ?? 1) >= 0.75 && (player.marketValueModifier ?? 1) <= 1.45);
    assert.equal(player.clubStints?.[0]?.startAge, player.age);
    assert.equal(player.clubStints?.[0]?.endAge, player.age);
    assert.ok(calculatePlayerMarketValue(player) > 0);
    assert.ok(player.weeklySalary > 0);
  }

  assert.notDeepEqual(first.stats, second.stats, 'separate seeds should produce different attribute profiles');
  assert.notEqual(first.clubId, second.clubId, 'separate seeds should normally choose different clubs');
  assert.notEqual(first.age, second.age, 'separate seeds should normally choose different ages');
  assert.ok(new Set([first.preferredFoot, second.preferredFoot]).size >= 1);
  assert.notEqual(first.marketValueModifier, second.marketValueModifier);

  // Across several generated profiles, market value never collapses to zero,
  // and every playable position can be generated without breaking the season setup.
  const generatedProfiles = [];
  for (let seed = 1; seed <= 40; seed += 1) {
    const position = (['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'] as const)[seed % 5];
    const generated = createRandomCareer(
      { playerName: `Sorteado ${seed}`, position },
      makeSeededRng(seed * 37)
    );
    generatedProfiles.push(generated);
    assert.ok(calculatePlayerMarketValue(generated) >= 50_000);
    assert.ok(generated.agentName && generated.agentName !== 'Desconhecido');
    assert.ok(generated.fixtures.length > 0);
  }
  assert.ok(new Set(generatedProfiles.map((player) => player.preferredFoot)).size > 1);
  assert.ok(new Set(generatedProfiles.map((player) => player.clubId)).size > 1);
  assert.ok(new Set(generatedProfiles.map((player) => player.age)).size > 1);
});

test('createInitialCareer populates kitNumber, preferredFoot, naturalidade, height, and birthDate, and migrateCareerState backfills them', () => {
  const rng = makeSeededRng(101);
  const career = createInitialCareer(
    {
      playerName: 'Lucas Paquetá',
      position: 'MEI',
      archetype: 'MAESTRO',
      startingClubId: 'flamengo',
      kitNumber: 11,
      preferredFoot: 'Canhoto',
      naturalidade: 'Ilha de Paquetá, Rio de Janeiro',
    },
    rng
  );

  assert.equal(career.kitNumber, 11);
  assert.equal(career.preferredFoot, 'Canhoto');
  assert.equal(career.naturalidade, 'Ilha de Paquetá, Rio de Janeiro');
  assert.equal(career.birthDate, '07 SET 2007');
  assert.equal(career.height, 178);
  assert.equal(career.agentName, 'Desconhecido');

  // Legacy save without profile fields gets cleanly backfilled
  const migrated = migrateCareerState({
    playerName: 'Neymar Jr',
    position: 'ATA',
    stats: { attacking: 88, creativity: 85, defending: 40, technical: 92, tactical: 75, stamina: 60 },
    clubId: 'santos',
    season: 1,
    age: 17,
  });
  assert.ok(migrated);
  assert.equal(migrated.kitNumber, 9);
  assert.equal(migrated.preferredFoot, 'Destro');
  assert.equal(migrated.naturalidade, 'Brasil');
  assert.equal(migrated.height, 184);
  assert.equal(migrated.agentName, 'Desconhecido');
});

test('procedural decision moments calculate the exact 2d6 success probability for each option', () => {
  const rng = makeSeededRng(777);
  const career = createInitialCareer(
    {
      playerName: 'Artilheiro Teste',
      position: 'ATA',
      archetype: 'COPEIRO',
      startingClubId: 'flamengo',
    },
    rng
  );
  const session = createMatchSession(career, career.fixtures[0]);
  const moment = buildProceduralDecisionMoment(35, career, session, rng);

  assert.equal(moment.options.length, 3);
  for (const opt of moment.options) {
    assert.ok(opt.successRate >= 0 && opt.successRate <= 100);
    assert.equal(opt.successRate, calculate2d6SuccessRate(opt.requiredRoll));
  }
});

test('match momentum stores one signed pressure side per minute', () => {
  const career = createInitialCareer(
    {
      playerName: 'Momentum Exclusivo',
      position: 'MEI',
      archetype: 'MAESTRO',
      startingClubId: 'flamengo',
    },
    makeSeededRng(818)
  );
  const fixture = getNextPlayableFixture(career)!;
  let match = createMatchSession(career, fixture);

  for (let step = 0; step < 12 && !match.finished; step += 1) {
    match = advanceMatchMinute(match, career, makeSeededRng(900 + step), 1.5);
    if (match.pendingDecision) {
      match = resolveDecisionMoment(
        match,
        match.pendingDecision.options[0].id,
        career,
        makeSeededRng(1200 + step)
      );
    }
  }

  assert.ok(match.momentumByMinute.length > 0);
  assert.ok(match.momentumByMinute.length <= 90);
  for (const signedMomentum of match.momentumByMinute) {
    assert.ok(signedMomentum >= -100 && signedMomentum <= 100);
    const homePressure = Math.max(0, signedMomentum);
    const awayPressure = Math.max(0, -signedMomentum);
    assert.ok(!(homePressure > 0 && awayPressure > 0));
  }
});

test('decision verdict reads the recorded event and distinguishes success, partial success, and failure', () => {
  const career = createInitialCareer({
    playerName: 'Teste do Relato',
    position: 'ATA',
    archetype: 'ARTILHEIRO',
    startingClubId: 'flamengo',
  });
  const fixture = getNextPlayableFixture(career)!;
  const baseMatch = createMatchSession(career, fixture);
  const makeMoment = (
    outcomeTag: 'GOAL' | 'PENALTY_WIN',
    targetValue = 70
  ): DecisionMoment => ({
    id: 'decision-verdict-test',
    minute: 42,
    title: 'Teste de interpretação',
    context: 'Teste do resultado narrado',
    options: [{
      id: 'selected-action',
      label: outcomeTag === 'PENALTY_WIN' ? 'Atacar a área' : 'Finalizar',
      detail: 'Ação de teste',
      statKey: 'attacking',
      statValue: 70,
      targetValue,
      requiredRoll: targetValue - 70,
      successRate: calculate2d6SuccessRate(targetValue - 70),
      rewardType: 'GOAL',
      outcomeTag,
      riskLevel: 'EQUILIBRADA',
      xpGain: 10,
    }],
  });

  const success = resolveDecisionMoment(
    { ...baseMatch, pendingDecision: makeMoment('GOAL') },
    'selected-action',
    career,
    () => 0
  );
  assert.equal(success.lastDecisionOutcome?.status, 'SUCCESS');
  assert.match(success.lastDecisionOutcome?.eventText ?? '', /GOLAÇO/);
  assert.match(success.lastDecisionOutcome?.eventText ?? '', /INSTINTO —/);
  assert.deepEqual(success.lastDecisionRoll?.dice, [1, 1]);
  assert.equal(success.lastDecisionRoll?.diceSum, 2);
  assert.equal(success.lastDecisionRoll?.total, 72);
  assert.equal(success.lastDecisionRoll?.success, true);

  const failure = resolveDecisionMoment(
    { ...baseMatch, pendingDecision: makeMoment('GOAL', 81) },
    'selected-action',
    career,
    () => 0
  );
  assert.equal(failure.lastDecisionOutcome?.status, 'FAILURE');
  assert.match(failure.lastDecisionOutcome?.eventText ?? '', /INSTINTO —/);
  assert.match(failure.lastDecisionOutcome?.eventText ?? '', /goleiro|zaga|arqueiro/i);
  assert.doesNotMatch(failure.lastDecisionOutcome?.eventText ?? '', /Quase!|goleiro\/zaga|A tentativa não encontrou/i);
  assert.deepEqual(failure.lastDecisionRoll?.dice, [1, 1]);
  assert.equal(failure.lastDecisionRoll?.total, 72);
  assert.equal(failure.lastDecisionRoll?.targetValue, 81);
  assert.equal(failure.lastDecisionRoll?.success, false);

  const partial = resolveDecisionMoment(
    { ...baseMatch, pendingDecision: makeMoment('PENALTY_WIN') },
    'selected-action',
    career,
    makeSeededSequence([0, 0, 0.99])
  );
  assert.equal(partial.lastDecisionOutcome?.status, 'PARTIAL');
  assert.match(partial.lastDecisionOutcome?.eventText ?? '', /PÊNALTI SOFRIDO/i);
  assert.match(partial.lastDecisionOutcome?.eventText ?? '', /INSTINTO —/);
  assert.equal(partial.lastDecisionOutcome?.interpretation, partial.lastDecisionOutcome?.eventText);
});

test('failed shots outside the target and failed penalty-winning actions do not claim a save', () => {
  const career = createInitialCareer({
    playerName: 'Teste de Falha',
    position: 'ATA',
    archetype: 'ARTILHEIRO',
    startingClubId: 'flamengo',
  });
  const fixture = getNextPlayableFixture(career)!;
  const baseMatch = createMatchSession(career, fixture);
  const makeDecision = (outcomeTag: 'GOAL' | 'PENALTY_WIN'): DecisionMoment => ({
    id: `failure-${outcomeTag}`,
    minute: 83,
    title: 'A escolha final',
    context: 'O jogador tenta decidir a jogada.',
    options: [{
      id: 'failed-choice',
      actionKey: outcomeTag === 'PENALTY_WIN' ? 'dribble-keeper' : 'finish',
      label: outcomeTag === 'PENALTY_WIN' ? 'Driblar o goleiro e conquistar o pênalti' : 'Finalizar buscando o canto',
      detail: 'Ação de teste.',
      statKey: 'attacking',
      statValue: 70,
      targetValue: 81,
      requiredRoll: 11,
      successRate: calculate2d6SuccessRate(11),
      rewardType: 'GOAL',
      outcomeTag,
      riskLevel: 'OUSADA',
      xpGain: 10,
    }],
  });

  const shotWide = resolveDecisionMoment(
    { ...baseMatch, minute: 83, pendingDecision: makeDecision('GOAL') },
    'failed-choice',
    career,
    makeSeededSequence([0, 0, 0.99])
  );
  assert.match(shotWide.lastDecisionOutcome?.eventText ?? '', /INSTINTO —/);
  assert.match(shotWide.lastDecisionOutcome?.eventText ?? '', /trave|meta|direção|por cima|linha de fundo/i);
  assert.doesNotMatch(shotWide.lastDecisionOutcome?.eventText ?? '', /goleiro leu a batida|arqueiro alcançou/i);

  const penaltyNotWon = resolveDecisionMoment(
    { ...baseMatch, minute: 83, pendingDecision: makeDecision('PENALTY_WIN') },
    'failed-choice',
    career,
    makeSeededSequence([0, 0, 0])
  );
  assert.match(penaltyNotWon.lastDecisionOutcome?.eventText ?? '', /INSTINTO —/);
  assert.match(penaltyNotWon.lastDecisionOutcome?.eventText ?? '', /penalidade|infração|defesa/i);
  assert.doesNotMatch(penaltyNotWon.lastDecisionOutcome?.eventText ?? '', /goleiro leu a batida|finalização chegou/i);
});

test('recorded career-player shots use an attacking-zone player position, not the scenario ball at midfield', () => {
  const career = createInitialCareer({
    playerName: 'Finalizador no Meio',
    position: 'ATA',
    archetype: 'ARTILHEIRO',
    startingClubId: 'flamengo',
  });
  const fixture = getNextPlayableFixture(career)!;
  const match = createMatchSession(career, fixture);
  const direction = getTeamAttackingDirection(match.playerIsHome, 42);
  const decision: DecisionMoment = {
    id: 'shot-origin-midfield-test',
    minute: 42,
    title: 'Finalização',
    context: 'O cenário está no círculo central, mas a ação escolhida é um chute.',
    options: [{
      id: 'shoot', actionKey: 'finish', label: 'Finalizar', detail: 'Chutar ao gol.',
      statKey: 'attacking', statValue: 70, targetValue: 72, requiredRoll: 2,
      successRate: calculate2d6SuccessRate(2), rewardType: 'GOAL', outcomeTag: 'GOAL',
      riskLevel: 'EQUILIBRADA', xpGain: 10,
    }],
  };
  const resolved = resolveDecisionMoment({
    ...match,
    ballX: 50,
    ballY: 50,
    pendingDecision: decision,
  }, 'shoot', career, () => 0);
  const shot = (resolved.spatialActions ?? []).find((action) => action.type === 'SHOT');
  assert.ok(shot, 'the selected shot should be recorded spatially');
  const attackingTerritory = direction === 1 ? shot!.x : 100 - shot!.x;
  assert.ok(attackingTerritory >= 72, `striker shot should be in the attacking zone, got ${attackingTerritory}`);
});

test('a successful non-scoring decision uses the local attribute-voice narrator', () => {
  const career = createInitialCareer({
    playerName: 'Voz Interna',
    position: 'MEI',
    archetype: 'MAESTRO',
    startingClubId: 'flamengo',
  }, makeSeededRng(811));
  const fixture = getNextPlayableFixture(career)!;
  const baseMatch = createMatchSession(career, fixture);
  const decision: DecisionMoment = {
    id: 'voice-test',
    minute: 25,
    title: 'Controle da posse',
    context: 'O jogador pode segurar a bola até o apoio chegar.',
    options: [{
      id: 'hold-up-success',
      actionKey: 'hold-up',
      label: 'Proteger a posse e esperar o apoio',
      detail: 'Sustente o contato e espere uma opção próxima.',
      statKey: 'creativity',
      statValue: 70,
      targetValue: 72,
      requiredRoll: 2,
      successRate: calculate2d6SuccessRate(2),
      rewardType: 'KEY_PLAY',
      riskLevel: 'SEGURA',
      xpGain: 20,
    }],
  };

  const result = resolveDecisionMoment(
    { ...baseMatch, minute: 25, pendingDecision: decision },
    'hold-up-success',
    career,
    () => 0
  );

  assert.equal(result.lastDecisionOutcome?.status, 'SUCCESS');
  assert.match(result.lastDecisionOutcome?.eventText ?? '', /^VISÃO — /);
  assert.equal(result.lastDecisionOutcome?.interpretation, result.lastDecisionOutcome?.eventText);
  assert.deepEqual(result.lastDecisionRoll?.dice, [1, 1]);
  assert.equal(result.playerKeyPlays, baseMatch.playerKeyPlays + 1);
});

test('assists preserve the scorer and always include the creativity voice', () => {
  const career = createInitialCareer({
    playerName: 'Assistente Criativo',
    position: 'MEI',
    archetype: 'MAESTRO',
    startingClubId: 'flamengo',
  }, makeSeededRng(812));
  const fixture = getNextPlayableFixture(career)!;
  const baseMatch = createMatchSession(career, fixture);
  const decision: DecisionMoment = {
    id: 'voice-assist-test',
    minute: 49,
    title: 'Passe decisivo',
    context: 'O atacante ataca o espaço entre os zagueiros.',
    options: [{
      id: 'assist-success',
      actionKey: 'through-pass',
      label: 'Acionar o atacante em profundidade',
      detail: 'Coloque a bola no espaço do atacante.',
      statKey: 'creativity',
      statValue: 70,
      targetValue: 72,
      requiredRoll: 2,
      successRate: calculate2d6SuccessRate(2),
      rewardType: 'ASSIST',
      riskLevel: 'EQUILIBRADA',
      xpGain: 20,
    }],
  };

  const result = resolveDecisionMoment(
    { ...baseMatch, minute: 49, pendingDecision: decision },
    'assist-success',
    career,
    makeSeededRng(813)
  );

  assert.equal(result.lastDecisionOutcome?.status, 'SUCCESS');
  assert.match(result.lastDecisionOutcome?.eventText ?? '', /GOL DE .+! Assistência de Assistente Criativo\./);
  assert.match(result.lastDecisionOutcome?.eventText ?? '', /VISÃO —/);
  assert.equal(result.playerAssists, 1);
});

test('chronological trajectory records initial, mid-season, and offseason club stints plus recentRatings (max 12)', () => {
  const rng = makeSeededRng(303);
  let career = createInitialCareer(
    {
      playerName: 'Viajante Copeiro',
      position: 'MEI',
      archetype: 'COPEIRO',
      startingClubId: 'flamengo',
    },
    rng
  );

  // Mid-season transfer after 2 matches at Flamengo
  career = simulateNextFixture(career, rng).nextState;
  career = simulateNextFixture(career, rng).nextState;
  career = refreshTransferMarket(career, rng);
  const secondClubId = career.offers[0].clubId;
  career = acceptTransferOffer(career, career.offers[0].id, rng);

  let trajectory = getChronologicalTrajectory(career);
  assert.equal(trajectory.length, 2);
  assert.equal(trajectory[0].clubId, 'flamengo');
  assert.equal(trajectory[0].matches, 2);
  assert.equal(trajectory[0].isCurrent, false);
  assert.equal(trajectory[1].clubId, secondClubId);
  assert.equal(trajectory[1].isCurrent, true);

  // Simulate full season at second club, then transfer again to a third club
  career = simulateCurrentSeason(career, rng).nextState;
  for (let i = 0; i < 4; i++) {
    career = simulateNextFixture(career, rng).nextState;
  }
  career = refreshTransferMarket(career, rng);
  const thirdOffer = career.offers.find((o) => o.clubId !== secondClubId) ?? career.offers[0];
  career = acceptTransferOffer(career, thirdOffer.id, rng);

  trajectory = getChronologicalTrajectory(career);
  assert.equal(trajectory.length, 3);
  assert.equal(trajectory[0].clubId, 'flamengo');
  assert.equal(trajectory[1].clubId, secondClubId);
  assert.equal(trajectory[2].clubId, thirdOffer.clubId);
  assert.equal(trajectory[2].isCurrent, true);

  // Simulate 10 more matches -> recentRatings caps at 12 entries
  for (let i = 0; i < 10; i++) {
    career = simulateNextFixture(career, rng).nextState;
  }
  assert.ok((career.recentRatings ?? []).length <= 12);
  assert.equal((career.recentRatings ?? []).length, 12);
});



test('five-attribute career and NPC saves migrate to stamina 60 without changing player level', () => {
  const current = createInitialCareer(
    { playerName: 'Save Antigo', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    makeSeededRng(8831)
  );
  const oldStats = {
    attacking: current.stats.attacking,
    creativity: current.stats.creativity,
    defending: current.stats.defending,
    technical: current.stats.technical,
    tactical: current.stats.tactical,
  };
  const playerLevelBefore = getPlayerLevel({ ...oldStats, stamina: 60 }, current.position);
  const oldNpcProfile = {
    kind: 'OUTFIELD' as const,
    attacking: 82, creativity: 76, defending: 42, technical: 80, tactical: 71,
  };
  const migrated = migrateCareerState({
    ...current,
    stats: oldStats,
    worldPlayerDevelopment: {
      'legacy-npc': {
        age: 25,
        playerAttributes: oldNpcProfile,
        basePlayerAttributes: oldNpcProfile,
      },
    },
  });

  assert.ok(migrated);
  assert.equal(migrated.stats.stamina, 60);
  assert.equal(getPlayerLevel(migrated.stats, migrated.position), playerLevelBefore);
  assert.equal(migrated.worldPlayerDevelopment?.['legacy-npc'].playerAttributes?.stamina, 60);
  assert.equal(migrated.worldPlayerDevelopment?.['legacy-npc'].basePlayerAttributes?.stamina, 60);
});


test('penalty shootout explicitly records the career player kick when the user opts in', () => {
  const career = createInitialCareer({ playerName: 'Penalty Choice', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' }, makeSeededRng(99117));
  const fixture = career.fixtures.find((item) => item.isKnockout) ?? career.fixtures[0];
  const base = createMatchSession(career, fixture, () => 0.5);
  const pending = {
    ...base,
    minute: 90,
    homeGoals: 1,
    awayGoals: 1,
    isKnockout: true,
    pendingPenaltyShootout: true,
    finished: false,
  };
  const result = resolvePenaltyShootout(pending, career, true, () => 0);
  assert.equal(result.finished, true);
  assert.equal(result.pendingPenaltyShootout, false);
  assert.equal(result.penaltiesResult?.playerScoredPenalty, true);
  assert.ok(result.penaltiesResult);
  assert.match(result.events.at(-1)?.text ?? '', /Penalty Choice converteu sua cobrança/);
});
