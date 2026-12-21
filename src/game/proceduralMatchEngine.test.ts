import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceMatchMinute, createInitialCareer, createMatchSession, getNextPlayableFixture, simulateRemainderOfMatch } from './engine';
import { buildLocalCareerArcSummary, buildProceduralCareerChapter, buildProceduralDecisionMoment } from './proceduralMatchEngine';
import { getControlledPlayerDistanceToBallMeters, getNearestOpponentDistanceMeters, getOpponentGoalDistanceMeters, getTacticalFormationPositions, getTacticalPlayerPosition, getTeamAttackingDirection, getTeamAttackingThirdX, getTeamTerritoryX } from './tacticalPositioning';

function makeSeededRng(seed = 42): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function setup(position: 'ATA' | 'MEI' | 'VOL' | 'ZAG' | 'GOL' = 'ATA') {
  const career = createInitialCareer({
    playerName: 'Caio Procedural',
    position,
    archetype: 'COPEIRO',
    startingClubId: 'flamengo',
  }, makeSeededRng(150));
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture);
  const match = createMatchSession(career, fixture, makeSeededRng(151));
  return { career, match };
}


test('home and away teams swap attacking directions at halftime', () => {
  assert.equal(getTeamAttackingDirection(true, 45), 1);
  assert.equal(getTeamAttackingDirection(false, 45), -1);
  assert.equal(getTeamAttackingDirection(true, 45.9), 1, 'first-half stoppage time must not switch ends early');
  assert.equal(getTeamAttackingDirection(false, 45.9), -1, 'first-half stoppage time must not switch ends early');
  assert.equal(getTeamAttackingDirection(true, 46), -1);
  assert.equal(getTeamAttackingDirection(false, 46), 1);

  assert.equal(getTeamAttackingThirdX(true, 30), 88);
  assert.equal(getTeamAttackingThirdX(false, 30), 12);
  assert.equal(getTeamAttackingThirdX(true, 61), 12);
  assert.equal(getTeamAttackingThirdX(false, 61), 88);

  // At 61', the away team's left goal is its own goal, not the opponent goal.
  assert.equal(getTeamTerritoryX(12, false, 61), 12);
  assert.equal(getOpponentGoalDistanceMeters(12, false, 61), 92.4);
  assert.equal(getTeamTerritoryX(88, false, 61), 88);
  assert.equal(getOpponentGoalDistanceMeters(88, false, 61), 12.6);

  const awayOwnGoalkeeper = getTacticalFormationPositions(false, 12, 50, 61)[0];
  const homeOwnGoalkeeper = getTacticalFormationPositions(true, 88, 50, 61)[0];
  assert.ok(awayOwnGoalkeeper.x < 10, 'away goalkeeper must switch to the left side after halftime');
  assert.ok(homeOwnGoalkeeper.x > 90, 'home goalkeeper must switch to the right side after halftime');

  const awayStrikerNearOpponentGoal = getTacticalPlayerPosition('ATA', false, 88, 50, 61);
  assert.ok(awayStrikerNearOpponentGoal.x > 80,
    'an away striker should attack the right goal after halftime');
});



test('the controlled striker is positioned consistently on the tactical map and cannot contest an aerial duel from too far away', () => {
  const awayPosition = getTacticalPlayerPosition('ATA', false, 64, 65);
  const awayDistance = getControlledPlayerDistanceToBallMeters('ATA', false, 64, 65);
  const mirroredHomePosition = getTacticalPlayerPosition('ATA', true, 36, 65);

  assert.ok(awayPosition.x > 40 && awayPosition.x < 55);
  assert.equal(awayPosition.y, mirroredHomePosition.y);
  assert.ok(awayDistance > 13, `expected the striker to be outside the immediate aerial-duel radius, got ${awayDistance.toFixed(1)}m`);

  const { career, match } = setup('ATA');
  const farBallState = {
    ...match,
    playerIsHome: false,
    ballX: 36,
    ballY: 65,
    homePossession: 50,
  };
  const aerialLabels = new Set(['Disputa aérea', 'Bola dividida', 'Segunda bola']);
  for (let seed = 1; seed <= 100; seed += 1) {
    const decision = buildProceduralDecisionMoment(57, career, farBallState, makeSeededRng(seed));
    assert.ok(!aerialLabels.has(decision.scenarioLabel ?? ''),
      `the game must not ask a distant striker to contest an aerial ball (seed ${seed})`);
  }
});

test('a distant striker in a defensive transition receives off-ball movement choices, not possession actions', () => {
  const { career, match } = setup('ATA');
  const state = {
    ...match,
    minute: 25,
    playerIsHome: false,
    ballX: 66,
    ballY: 75,
    homePossession: 58,
    momentumByMinute: Array.from({ length: 8 }, () => -30),
  };
  const distance = getControlledPlayerDistanceToBallMeters('ATA', false, state.ballX, state.ballY);
  assert.ok(distance > 18, `regression setup should place the striker far from the ball, got ${distance.toFixed(1)}m`);

  const transitionLabels = new Set(['Transição rápida', 'Contra-ataque', 'Roubo e saída']);
  let transition: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  for (let seed = 1; seed <= 500 && !transition; seed += 1) {
    const candidate = buildProceduralDecisionMoment(25, career, state, makeSeededRng(seed));
    if (transitionLabels.has(candidate.scenarioLabel ?? '')) transition = candidate;
  }

  assert.ok(transition, 'the seeded sample should include a transition situation');
  assert.equal(transition!.options.length, 3);
  assert.ok(transition!.options.every((option) => [
    'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward',
  ].includes(option.actionKey ?? '')),
  `a striker ${distance.toFixed(1)}m from the ball must receive off-ball options, not ${transition!.options.map((option) => option.actionKey).join(', ')}`);
  assert.match(transition!.context, /sem a bola/i);
  assert.ok(transition!.options.some((option) => option.actionKey === 'attack-space'));
  assert.ok(transition!.options.some((option) => option.actionKey === 'offer-support'));
});

test('a striker within 10m of the ball is never randomly promoted to carrier when a teammate has it', () => {
  const { career, match } = setup('ATA');
  const state = {
    ...match,
    minute: 25,
    playerIsHome: false,
    ballX: 40,
    ballY: 67,
    homePossession: 62,
    momentumByMinute: Array.from({ length: 8 }, () => -18),
  };
  const distance = getControlledPlayerDistanceToBallMeters('ATA', false, state.ballX, state.ballY);
  assert.ok(distance > 1.8 && distance < 10, `regression setup must be near, but not on, the ball; got ${distance.toFixed(1)}m`);

  const transitionLabels = new Set(['Transição rápida', 'Contra-ataque', 'Roubo e saída']);
  let checkedTransitions = 0;
  for (let seed = 1; seed <= 120; seed += 1) {
    const candidate = buildProceduralDecisionMoment(25, career, state, makeSeededRng(seed));
    if (!transitionLabels.has(candidate.scenarioLabel ?? '')) continue;
    checkedTransitions += 1;
    assert.equal(candidate.ballControlState, 'TEAMMATE',
      'being 1.8–10m away must not randomly make the controlled player the carrier');
    assert.ok(candidate.options.every((option) => [
      'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward',
    ].includes(option.actionKey ?? '')), 'being nearby must not unlock actions that require possession');
    assert.match(candidate.context, /sem a bola|companheiro/i);
  }
  assert.ok(checkedTransitions > 0, 'the seeded sample should include transition situations');
});

test('when the tactical player is the carrier, the menu uses on-ball actions and identifies that state', () => {
  const { career, match } = setup('ATA');
  let ballX = getTeamAttackingThirdX(match.playerIsHome, 40);
  let ballY = 50;
  // Find the fixed point where the displayed role marker and ball overlap.
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const point = getTacticalPlayerPosition('ATA', match.playerIsHome, ballX, ballY, 40);
    ballX = point.x;
    ballY = point.y;
  }
  const state = {
    ...match,
    minute: 40,
    ballX,
    ballY,
    homePossession: match.playerIsHome ? 62 : 38,
  };
  assert.ok(getControlledPlayerDistanceToBallMeters('ATA', match.playerIsHome, ballX, ballY, 40) <= 1.8);

  const finalThirdLabels = new Set(['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva']);
  let playerControlledDecision: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  for (let seed = 1; seed <= 300 && !playerControlledDecision; seed += 1) {
    const candidate = buildProceduralDecisionMoment(40, career, state, makeSeededRng(seed));
    if (finalThirdLabels.has(candidate.scenarioLabel ?? '') && candidate.ballControlState === 'PLAYER') {
      playerControlledDecision = candidate;
    }
  }

  assert.ok(playerControlledDecision, 'the player should be identified as the carrier when the marker and ball overlap');
  assert.ok(playerControlledDecision!.options.some((option) => ['finish', 'dribble', 'through-pass', 'long-shot'].includes(option.actionKey ?? '')));
  assert.ok(playerControlledDecision!.options.every((option) => !['attack-space', 'offer-support', 'create-lane'].includes(option.actionKey ?? '')));
});

test('a learned special skill is surfaced in the decision menu when a compatible action is available', () => {
  const { career, match } = setup('ATA');
  const skilledCareer = { ...career, specialSkills: ['DRIBBLING'] as ['DRIBBLING'] };
  let ballX = getTeamAttackingThirdX(match.playerIsHome, 40);
  let ballY = 50;
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const point = getTacticalPlayerPosition('ATA', match.playerIsHome, ballX, ballY, 40);
    ballX = point.x;
    ballY = point.y;
  }
  const state = {
    ...match,
    minute: 40,
    ballX,
    ballY,
    homePossession: match.playerIsHome ? 62 : 38,
  };
  let decision: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  for (let seed = 1; seed <= 500 && !decision; seed += 1) {
    const candidate = buildProceduralDecisionMoment(40, skilledCareer, state, makeSeededRng(seed));
    if (candidate.options.some((option) => option.specialSkillId === 'DRIBBLING')) decision = candidate;
  }
  assert.ok(decision, 'at least one compatible dribble choice should appear when the player owns Drible');
  assert.ok(decision!.options.some((option) =>
    option.specialSkillId === 'DRIBBLING' && ['dribble', 'carry', 'solo-sprint', 'dribble-keeper'].includes(option.actionKey ?? '')
  ));
});

test('local career story condenses season totals into a biography instead of a fixture ledger', () => {
  const { career } = setup('ATA');
  const storyCareer = {
    ...career,
    playerName: 'bernardinho',
    season: 3,
    seasonMatches: 4,
    seasonGoals: 1,
    seasonAssists: 2,
    seasonRatingSum: 30.8,
    careerMatches: 36,
    careerGoals: 5,
    careerAssists: 13,
    careerRatingSum: 267.1,
    history: [
      {
        season: 1, age: 17, clubId: career.clubId, clubName: 'Figueirense', division: 3 as const,
        matches: 23, minutesPlayed: 1820, goals: 2, assists: 8, cleanSheets: 0,
        avgRating: 7.4, leaguePosition: 4, trophiesWon: [],
      },
      {
        season: 2, age: 18, clubId: career.clubId, clubName: 'Figueirense', division: 3 as const,
        matches: 9, minutesPlayed: 760, goals: 2, assists: 3, cleanSheets: 0,
        avgRating: 7.5, leaguePosition: 2, trophiesWon: [],
      },
    ],
  };

  const summary = buildLocalCareerArcSummary(storyCareer);
  assert.match(summary, /Bernardinho/);
  assert.match(summary, /36 partidas/);
  assert.match(summary, /13 assistências/);
  assert.match(summary, /temporada 1/i);
  assert.match(summary, /temporadas concluídas/);
  assert.doesNotMatch(summary, /Temporada 1:.*contra|vitória por|derrota por/i);
  assert.doesNotMatch(summary, /Volta Redonda|Maranhão|Remo/);
});

test('creates three playable choices synchronously without requiring an API response', () => {
  const { career, match } = setup('ATA');
  const decision = buildProceduralDecisionMoment(41, career, {
    ...match,
    minute: 41,
    ballX: match.playerIsHome ? 82 : 18,
    homePossession: match.playerIsHome ? 64 : 36,
    momentumByMinute: Array.from({ length: 12 }, () => match.playerIsHome ? 42 : -42),
  }, makeSeededRng(333));

  assert.match(decision.id, /^procedural-/);
  assert.ok(decision.title.length > 12);
  assert.ok(decision.context.includes("41'"));
  assert.equal(decision.options.length, 3);
  assert.equal(new Set(decision.options.map((option) => option.id)).size, 3);
  for (const option of decision.options) {
    assert.equal(option.requiredRoll, option.targetValue - option.statValue);
    assert.ok(option.successRate >= 0 && option.successRate <= 100);
    assert.ok(option.label.length > 3);
    assert.ok(option.detail.length > 8);
  }
});


test('goal attempts use the same OUSADA 2D6 difficulty band as other decisive actions', () => {
  const { career, match } = setup('ATA');
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 20 : -20),
  };
  let foundGoalAttempt = false;
  for (let seed = 1; seed <= 180 && !foundGoalAttempt; seed++) {
    const decision = buildProceduralDecisionMoment(58, career, attackingMatch, makeSeededRng(seed));
    const goalAttempt = decision.options.find((option) => option.rewardType === 'GOAL');
    if (!goalAttempt) continue;
    assert.equal(goalAttempt.riskLevel, 'OUSADA');
    assert.ok(goalAttempt.requiredRoll >= 6 && goalAttempt.requiredRoll <= 8,
      `goal actions should use the calibrated bold roll band, got ${goalAttempt.requiredRoll}`);
    assert.equal(goalAttempt.successRate, ({ 6: 72, 7: 58, 8: 42 } as Record<number, number>)[goalAttempt.requiredRoll]);
    foundGoalAttempt = true;
  }
  assert.ok(foundGoalAttempt, 'a final-third decision should expose a goal attempt in the seeded sample');
});

test('higher attributes improve odds and attacking checks are no longer locked to 28%', () => {
  const { career, match } = setup('ATA');
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 20 : -20),
  };
  const midCareer = {
    ...career,
    stats: { attacking: 60, creativity: 60, defending: 60, technical: 60, tactical: 60, stamina: 60 },
  };
  const strongCareer = {
    ...career,
    stats: { attacking: 80, creativity: 80, defending: 80, technical: 80, tactical: 80, stamina: 60 },
  };

  let compared = false;
  for (let seed = 1; seed <= 180 && !compared; seed += 1) {
    const midMenu = buildProceduralDecisionMoment(58, midCareer, attackingMatch, makeSeededRng(seed));
    const strongMenu = buildProceduralDecisionMoment(58, strongCareer, attackingMatch, makeSeededRng(seed));
    const midByAction = new Map(midMenu.options.map((option) => [option.actionKey, option]));
    const strongByAction = new Map(strongMenu.options.map((option) => [option.actionKey, option]));
    const common = midMenu.options.find((option) => option.actionKey && strongByAction.has(option.actionKey));
    if (!common || !common.actionKey) continue;
    const stronger = strongByAction.get(common.actionKey)!;
    assert.ok(stronger.requiredRoll <= common.requiredRoll,
      `raising all attributes should not make ${common.actionKey} harder (${common.requiredRoll} -> ${stronger.requiredRoll})`);
    assert.ok(stronger.successRate >= common.successRate,
      `raising all attributes should not reduce ${common.actionKey} odds (${common.successRate}% -> ${stronger.successRate}%)`);
    if (common.rewardType === 'GOAL') {
      assert.ok(stronger.successRate >= 42, `an 80 ATT player should not receive a routine 28% shot check, got ${stronger.successRate}%`);
      compared = true;
    }
  }
  assert.ok(compared, 'the seeded sample should include a comparable goal attempt');
});

test('generates a wider range of live decision targets without compressing them against the attribute', () => {
  const { career, match } = setup('ATA');
  const highLevelCareer = {
    ...career,
    stats: {
      ...career.stats,
      attacking: 90,
      creativity: 75,
      defending: 69,
      technical: 72,
      tactical: 69,
    },
  };
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 45 : -45),
  };

  let checkedFinalThirdMenu = false;
  for (let seed = 1; seed <= 120 && !checkedFinalThirdMenu; seed += 1) {
    const decision = buildProceduralDecisionMoment(58, highLevelCareer, attackingMatch, makeSeededRng(seed));
    if (!['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva'].includes(decision.scenarioLabel ?? '')) continue;

    const bold = decision.options.find((option) => option.riskLevel === 'OUSADA');
    const balanced = decision.options.find((option) => option.riskLevel === 'EQUILIBRADA');
    const safe = decision.options.find((option) => option.riskLevel === 'SEGURA');
    assert.ok(bold, 'final-third menus should include a bold option when the action pool allows it');
    assert.ok(balanced, 'final-third menus should include a balanced option when the action pool allows it');
    assert.ok(safe, 'final-third menus should preserve a safe, lower-level option');
    assert.equal(bold!.statKey, 'attacking', 'the strongest available attribute should anchor the menu');
    assert.ok(bold!.targetValue > balanced!.targetValue, 'bold decisions should demand more than balanced decisions');
    assert.ok(balanced!.targetValue > safe!.targetValue, 'balanced decisions should sit between safe and bold choices');
    assert.ok(safe!.targetValue >= 65 && safe!.targetValue <= 80, `safe decisions should remain around the 69–75 range, got ${safe!.targetValue}`);
    assert.ok(bold!.targetValue >= 94, `a 90-level bold action should reach a genuinely demanding target, got ${bold!.targetValue}`);
    assert.ok(bold!.successRate < 100, 'a bold action for a high-level player should not be automatically successful');
    assert.ok(bold!.successRate > 0, 'generated high-level bold actions should not display an impossible 0% chance');
    assert.equal(bold!.requiredRoll, bold!.targetValue - bold!.statValue);
    assert.equal(safe!.requiredRoll, safe!.targetValue - safe!.statValue);
    checkedFinalThirdMenu = true;
  }
  assert.ok(checkedFinalThirdMenu, 'a seeded final-third menu should be generated for the test');
});


test('live decisions prioritize Attacking, Creativity and Defending over Tactical', () => {
  const { career, match } = setup('ATA');
  const technicallyAndTacticallyStrong = {
    ...career,
    stats: {
      ...career.stats,
      attacking: 75,
      creativity: 70,
      defending: 62,
      technical: 99,
      tactical: 99,
    },
  };
  const attackingMatch = {
    ...match,
    minute: 42,
    ballX: match.playerIsHome ? 84 : 16,
    homePossession: match.playerIsHome ? 60 : 40,
  };

  let sawCompatibleAttackMenu = false;
  for (let seed = 1; seed <= 100 && !sawCompatibleAttackMenu; seed += 1) {
    const menu = buildProceduralDecisionMoment(42, technicallyAndTacticallyStrong, attackingMatch, makeSeededRng(seed));
    if (!['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva'].includes(menu.scenarioLabel ?? '')) continue;
    assert.ok(menu.options.some((option) => option.statKey === 'attacking' || option.statKey === 'creativity'),
      'an attacking menu should include a decision tied to one of the main pillars');
    assert.ok(menu.options.every((option) => option.statKey !== 'tactical'),
      'Tactical should not dominate or define ordinary live decisions');
    sawCompatibleAttackMenu = true;
  }
  assert.ok(sawCompatibleAttackMenu, 'a compatible attacking menu should be found');
});

test('high-level menus do not collapse every option to a 3% dice check', () => {
  const { career, match } = setup('ATA');
  const strongCareer = {
    ...career,
    stats: {
      ...career.stats,
      attacking: 86,
      creativity: 86,
      defending: 86,
      technical: 86,
      tactical: 86,
    },
  };
  const attackingMatch = {
    ...match,
    minute: 36,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 51),
    homePossession: match.playerIsHome ? 57 : 43,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 18 : -18),
  };

  let sawMenuWithDifferentOdds = false;
  for (let seed = 1; seed <= 100; seed += 1) {
    const menu = buildProceduralDecisionMoment(36, strongCareer, attackingMatch, makeSeededRng(seed));
    const rates = menu.options.map((option) => option.successRate);
    assert.ok(rates.every((rate) => [97, 92, 83, 72, 58, 42].includes(rate)), `generated chances should follow the calibrated 2d6 bands: ${rates.join(', ')}`);
    assert.ok(rates.every((rate) => rate !== 17 && rate !== 3), `generated choices should not collapse to the old 17%/3% ceiling: ${rates.join(', ')}`);
    for (const option of menu.options) {
      assert.equal(option.requiredRoll, option.targetValue - option.statValue);
      if (option.riskLevel === 'SEGURA') assert.ok(option.requiredRoll >= 3 && option.requiredRoll <= 5);
      if (option.riskLevel === 'EQUILIBRADA') assert.ok(option.requiredRoll >= 5 && option.requiredRoll <= 7);
      if (option.riskLevel === 'OUSADA') assert.ok(option.requiredRoll >= 6 && option.requiredRoll <= 8);
    }
    if (new Set(rates).size > 1) {
      sawMenuWithDifferentOdds = true;
      break;
    }
  }
  assert.ok(sawMenuWithDifferentOdds, 'strong-player menus should mix routine, balanced and risky probabilities');
});

test('keeps meaningful probability bands for a player around attribute 71', () => {
  const { career, match } = setup('ATA');
  const midLevelCareer = {
    ...career,
    stats: { attacking: 71, creativity: 71, defending: 71, technical: 71, tactical: 71, stamina: 60 },
  };
  const menu = buildProceduralDecisionMoment(51, midLevelCareer, {
    ...match,
    minute: 51,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 51),
    homePossession: match.playerIsHome ? 57 : 43,
  }, makeSeededRng(71));

  assert.equal(menu.options.length, 3);
  assert.ok(new Set(menu.options.map((option) => option.successRate)).size > 1);
  for (const option of menu.options) {
    assert.equal(option.targetValue, option.statValue + option.requiredRoll);
    assert.ok([97, 92, 83, 72, 58, 42].includes(option.successRate));
    assert.notEqual(option.successRate, 17);
  }
});

test('adapts the generated context to attacking and defensive field states', () => {
  const { career, match } = setup('MEI');
  const attacking = buildProceduralDecisionMoment(63, career, {
    ...match,
    minute: 63,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 63),
    homePossession: match.playerIsHome ? 68 : 32,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 55 : -55),
  }, makeSeededRng(20));
  const defending = buildProceduralDecisionMoment(63, career, {
    ...match,
    minute: 63,
    ballX: 100 - getTeamAttackingThirdX(match.playerIsHome, 63),
    homePossession: match.playerIsHome ? 32 : 68,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? -55 : 55),
  }, makeSeededRng(20));

  assert.match(attacking.context, /campo ofensivo/i);
  assert.match(defending.context, /campo de defesa/i);
  assert.notEqual(attacking.context, defending.context);
});

test('mirrors the tactical reading correctly when the player is the away team', () => {
  const { career, match } = setup('VOL');
  const awayMatch = {
    ...match,
    playerIsHome: false,
    ballX: 82,
    homePossession: 34,
    momentumByMinute: Array.from({ length: 8 }, () => -48),
  };
  const decision = buildProceduralDecisionMoment(52, career, awayMatch, makeSeededRng(77));
  assert.match(decision.context, /campo ofensivo/i);
});

test('goalkeeper situations produce position-compatible choices', () => {
  const { career, match } = setup('GOL');
  const decision = buildProceduralDecisionMoment(78, career, {
    ...match,
    minute: 78,
    ballX: match.playerIsHome ? 88 : 12,
    homePossession: match.playerIsHome ? 38 : 62,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? -60 : 60),
  }, makeSeededRng(101));

  assert.equal(decision.options.length, 3);
  assert.ok(decision.options.every((option) => ['attacking', 'creativity', 'defending', 'technical'].includes(option.statKey)));
  assert.ok(decision.options.some((option) => option.statKey === 'defending'));
  assert.ok(decision.options.every((option) => option.statKey !== 'tactical'));
  assert.ok(decision.options.some((option) => option.rewardType === 'SAVE_GOAL'));
});


test('live narrative names actual opponents and teammates when squad data exists', () => {
  const { career, match } = setup('MEI');
  const namedMatch = {
    ...match,
    playerIsHome: true,
    homeClubId: 'flamengo',
    awayClubId: 'palmeiras',
    // At 56', the home team attacks left; x=88 is now its own defensive third.
    ballX: 88,
    homePossession: 38,
    momentumByMinute: Array.from({ length: 8 }, () => -45),
  };
  const decision = buildProceduralDecisionMoment(56, career, namedMatch, makeSeededRng(440));
  const knownOpponentNames = ['Vitor Roque', 'Jhon Arias', 'Paulinho', 'Andreas Pereira'];
  const knownTeammateNames = ['Léo Pereira', 'Léo Ortiz', 'Erick Pulgar', 'Jorginho', 'Alex Sandro'];
  assert.ok(knownOpponentNames.some((name) => decision.context.includes(name)), `Expected a Palmeiras player in: ${decision.context}`);
  assert.ok(knownTeammateNames.some((name) => decision.context.includes(name)), `Expected a Flamengo teammate in: ${decision.context}`);
});

test('does not invent a set-piece event without a simulated foul or corner', () => {
  const { career, match } = setup('ATA');
  for (let seed = 1; seed <= 60; seed += 1) {
    const decision = buildProceduralDecisionMoment(64, career, {
      ...match,
      minute: 64,
      ballX: getTeamAttackingThirdX(match.playerIsHome, 64),
      homePossession: match.playerIsHome ? 61 : 39,
    }, makeSeededRng(seed));
    assert.doesNotMatch(decision.scenarioLabel ?? '', /bola parada|jogada ensaiada|cobrança decisiva/i);
  }
});

test('does not carry an old save into the narrative as if it happened moments ago', () => {
  const { career, match } = setup('ATA');
  const decision = buildProceduralDecisionMoment(78, career, {
    ...match,
    minute: 78,
    events: [
      ...match.events,
      { id: 'old-save', minute: 34, type: 'SAVE' as const, team: 'HOME' as const, text: 'Defesa do goleiro aos 34 minutos.' },
    ],
  }, makeSeededRng(782));

  assert.doesNotMatch(decision.context, /último ataque terminou em defesa|defesa anterior manteve o placar intacto/i);
});

test('same match state and random seed reproduce the same generated moment', () => {
  const { career, match } = setup('ZAG');
  const first = buildProceduralDecisionMoment(32, career, match, makeSeededRng(900));
  const second = buildProceduralDecisionMoment(32, career, match, makeSeededRng(900));
  assert.deepEqual(first, second);
});


test('live match engine opens the procedural moment directly without an AI/server step', () => {
  const { career, match } = setup('ATA');
  const liveState = advanceMatchMinute({
    ...match,
    minute: 40,
    playerMinutesTarget: 90,
    playerSubstituted: false,
    playerRedCard: false,
    decisionMinutesTriggered: [],
  }, career, () => 0, 3);

  assert.ok(liveState.pendingDecision);
  assert.match(liveState.pendingDecision.id, /^procedural-/);
  assert.equal(liveState.pendingDecision.options.length, 3);
  assert.deepEqual(
    liveState.recentChoiceActionKeys,
    liveState.pendingDecision.options.map((option) => option.actionKey),
    'all action types shown to the player should be remembered, even if not selected'
  );
  assert.deepEqual(
    liveState.recentChoiceLabels,
    liveState.pendingDecision.options.map((option) => option.label),
    'all displayed choice labels should be remembered to prevent immediate repeats'
  );
});


test('career chapter is built from the actual tactical log, score, and match timeline', () => {
  const { career, match } = setup('ATA');
  const careerAfterMatch = { ...career, careerMatches: 7, season: 2, age: 19 };
  const finalMatch = {
    ...match,
    minute: 90,
    minutesPlayed: 68,
    playerSubstituted: true,
    playerIsHome: match.playerIsHome,
    homeGoals: match.playerIsHome ? 2 : 1,
    awayGoals: match.playerIsHome ? 1 : 2,
    playerGoals: 1,
    playerAssists: 1,
    playerRating: 8.4,
    isMotm: true,
    events: [
      ...match.events,
      { id: 'goal-1', minute: 88, type: 'GOAL' as const, team: match.playerIsHome ? 'HOME' as const : 'AWAY' as const, text: 'Gol do time do jogador aos 88 minutos.', playerInvolved: true },
    ],
    tacticalLog: [{
      id: 'choice-failed',
      minute: 19,
      scenarioLabel: 'Disputa no primeiro poste',
      title: 'A bola atravessa a área',
      context: 'A bola passa perto do primeiro poste.',
      actionLabel: 'Ganhar a bola no primeiro poste',
      outcomeStatus: 'FAILURE' as const,
      outcomeHeadline: 'A ação falhou',
      outcomeInterpretation: 'A tentativa não atingiu o objetivo.',
      eventText: 'Finalização de Galego foi contida. Quase! Gabriel Costa tentou (Ganhar a bola no primeiro poste), mas o goleiro/zaga salvou no último instante.',
      statKey: 'defending' as const,
      statValue: 38,
      targetValue: 44,
      dice: [1, 4] as [number, number],
      diceSum: 5,
      total: 43,
    }, {
      id: 'choice-1',
      minute: 74,
      scenarioLabel: 'Jogada na Grande Área',
      title: 'Uma janela aparece na área',
      context: 'A defesa recuou e abriu espaço para a finalização.',
      actionLabel: 'Finalizar de primeira',
      outcomeStatus: 'SUCCESS' as const,
      outcomeHeadline: 'A finalização encontra o canto',
      outcomeInterpretation: 'A batida venceu o goleiro.',
      eventText: 'A bola entrou no canto.',
      statKey: 'attacking' as const,
      statValue: 76,
      targetValue: 80,
      dice: [5, 6] as [number, number],
      diceSum: 11,
      total: 87,
    }],
  };
  const lore = {
    origin: 'Origem de teste.',
    personality: 'Competitivo.',
    ambition: 'Vencer.',
    summary: 'Uma carreira em andamento.',
    chapters: [{ id: 'origin', season: 1, age: 17, title: 'O começo', body: 'Primeiro capítulo.' }],
    openThreads: ['Conquistar espaço.'],
    lastUpdatedMatch: 0,
    generatedByAI: false,
  };

  const updated = buildProceduralCareerChapter(
    careerAfterMatch,
    finalMatch,
    lore,
    'Classificação para a final',
    makeSeededRng(888)
  );
  const chapter = updated.chapters[updated.chapters.length - 1];

  assert.equal(chapter.source, 'TACTICAL');
  assert.equal(chapter.season, 2);
  assert.equal(chapter.age, 19);
  assert.match(chapter.body, /2 a 1/);
  assert.match(chapter.body, /finalizar de primeira/i);
  assert.match(chapter.body, /A bola entrou no canto/);
  assert.match(chapter.body, /ganhar a bola no primeiro poste/i);
  assert.match(chapter.body, /Finalização de Galego foi contida/i);
  assert.match(chapter.body, /Classificação para a final/);
  assert.match(chapter.body, /em campo por 68 minutos/);
  assert.match(chapter.body, /nota 8\.4/);
  assert.doesNotMatch(chapter.body, /dados 5\+6|total 87|alvo 80|diário tático|linha do tempo|Relato do lance/i);
  assert.equal(updated.lastUpdatedMatch, 7);
});

test('career chapter describes decisions without leaking verbose live tactical context', () => {
  const { career, match } = setup('ATA');
  const lore = {
    origin: 'Origem de teste.',
    personality: 'Competitivo.',
    ambition: 'Vencer.',
    summary: 'Uma carreira em andamento.',
    chapters: [],
    openThreads: [],
    lastUpdatedMatch: 0,
    generatedByAI: false,
  };
  const updated = buildProceduralCareerChapter(
    { ...career, careerMatches: 1 },
    {
      ...match,
      tacticalLog: [
        {
          id: 'verbose-failure',
          minute: 15,
          scenarioLabel: 'Transição defensiva',
          title: 'A pressão chega',
          context: "Aos 15', aos 15', o rival perde a bola com a equipe projetada; a transição está aberta por alguns segundos. A jogada acontece perto do campo de defesa; perder a bola aqui seria perigoso.",
          actionLabel: 'Bloquear o portador sem abandonar a cobertura',
          outcomeStatus: 'FAILURE',
          outcomeHeadline: 'A ação falhou',
          outcomeInterpretation: 'A tentativa não atingiu o objetivo.',
          eventText: 'Finalização de Galego foi contida. Quase! Caio Procedural tentou (Bloquear o portador sem abandonar a cobertura), mas o goleiro/zaga salvou no último instante.',
          statKey: 'defending',
          statValue: 38,
          targetValue: 44,
          dice: [1, 4],
          diceSum: 5,
          total: 43,
        },
        {
          id: 'verbose-success',
          minute: 64,
          scenarioLabel: 'Construção ofensiva',
          title: 'Um corredor se abre',
          context: "Aos 64', aos 64', a circulação encontra um corredor por dentro e a defesa adversária precisa decidir quem vai encurtar. O relógio começa a pesar e seus companheiros adiantam as linhas.",
          actionLabel: 'Atrair a marcação até o apoio chegar',
          outcomeStatus: 'SUCCESS',
          outcomeHeadline: 'A ação deu certo',
          outcomeInterpretation: 'A ação atingiu o objetivo.',
          eventText: 'AÇÃO BEM EXECUTADA! Caio Procedural vence o duelo e ajuda o FLA a manter a jogada viva.',
          statKey: 'creativity',
          statValue: 58,
          targetValue: 61,
          dice: [5, 3],
          diceSum: 8,
          total: 66,
        },
      ],
    },
    lore,
    undefined,
    makeSeededRng(72)
  );
  const body = updated.chapters[updated.chapters.length - 1].body;

  assert.match(body, /aos 15 minutos, Caio Procedural tentou bloquear o portador/i);
  assert.match(body, /Finalização de Galego foi contida/i);
  assert.match(body, /aos 64 minutos, Caio Procedural conseguiu atrair a marcação/i);
  assert.doesNotMatch(body, /Aos 15', aos 15'|Aos 64', aos 64'/i);
  assert.doesNotMatch(body, /o rival perde a bola com a equipe projetada|o relógio começa a pesar/i);
  assert.doesNotMatch(body, /A partida também exigiu decisões em momentos diferentes/i);
});

test('career chapter gives an assist the central narrative and groups routine decisions', () => {
  const { career, match } = setup('MEI');
  const homeGoals = match.playerIsHome ? 1 : 0;
  const awayGoals = match.playerIsHome ? 0 : 1;
  const ownSide = match.playerIsHome ? 'HOME' as const : 'AWAY' as const;
  const updated = buildProceduralCareerChapter(
    { ...career, playerName: 'bernardinho', careerMatches: 2 },
    {
      ...match,
      minute: 90,
      minutesPlayed: 83,
      playerSubstituted: true,
      homeGoals,
      awayGoals,
      playerGoals: 0,
      playerAssists: 1,
      playerRating: 7.9,
      events: [
        ...match.events,
        { id: 'assist-goal', minute: 49, type: 'GOAL' as const, team: ownSide, text: 'GOL DE GALEGO! Assistência de bernardinho.', playerInvolved: true },
      ],
      tacticalLog: [
        {
          id: 'choice-25', minute: 25, scenarioLabel: 'Controle da posse', title: 'Apoio próximo', context: 'Contexto ignorado.',
          actionLabel: 'Proteger a posse sem entregar a posse pelo centro', outcomeStatus: 'SUCCESS' as const,
          outcomeHeadline: 'A ação deu certo', outcomeInterpretation: 'A ação atingiu o objetivo.',
          eventText: 'AÇÃO BEM EXECUTADA! bernardinho vence o duelo e ajuda o FIG a manter a jogada viva.',
          statKey: 'creativity' as const, statValue: 58, targetValue: 61, dice: [5, 3] as [number, number], diceSum: 8, total: 66,
        },
        {
          id: 'choice-49', minute: 49, scenarioLabel: 'Ataque entre linhas', title: 'Espaço nas costas do volante', context: 'Contexto ignorado.',
          actionLabel: 'Buscar o espaço atrás do volante rival', outcomeStatus: 'SUCCESS' as const,
          outcomeHeadline: 'Assistência', outcomeInterpretation: 'O companheiro marcou.',
          eventText: 'GOL DE GALEGO! Assistência de bernardinho.',
          statKey: 'creativity' as const, statValue: 58, targetValue: 61, dice: [5, 3] as [number, number], diceSum: 8, total: 66,
        },
        {
          id: 'choice-61', minute: 61, scenarioLabel: 'Cobertura', title: 'Linha de passe', context: 'Contexto ignorado.',
          actionLabel: 'Fechar a linha de passe para o volante', outcomeStatus: 'FAILURE' as const,
          outcomeHeadline: 'A ação falhou', outcomeInterpretation: 'A tentativa não atingiu o objetivo.',
          eventText: 'Finalização de Galego foi contida.',
          statKey: 'defending' as const, statValue: 38, targetValue: 44, dice: [1, 4] as [number, number], diceSum: 5, total: 43,
        },
        {
          id: 'choice-73', minute: 73, scenarioLabel: 'Pressão', title: 'Saída adversária', context: 'Contexto ignorado.',
          actionLabel: 'Pressionar o primeiro toque do zagueiro', outcomeStatus: 'SUCCESS' as const,
          outcomeHeadline: 'A ação deu certo', outcomeInterpretation: 'A ação atingiu o objetivo.',
          eventText: 'AÇÃO BEM EXECUTADA! bernardinho vence o duelo e ajuda o FIG a manter a jogada viva.',
          statKey: 'defending' as const, statValue: 58, targetValue: 61, dice: [5, 3] as [number, number], diceSum: 8, total: 66,
        },
      ],
    },
    { origin: 'Origem.', personality: 'Competitivo.', ambition: 'Evoluir.', summary: 'Resumo.', chapters: [], openThreads: [], lastUpdatedMatch: 1, generatedByAI: false },
    undefined,
    makeSeededRng(991)
  );
  const chapter = updated.chapters[updated.chapters.length - 1];
  assert.match(chapter.title, /assistência|passe/i);
  assert.match(chapter.body, /Bernardinho/);
  assert.match(chapter.body, /assistência para Galego/i);
  assert.match(chapter.body, /marcou o único gol da partida/i);
  assert.match(chapter.body, /aos 25 minutos/);
  assert.match(chapter.body, /aos 61 minutos/);
  assert.match(chapter.body, /aos 73 minutos/);
  assert.match(chapter.body, /nota 7\.9/);
  assert.doesNotMatch(chapter.body, /a escolha de Bernardinho por|contexto ignorado|dados 5\+3|alvo 61|total 66/i);
  assert.equal((chapter.body.match(/Além do lance de maior destaque/g) ?? []).length, 1);
});

test('career chapter safely handles legacy matches without a tactical decision log', () => {
  const { career, match } = setup('ZAG');
  const lore = {
    origin: 'Origem.',
    personality: 'Disciplinado.',
    ambition: 'Evoluir.',
    summary: 'Resumo anterior.',
    chapters: [],
    openThreads: [],
    lastUpdatedMatch: 0,
    generatedByAI: false,
  };
  const { tacticalLog: _ignored, ...legacyMatch } = match;
  const updated = buildProceduralCareerChapter(
    { ...career, careerMatches: 1 },
    legacyMatch,
    lore,
    undefined,
    makeSeededRng(5)
  );

  assert.equal(updated.chapters.length, 1);
  assert.equal(updated.chapters[0].source, 'TACTICAL');
  assert.ok(updated.chapters[0].body.length > 80);
});

test('generates distinct action approaches and varied wording from the live match context', () => {
  const { career, match } = setup('ATA');
  const labels = new Set<string>();
  for (let seed = 1; seed <= 40; seed += 1) {
    const decision = buildProceduralDecisionMoment(67, career, {
      ...match,
      minute: 67,
      ballX: getTeamAttackingThirdX(match.playerIsHome, 67),
      homePossession: match.playerIsHome ? 63 : 37,
      momentumByMinute: Array.from({ length: 9 }, () => match.playerIsHome ? 35 : -35),
    }, makeSeededRng(seed));
    const actionKeys = decision.options.map((option) => option.actionKey);
    assert.equal(new Set(actionKeys).size, 3, 'each moment should present three different action types');
    assert.equal(new Set(decision.options.map((option) => option.label)).size, 3, 'labels must not repeat inside a moment');
    for (const option of decision.options) labels.add(option.label);
  }
  assert.ok(labels.size >= 24, `expected many generated phrasings, received ${labels.size}`);
});

test('avoids repeating the previous three action types when the situation has alternatives', () => {
  const { career, match } = setup('ATA');
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 45 : -45),
  };
  let seed = 1;
  let previous: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  const finalThirdLabels = new Set(['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva']);
  for (; seed < 500; seed += 1) {
    const candidate = buildProceduralDecisionMoment(58, career, attackingMatch, makeSeededRng(seed));
    if (finalThirdLabels.has(candidate.scenarioLabel ?? '')) {
      previous = candidate;
      break;
    }
  }
  assert.ok(previous, 'test seed should produce a final-third situation');
  const previousKeys = previous!.options.map((option) => option.actionKey).filter((key): key is string => Boolean(key));
  assert.equal(previousKeys.length, 3);

  const history = previous!.options.map((option, index) => ({
    id: `prior-choice-${index}`,
    minute: 40 + index,
    scenarioLabel: previous!.scenarioLabel ?? 'Chegada à área',
    title: previous!.title,
    context: previous!.context,
    actionLabel: option.label,
    actionKey: option.actionKey,
    outcomeStatus: 'SUCCESS' as const,
    outcomeHeadline: 'A jogada funciona',
    outcomeInterpretation: 'A ação atingiu o objetivo.',
    eventText: 'A equipe manteve a iniciativa.',
    statKey: option.statKey,
    statValue: option.statValue,
    targetValue: option.targetValue,
    dice: [4, 4] as [number, number],
    diceSum: 8,
    total: option.statValue + 8,
  }));
  const afterHistory = buildProceduralDecisionMoment(62, career, {
    ...attackingMatch,
    tacticalLog: history,
  }, makeSeededRng(seed));

  assert.equal(afterHistory.options.length, 3);
  assert.ok(afterHistory.options.every((option) => !previousKeys.includes(option.actionKey ?? '')),
    'the next moment should offer alternative actions instead of repeating the previous approaches');
});


test('avoids repeating options that were displayed but not selected in the previous moment', () => {
  const { career, match } = setup('ATA');
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 45 : -45),
  };
  const previous = buildProceduralDecisionMoment(58, career, attackingMatch, makeSeededRng(19));
  const previousKeys = previous.options.map((option) => option.actionKey).filter((key): key is string => Boolean(key));
  const previousLabels = previous.options.map((option) => option.label);
  const withDisplayedHistory = {
    ...attackingMatch,
    recentChoiceActionKeys: previousKeys,
    recentChoiceLabels: previousLabels,
  };
  const next = buildProceduralDecisionMoment(64, career, withDisplayedHistory, makeSeededRng(37));

  assert.equal(next.options.length, 3);
  assert.ok(next.options.every((option) => !previousKeys.includes(option.actionKey ?? '')),
    'all three options should use different action types when compatible alternatives exist');
  assert.ok(next.options.every((option) => !previousLabels.includes(option.label)),
    'the same exact option wording should not reappear immediately');
});

test('avoids recently used action types from previous matches as well', () => {
  const { career, match } = setup('ATA');
  const attackingMatch = {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 45 : -45),
  };
  let seed = 1;
  let previous: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  const finalThirdLabels = new Set(['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva']);
  for (; seed < 500; seed += 1) {
    const candidate = buildProceduralDecisionMoment(58, career, attackingMatch, makeSeededRng(seed));
    if (finalThirdLabels.has(candidate.scenarioLabel ?? '')) {
      previous = candidate;
      break;
    }
  }
  assert.ok(previous, 'test seed should produce a final-third situation');
  const previousKeys = previous!.options.map((option) => option.actionKey).filter((key): key is string => Boolean(key));
  const nextCareer = { ...career, recentActionKeys: previousKeys };
  const nextMatch = buildProceduralDecisionMoment(62, nextCareer, attackingMatch, makeSeededRng(seed));

  assert.equal(nextMatch.options.length, 3);
  assert.ok(nextMatch.options.every((option) => !previousKeys.includes(option.actionKey ?? '')),
    'the next fixture should avoid the most recent career action types when alternatives exist');
});




test('live situations use a compact context instead of stacking unrelated match-state sentences', () => {
  const { career, match } = setup('MEI');
  const decision = buildProceduralDecisionMoment(63, career, {
    ...match,
    minute: 63,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 63),
    ballY: 22,
    homePossession: match.playerIsHome ? 68 : 32,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 55 : -55),
  }, makeSeededRng(20));

  const sentences = decision.context.split(/(?<=[.!?])\s+/).filter(Boolean);
  assert.ok(sentences.length <= 4, `expected at most four relevant sentences, got ${sentences.length}: ${decision.context}`);
  assert.doesNotMatch(decision.context, /Você chega inteiro|O rival ganhou terreno recentemente|A próxima decisão é sua/i);
  assert.doesNotMatch(decision.context, /defesa anterior manteve|último ataque terminou em defesa/i);
  for (const option of decision.options) {
    assert.doesNotMatch(option.detail, /O rival ganhou terreno recentemente|Você ainda tem energia para sustentar/i);
  }
});

test('aerial situations only offer actions that belong to the aerial contest', () => {
  const { career, match } = setup('ATA');
  const aerialLabels = new Set(['Disputa aérea', 'Bola dividida', 'Segunda bola']);
  let foundAerial = false;
  for (let seed = 1; seed <= 180 && !foundAerial; seed += 1) {
    const decision = buildProceduralDecisionMoment(58, career, {
      ...match,
      minute: 58,
      ballX: 50,
      ballY: 48,
      homePossession: 50,
    }, makeSeededRng(seed));
    if (!aerialLabels.has(decision.scenarioLabel ?? '')) continue;
    const aerialKeys = new Set(decision.options.map((option) => option.actionKey));
    assert.ok(aerialKeys.has('aerial-attack'));
    assert.ok(aerialKeys.has('second-ball'));
    assert.ok(aerialKeys.has('aerial') || aerialKeys.has('intercept'));
    assert.ok(decision.options.every((option) => ['aerial-attack', 'aerial', 'second-ball', 'intercept'].includes(option.actionKey ?? '')),
      `aerial scene must not be padded with unrelated actions: ${decision.options.map((option) => option.label).join(' | ')}`);
    assert.equal(new Set(decision.options.map((option) => option.statKey)).size, 3,
      'an aerial menu should offer distinct approaches based on Attacking, Creativity and Defending');
    const attackingAerial = decision.options.find((option) => option.actionKey === 'aerial-attack');
    assert.match(attackingAerial?.label ?? '', /primeira bola|frente do marcador|ponto de queda|bola antes/i);
    assert.match(attackingAerial?.detail ?? '', /trajetória|primeiro contato|marcador/i);
    foundAerial = true;
  }
  assert.ok(foundAerial, 'the seeded sample should include an aerial scene');
});

test('deep transitions offer build-out choices instead of shots or defensive actions', () => {
  const roles: Array<'ATA' | 'MEI' | 'VOL' | 'ZAG'> = ['ATA', 'MEI', 'VOL', 'ZAG'];
  for (const role of roles) {
    const { career, match } = setup(role);
    const deepTransitionState = {
      ...match,
      minute: 7,
      ballX: match.playerIsHome ? 18 : 82,
      homePossession: match.playerIsHome ? 38 : 62,
      momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 12 : -12),
    };
    let transition: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
    for (let seed = 1; seed <= 240 && !transition; seed += 1) {
      const candidate = buildProceduralDecisionMoment(7, career, deepTransitionState, makeSeededRng(seed));
      if (['Transição rápida', 'Contra-ataque', 'Roubo e saída'].includes(candidate.scenarioLabel ?? '')) transition = candidate;
    }

    assert.ok(transition, `${role} should receive a transition situation`);
    assert.equal(transition!.options.length, 3);
    assert.ok(transition!.options.every((option) => !['finish', 'press', 'intercept', 'second-ball'].includes(option.actionKey ?? '')),
      `${role} should not receive a shot or defensive action just after the team wins the ball`);
    const distance = getControlledPlayerDistanceToBallMeters(
      role, match.playerIsHome, deepTransitionState.ballX, deepTransitionState.ballY
    );
    if (transition!.ballControlState === 'PLAYER') {
      assert.ok(transition!.options.every((option) => [
        'dribble', 'through-pass', 'hold-up', 'lay-off', 'wall-pass', 'carry', 'switch-play', 'build-from-back',
      ].includes(option.actionKey ?? '')), `${role} is the carrier and should get on-ball actions`);
    } else {
      assert.ok(transition!.options.every((option) => [
        'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward',
      ].includes(option.actionKey ?? '')), `${role} is ${distance.toFixed(1)}m away but not the carrier and should get off-ball actions`);
    }
  }
});

test('a transition near the attacking area may offer a finish because the ball is already close to goal', () => {
  const { career, match } = setup('ATA');
  const advancedTransitionState = {
    ...match,
    minute: 60,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 60),
    homePossession: match.playerIsHome ? 61 : 39,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 25 : -25),
  };
  let sawFinish = false;
  for (let seed = 1; seed <= 240 && !sawFinish; seed += 1) {
    const candidate = buildProceduralDecisionMoment(60, career, advancedTransitionState, makeSeededRng(seed));
    if (!['Transição rápida', 'Contra-ataque', 'Roubo e saída'].includes(candidate.scenarioLabel ?? '')) continue;
    sawFinish = candidate.options.some((option) => option.actionKey === 'finish');
    if (sawFinish) {
      assert.ok(candidate.options.every((option) => ![
        'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward',
      ].includes(option.actionKey ?? '')),
      'a striker close enough to the ball should receive direct on-ball actions, not off-ball movement options');
    }
  }
  assert.ok(sawFinish, 'an advanced transition should keep a realistic finishing option available');
});

test('generated action labels avoid duplicated target nouns and every position receives three compatible choices', () => {
  const positions: Array<'ATA' | 'MEI' | 'VOL' | 'ZAG' | 'GOL'> = ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'];
  for (const position of positions) {
    const { career, match } = setup(position);
    for (let seed = 1; seed <= 70; seed += 1) {
      const decision = buildProceduralDecisionMoment(57, career, {
        ...match,
        minute: 57,
        ballX: seed % 3 === 0
          ? 100 - getTeamAttackingThirdX(match.playerIsHome, 57)
          : seed % 3 === 1 ? 50 : getTeamAttackingThirdX(match.playerIsHome, 57),
        ballY: (seed * 17) % 100,
        homePossession: seed % 3 === 0 ? (match.playerIsHome ? 35 : 65) : seed % 3 === 1 ? 50 : (match.playerIsHome ? 64 : 36),
      }, makeSeededRng(seed * 31));
      assert.equal(decision.options.length, 3, `${position} should always receive three options`);
      for (const option of decision.options) {
        assert.doesNotMatch(option.label, /companheiro.*companheiro/i, `awkward label: ${option.label}`);
      }
    }
  }
});

test('uses a known real teammate even when a small club has only one registered positional profile', () => {
  const { career, match } = setup('MEI');
  const sparseClubMatch = {
    ...match,
    playerIsHome: true,
    homeClubId: 'floresta',
    awayClubId: 'palmeiras',
    // The home team attacks left after halftime; x=86 is its own defensive third.
    ballX: 86,
    homePossession: 35,
    momentumByMinute: Array.from({ length: 8 }, () => -42),
  };
  const decision = buildProceduralDecisionMoment(57, career, sparseClubMatch, makeSeededRng(500));
  assert.match(decision.context, /Garrati/);
  assert.match(decision.context, /faz a cobertura|se oferece no lado livre|aparece atrás da primeira linha|abre no corredor livre|oferece uma opção próxima/i);
});

test('midfield control never offers a shot before the ball reaches the attacking third', () => {
  const { career, match } = setup('ATA');
  let sawMidfield = false;
  for (let seed = 1; seed <= 180; seed += 1) {
    const decision = buildProceduralDecisionMoment(64, career, {
      ...match,
      minute: 64,
      ballX: 50,
      homePossession: 50,
    }, makeSeededRng(seed));
    if (!['Disputa pelo meio', 'Construção por dentro', 'Controle da segunda bola'].includes(decision.scenarioLabel ?? '')) continue;
    sawMidfield = true;
    assert.ok(decision.options.every((option) => !['finish', 'long-shot'].includes(option.actionKey ?? '')),
      `midfield must not offer a shot: ${decision.options.map((option) => option.actionKey).join(', ')}`);
  }
  assert.ok(sawMidfield, 'the seeded sample should produce a midfield control moment');
});

test('long shots only appear from advanced attacking territory', () => {
  const { career, match } = setup('MEI');
  const middleThird = {
    ...match,
    minute: 40,
    ballX: 60,
    homePossession: 50,
  };
  for (let seed = 1; seed <= 100; seed += 1) {
    const decision = buildProceduralDecisionMoment(40, career, middleThird, makeSeededRng(seed));
    assert.ok(decision.options.every((option) => option.actionKey !== 'long-shot'));
  }

  const edgeOfFinalThird = {
    ...match,
    minute: 40,
    ballX: match.playerIsHome ? 66 : 34,
    homePossession: match.playerIsHome ? 62 : 38,
  };
  for (let seed = 1; seed <= 100; seed += 1) {
    const decision = buildProceduralDecisionMoment(40, career, edgeOfFinalThird, makeSeededRng(seed));
    assert.ok(decision.options.every((option) => option.actionKey !== 'long-shot'),
      'a long shot should not appear until the ball is closer to the opposition goal');
  }
});

test('a striker about 30m from goal gets a long-range option, not a close finish or an invented advanced goalkeeper', () => {
  const { career, match } = setup('ATA');
  const attackingWideState = {
    ...match,
    playerIsHome: false,
    minute: 25,
    // Mirrors the first user test: the Vasco striker is close to the ball,
    // the ball is in the attacking third, but it is still about 30m from goal.
    ballX: 29,
    ballY: 67,
    homePossession: 40,
  };
  const distance = getControlledPlayerDistanceToBallMeters(
    'ATA', false, attackingWideState.ballX, attackingWideState.ballY
  );
  assert.ok(distance < 10, `the striker should be close enough to play the ball, got ${distance.toFixed(1)}m`);

  const finalThirdLabels = new Set(['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva']);
  let sawFinalThird = false;
  let sawLongShot = false;
  for (let seed = 1; seed <= 900; seed += 1) {
    const decision = buildProceduralDecisionMoment(25, career, attackingWideState, makeSeededRng(seed));
    if (!finalThirdLabels.has(decision.scenarioLabel ?? '') || decision.ballControlState !== 'PLAYER') continue;
    sawFinalThird = true;
    assert.ok(decision.options.every((option) => option.actionKey !== 'finish'),
      'a close-range finish should not be offered from about 30m away');
    for (const option of decision.options) {
      const copy = `${option.label} ${option.detail}`;
      assert.doesNotMatch(copy, /goleiro adiantado|posicionamento do goleiro abre uma janela/i,
        'the board does not show an advanced goalkeeper, so the option must not invent one');
      if (option.actionKey === 'long-shot') {
        sawLongShot = true;
        assert.doesNotMatch(option.detail, /goleiro adiantado|posicionamento do goleiro/i);
      }
      if (option.actionKey === 'cross') {
        assert.doesNotMatch(option.label, /bola rasteira entre goleiro e zaga/i,
          'a low delivery across the six-yard area should not be offered from 30m out');
      }
    }
  }
  assert.ok(sawFinalThird, 'the seeded sample should produce an attacking-third snapshot with the player carrying the ball');
  assert.ok(sawLongShot, 'a suitable long-range shooting option should remain available when the player is the carrier');
});

test('second-half away striker near their own goalkeeper cannot receive shooting choices', () => {
  const { career, match } = setup('ATA');
  const awayDefensiveState = {
    ...match,
    minute: 61,
    playerIsHome: false,
    // After halftime, the away team attacks right; x=12 is now its own goal.
    ballX: 12,
    ballY: 50,
    homePossession: 35,
  };
  assert.ok(getOpponentGoalDistanceMeters(awayDefensiveState.ballX, false, 61) > 90);
  for (let seed = 1; seed <= 180; seed += 1) {
    const decision = buildProceduralDecisionMoment(61, career, awayDefensiveState, makeSeededRng(seed));
    assert.ok(decision.options.every((option) => !['finish', 'long-shot', 'cross'].includes(option.actionKey ?? '')),
      `the away striker must not be offered a shot while the ball is by their own goal (seed ${seed})`);
  }
});

test('second-half away striker near the opponent goal can receive attacking choices', () => {
  const { career, match } = setup('ATA');
  const awayAttackingState = {
    ...match,
    minute: 61,
    playerIsHome: false,
    // After halftime, the away team now attacks right.
    ballX: 88,
    ballY: 50,
    homePossession: 35,
  };
  assert.ok(getOpponentGoalDistanceMeters(awayAttackingState.ballX, false, 61) < 14);
  assert.ok(getControlledPlayerDistanceToBallMeters('ATA', false, 88, 50, 61) < 3);
  let sawFinish = false;
  for (let seed = 1; seed <= 500 && !sawFinish; seed += 1) {
    const decision = buildProceduralDecisionMoment(61, career, awayAttackingState, makeSeededRng(seed));
    sawFinish = decision.options.some((option) => option.actionKey === 'finish');
  }
  assert.ok(sawFinish, 'a striker near the correct opponent goal should still be offered a finish');
});

test('decision options separate tactical risk from 2D6 execution difficulty', () => {
  const { career, match } = setup('ATA');
  const decision = buildProceduralDecisionMoment(58, career, {
    ...match,
    minute: 58,
    ballX: getTeamAttackingThirdX(match.playerIsHome, 58),
    homePossession: match.playerIsHome ? 67 : 33,
  }, makeSeededRng(711));
  for (const option of decision.options) {
    assert.ok(option.difficultyLabel);
    if (option.successRate >= 83) assert.match(option.difficultyLabel!, /favorável/i);
    else if (option.successRate >= 72) assert.match(option.difficultyLabel!, /acessível/i);
    else if (option.successRate >= 58) assert.match(option.difficultyLabel!, /disputada/i);
    else if (option.successRate >= 42) assert.match(option.difficultyLabel!, /difícil/i);
  }
});

test('wide-attack situations only appear when the ball is actually on a flank', () => {
  const { career, match } = setup('ATA');
  const centralLaneMatch = {
    ...match,
    minute: 28,
    ballX: match.playerIsHome ? 72 : 28,
    ballY: 50,
    homePossession: match.playerIsHome ? 62 : 38,
  };
  const wideLabels = new Set(['Corredor aberto', 'Sobrecarga pelo lado', 'Infiltração pela faixa']);

  for (let seed = 1; seed <= 240; seed += 1) {
    const decision = buildProceduralDecisionMoment(28, career, centralLaneMatch, makeSeededRng(seed));
    assert.ok(!wideLabels.has(decision.scenarioLabel ?? ''),
      `a wide-attack label must not be used with a central ball lane (seed ${seed})`);
  }
});

test('a transition menu does not offer dribbling and carrying as two versions of the same choice', () => {
  const { career, match } = setup('ATA');
  const defensiveTransition = {
    ...match,
    minute: 40,
    ballX: match.playerIsHome ? 30 : 70,
    ballY: 50,
    homePossession: match.playerIsHome ? 40 : 60,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? -24 : 24),
  };
  const transitionLabels = new Set(['Transição rápida', 'Contra-ataque', 'Roubo e saída']);
  let sawTransition = false;

  for (let seed = 1; seed <= 360; seed += 1) {
    const decision = buildProceduralDecisionMoment(40, career, defensiveTransition, makeSeededRng(seed));
    if (!transitionLabels.has(decision.scenarioLabel ?? '')) continue;
    sawTransition = true;
    const actionKeys = new Set(decision.options.map((option) => option.actionKey));
    assert.ok(!(actionKeys.has('dribble') && actionKeys.has('carry')),
      `dribble and carry should not occupy two slots in one menu (seed ${seed})`);
  }
  assert.ok(sawTransition, 'the seeded sample should include a transition menu');
});

test('cross labels never combine a lofted verb with a ground delivery', () => {
  const { career, match } = setup('ATA');
  const flankAttack = {
    ...match,
    minute: 33,
    ballX: match.playerIsHome ? 84 : 16,
    ballY: 30,
    homePossession: match.playerIsHome ? 66 : 34,
    momentumByMinute: Array.from({ length: 8 }, () => match.playerIsHome ? 30 : -30),
  };
  let sawCross = false;

  for (let seed = 1; seed <= 800; seed += 1) {
    const decision = buildProceduralDecisionMoment(33, career, flankAttack, makeSeededRng(seed));
    for (const option of decision.options) {
      if (option.actionKey !== 'cross') continue;
      sawCross = true;
      assert.doesNotMatch(option.label, /levantar[^.]*rasteir|alçar[^.]*rasteir/i,
        `a ground cross must not be described with a lofted verb: ${option.label}`);
    }
  }
  assert.ok(sawCross, 'the seeded sample should include at least one crossing option');
});


test('off-ball choices distinguish long-distance support from a short passing option', () => {
  const { career, match } = setup('ATA');
  const state = {
    ...match,
    minute: 25,
    playerIsHome: false,
    ballX: 90,
    ballY: 50,
    homePossession: 62,
    momentumByMinute: Array.from({ length: 8 }, () => -18),
  };
  const distance = getControlledPlayerDistanceToBallMeters('ATA', false, state.ballX, state.ballY);
  assert.ok(distance > 22, `regression setup must create a long support distance, got ${distance.toFixed(1)}m`);
  const nearestOpponent = getNearestOpponentDistanceMeters('ATA', false, state.ballX, state.ballY);
  assert.ok(nearestOpponent < 6, `regression setup should place an opponent close to the striker, got ${nearestOpponent.toFixed(1)}m`);

  const transitionLabels = new Set(['Transição rápida', 'Contra-ataque', 'Roubo e saída']);
  let transition: ReturnType<typeof buildProceduralDecisionMoment> | undefined;
  for (let seed = 1; seed <= 600 && !transition; seed += 1) {
    const candidate = buildProceduralDecisionMoment(25, career, state, makeSeededRng(seed));
    if (transitionLabels.has(candidate.scenarioLabel ?? '') && candidate.options.some((option) => option.actionKey === 'offer-support')) {
      transition = candidate;
    }
  }
  assert.ok(transition, 'the seeded sample should include a distant transition with a support option');
  const support = transition!.options.find((option) => option.actionKey === 'offer-support');
  assert.ok(support);
  assert.doesNotMatch(support.label, /opção curta|tabela curta/i, 'a player more than 22m away should not be offered a short support action');
  assert.match(`${support.label} ${support.detail}`, /diagonal|intermediária|corredor/i);
  const lane = transition!.options.find((option) => option.actionKey === 'create-lane');
  assert.ok(lane);
  assert.ok(lane.successRate < 97, 'a marked striker should not receive a near-guaranteed corridor-creation check');
});

test('the nearest opponent distance uses the same mirrored tactical geometry for home and away teams', () => {
  const homeDistance = getNearestOpponentDistanceMeters('ATA', true, 35, 50);
  const awayDistance = getNearestOpponentDistanceMeters('ATA', false, 65, 50);
  assert.ok(Number.isFinite(homeDistance) && homeDistance > 0);
  assert.ok(Number.isFinite(awayDistance) && awayDistance > 0);
  assert.ok(Math.abs(homeDistance - awayDistance) < 0.01,
    'mirrored ball states should produce the same opponent pressure estimate');
});


test('career chapters give continental matches their own section', () => {
  const { career, match } = setup('ATA');
  const finalMatch = simulateRemainderOfMatch({
    ...match,
    competition: 'CONTINENTAL',
    competitionName: 'UEFA Conference League',
    stageLabel: 'Semifinal',
  }, career, makeSeededRng(951));
  const initialLore = {
    origin: 'Brasília, Brasil', personality: 'Criativo', ambition: 'Crescer no futebol',
    summary: 'Início da trajetória.', chapters: [], openThreads: [], lastUpdatedMatch: 0, generatedByAI: false,
  };
  const lore = buildProceduralCareerChapter(career, finalMatch, initialLore);
  const chapter = lore.chapters.at(-1)!;
  assert.equal(chapter.sections?.[0]?.heading, 'A campanha continental');
  assert.match(chapter.sections?.[0]?.body ?? '', /UEFA Conference League/);
  assert.ok(chapter.sections && chapter.sections.length >= 3);
});


test('career chapter sections never repeat the same paragraph between match overview and key moments', () => {
  const { career, match } = setup('ATA');
  const finalMatch = {
    ...match, minute: 90, homeGoals: 0, awayGoals: 2, playerRating: 7.2, minutesPlayed: 90,
    events: [
      ...match.events,
      { id: 'goal-nice-24', minute: 24, type: 'GOAL' as const, team: 'AWAY' as const, text: 'Guilherme Costa marcou para o Nice.', scorerName: 'Guilherme Costa' },
      { id: 'goal-nice-30', minute: 30, type: 'GOAL' as const, team: 'AWAY' as const, text: 'Matheus Carvalho marcou para o Nice.', scorerName: 'Matheus Carvalho' },
    ],
    tacticalLog: [],
  };
  const lore = { origin: '', personality: '', ambition: '', summary: '', chapters: [], openThreads: [], lastUpdatedMatch: 0, generatedByAI: false };
  const updated = buildProceduralCareerChapter({ ...career, careerMatches: 3, season: 4, age: 20 }, finalMatch, lore, undefined, makeSeededRng(42));
  const chapter = updated.chapters.at(-1)!;
  const overview = chapter.sections?.[0]?.body ?? '';
  const moments = chapter.sections?.find((section) => section.heading === 'Momentos decisivos')?.body ?? '';
  assert.doesNotMatch(overview, /Guilherme Costa marcou/);
  assert.match(moments, /Guilherme Costa marcou/);
  assert.equal(chapter.sections?.filter((section) => section.body.includes('Guilherme Costa marcou')).length, 1);
});
