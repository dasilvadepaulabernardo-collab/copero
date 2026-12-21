import test from 'node:test';
import assert from 'node:assert/strict';
import {
  commitMatchResult,
  createInitialCareer,
  createMatchSession,
  getNextPlayableFixture,
} from './engine';
import { getTrainingFociForPosition, getTrainingRoleProgress, normalizeTrainingState, startTrainingFocus, TRAINING_FOCI, TRAINING_MATCHES_PER_CYCLE } from './training';
import type { LiveMatchState } from './types';

function makeTrainingMatch(career: ReturnType<typeof createInitialCareer>, index: number, excellent: boolean): LiveMatchState {
  const fixture = getNextPlayableFixture(career);
  assert.ok(fixture, 'fixture must exist');
  const session = createMatchSession(career, fixture, () => 0.5);
  const value = excellent ? 5 : 0;
  return {
    ...session,
    minute: 90,
    finished: true,
    minutesPlayed: 90,
    playerMinutesTarget: 90,
    playerRating: excellent ? 8.4 : 6.2,
    playerAttacking: {
      ...session.playerAttacking,
      goals: excellent ? 1 : 0,
      shotsTotal: value,
      shotsOnTarget: value,
      expectedGoals: excellent ? 1.1 : 0,
      dribbleAttempts: value,
      dribblesCompleted: value,
      touchesInBox: value + 2,
    },
    playerCreativity: {
      ...session.playerCreativity,
      keyPasses: value,
      assists: excellent ? 1 : 0,
      expectedAssists: excellent ? 0.5 : 0,
      passesAttempted: 30,
      passesCompleted: excellent ? 27 : 15,
      progressivePasses: value,
      crossesAndThroughBalls: value,
    },
    playerDefending: {
      ...session.playerDefending,
      tacklesWon: value,
      interceptions: value,
      clearances: value,
      aerialDuelsWon: value,
      blocksAndRecoveries: value,
      duelsWon: excellent ? 8 : 0,
      duelsTotal: excellent ? 10 : 0,
    },
    xpEarned: index,
  };
}

test('a three-match finisher cycle applies targeted attribute rewards when completed', () => {
  let career = createInitialCareer(
    { playerName: 'Treino Teste', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  const initialAttacking = career.stats.attacking;
  const initialTechnical = career.stats.technical;
  career = startTrainingFocus(career, 'FINISHER');
  assert.equal(career.training?.activeFocusId, 'FINISHER');

  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    const match = makeTrainingMatch(career, index, true);
    career = commitMatchResult(career, match, () => 0.5).nextState;
  }

  assert.equal(career.training?.activeFocusId, null);
  assert.equal(career.training?.lastResult?.completed, true);
  assert.equal(career.training?.lastResult?.grade, 'EXCELLENT');
  assert.equal(career.training?.lastResult?.specialSkillPointsEarned, 1);
  assert.equal(career.specialSkillPoints, 1, 'one approved three-match cycle must grant one skill point immediately');
  assert.equal(career.stats.attacking, Math.min(100, initialAttacking + 1));
  assert.equal(career.stats.technical, Math.min(100, initialTechnical + 0.3));
});

test('a missed training cycle does not grant attributes and allows another focus', () => {
  let career = createInitialCareer(
    { playerName: 'Treino Incompleto', position: 'MEI', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  const initialStats = { ...career.stats };
  career = startTrainingFocus(career, 'PLAYMAKER');

  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    career = commitMatchResult(career, makeTrainingMatch(career, index, false), () => 0.5).nextState;
  }

  assert.equal(career.training?.activeFocusId, null);
  assert.equal(career.training?.lastResult?.completed, false);
  assert.equal(career.training?.lastResult?.grade, 'REPEAT');
  assert.equal(career.training?.lastResult?.specialSkillPointsEarned, 0);
  assert.equal(career.specialSkillPoints, 0, 'a failed cycle must not grant a skill point');
  assert.deepEqual(career.stats, initialStats);
  const restarted = startTrainingFocus(career, 'TACTICIAN');
  assert.equal(restarted.training?.activeFocusId, 'TACTICIAN');
});

test('training state migration adds safe defaults to older career saves', () => {
  const normalized = normalizeTrainingState(undefined);
  assert.equal(normalized.activeFocusId, null);
  assert.equal(normalized.matchesInCycle, 0);
  assert.equal(normalized.completedCycles, 0);
});

test('goalkeeper training uses saves and goalkeeper metrics to reward defensive and tactical attributes', () => {
  let career = createInitialCareer(
    { playerName: 'Goleiro Treino', position: 'GOL', archetype: 'MURALHA', startingClubId: 'flamengo' },
    () => 0.5
  );
  const initialDefending = career.stats.defending;
  const initialTactical = career.stats.tactical;
  career = startTrainingFocus(career, 'SHOT_STOPPER');

  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    const match = makeTrainingMatch(career, index, true);
    match.playerGoalkeeping = {
      ...match.playerGoalkeeping,
      saves: 4,
      expectedGoalsOnTarget: 2,
      goalsConceded: 0,
      highClaims: 1,
      punches: 1,
    };
    match.homeGoals = match.playerIsHome ? 2 : 0;
    match.awayGoals = match.playerIsHome ? 0 : 2;
    career = commitMatchResult(career, match, () => 0.5).nextState;
  }

  assert.equal(career.training?.lastResult?.completed, true);
  assert.equal(career.stats.defending, Math.min(100, initialDefending + 1));
  assert.equal(career.stats.tactical, Math.min(100, initialTactical + 0.3));
});


test('training menu offers only FC-style roles for the five positions Copero supports', () => {
  assert.deepEqual(getTrainingFociForPosition('GOL').map((role) => role.name), [
    'Goleiro', 'Goleiro-líbero', 'Goleiro-linha',
  ]);
  assert.deepEqual(getTrainingFociForPosition('ZAG').map((role) => role.name), [
    'Defesa', 'Marcador', 'Sai jogando', 'Zagueiro Aberto',
  ]);
  assert.deepEqual(getTrainingFociForPosition('VOL').map((role) => role.name), [
    'Contenção', 'Zaga', 'Armador recuado', 'Volante Oportunista',
  ]);
  assert.deepEqual(getTrainingFociForPosition('MEI').map((role) => role.name), [
    'Armador', 'Meia pelas pontas', 'Atacante sombra', 'Camisa 10 clássico',
  ]);
  assert.deepEqual(getTrainingFociForPosition('ATA').map((role) => role.name), [
    'Centroavante', 'Oportunista', 'Falso 9', 'Pivô',
  ]);
});

test('a false-nine training cycle improves creativity and tactical attributes', () => {
  let career = createInitialCareer(
    { playerName: 'Falso Nove', position: 'ATA', archetype: 'MAESTRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  const initialCreativity = career.stats.creativity;
  const initialTactical = career.stats.tactical;
  career = startTrainingFocus(career, 'ATA_FALSO_9');
  assert.equal(career.training?.activeFocusId, 'ATA_FALSO_9');

  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    career = commitMatchResult(career, makeTrainingMatch(career, index, true), () => 0.5).nextState;
  }

  assert.equal(career.training?.lastResult?.completed, true);
  assert.equal(career.stats.creativity, Math.min(100, initialCreativity + 1));
  assert.equal(career.stats.tactical, Math.min(100, initialTactical + 0.3));
});

test('a role from another position cannot be selected', () => {
  const career = createInitialCareer(
    { playerName: 'Atacante', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  const unchanged = startTrainingFocus(career, 'GOL_LIBERO');
  assert.equal(unchanged, career);
  assert.equal(unchanged.training?.activeFocusId ?? null, null);
});


test('every current tactical role has a role-specific Role++ training cap', () => {
  const expectedCaps: Record<string, number> = {
    GOL_GOLEIRO: 4, GOL_LIBERO: 6, GOL_LINHA: 5,
    ZAG_DEFESA: 4, ZAG_MARCADOR: 5, ZAG_SAI_JOGANDO: 6, ZAG_ABERTO: 5,
    VOL_CONTENCAO: 4, VOL_ZAGA: 5, VOL_ARMADOR_RECUADO: 6, VOL_OPORTUNISTA: 5,
    MEI_ARMADOR: 6, MEI_PELAS_PONTAS: 5, MEI_ATACANTE_SOMBRA: 5, MEI_CAMISA_10: 6,
    ATA_CENTROAVANTE: 4, ATA_OPORTUNISTA: 5, ATA_FALSO_9: 6, ATA_PIVO: 5,
  };

  assert.equal(TRAINING_FOCI.length, 19);
  for (const focus of TRAINING_FOCI) {
    assert.equal(focus.rolePlusPlusAt, expectedCaps[focus.id], `${focus.name} should have its intended Role++ cap`);
    assert.equal(focus.rolePlusAt, expectedCaps[focus.id] - 2, `${focus.name} should reach Role+ two cycles before Role++`);
  }
});

test('attacking role familiarity advances Base → Role+ → Role++ and then stops', () => {
  const focusId = 'ATA_CENTROAVANTE';
  const base = getTrainingRoleProgress(focusId, 1);
  assert.equal(base.label, 'Base');
  assert.equal(base.maxCompletions, 4);
  assert.equal(base.cyclesToNextMilestone, 1);
  assert.equal(base.nextMilestone, 'Role+');

  const rolePlus = getTrainingRoleProgress(focusId, 2);
  assert.equal(rolePlus.label, 'Role+');
  assert.equal(rolePlus.cyclesToNextMilestone, 2);
  assert.equal(rolePlus.nextMilestone, 'Role++');

  const rolePlusPlus = getTrainingRoleProgress(focusId, 4);
  assert.equal(rolePlusPlus.label, 'Role++');
  assert.equal(rolePlusPlus.isMaxed, true);
  assert.equal(rolePlusPlus.progressPercent, 100);
  assert.equal(rolePlusPlus.nextMilestone, null);
});

test('a player cannot start another cycle after a role reaches Role++', () => {
  const career = createInitialCareer(
    { playerName: 'Centroavante Máximo', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  const masteredCareer = {
    ...career,
    training: {
      ...normalizeTrainingState(career.training),
      completionsByFocus: { ATA_CENTROAVANTE: 4 },
    },
  };

  const result = startTrainingFocus(masteredCareer, 'ATA_CENTROAVANTE');
  assert.equal(result, masteredCareer);
  assert.equal(result.training?.activeFocusId ?? null, null);
});

test('failed cycles do not advance role familiarity or consume the role cap', () => {
  let career = createInitialCareer(
    { playerName: 'Treino Reprovado', position: 'ATA', archetype: 'ARTILHEIRO', startingClubId: 'flamengo' },
    () => 0.5
  );
  career = startTrainingFocus(career, 'ATA_CENTROAVANTE');
  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    career = commitMatchResult(career, makeTrainingMatch(career, index, false), () => 0.5).nextState;
  }
  assert.equal(career.training?.completionsByFocus.ATA_CENTROAVANTE ?? 0, 0);
  assert.equal(getTrainingRoleProgress('ATA_CENTROAVANTE', career.training?.completionsByFocus.ATA_CENTROAVANTE ?? 0).label, 'Base');
  assert.equal(startTrainingFocus(career, 'ATA_CENTROAVANTE').training?.activeFocusId, 'ATA_CENTROAVANTE');
});


test('physically demanding tactical training develops resistance as its secondary attribute', () => {
  let career = createInitialCareer(
    { playerName: 'Zagueiro Resistente', position: 'ZAG', archetype: 'MURALHA', startingClubId: 'flamengo' },
    () => 0.5
  );
  const initialStamina = career.stats.stamina;
  const focus = TRAINING_FOCI.find((entry) => entry.id === 'ZAG_MARCADOR');
  assert.equal(focus?.secondaryAttribute, 'stamina');
  career = startTrainingFocus(career, 'ZAG_MARCADOR');

  for (let index = 0; index < TRAINING_MATCHES_PER_CYCLE; index += 1) {
    career = commitMatchResult(career, makeTrainingMatch(career, index, true), () => 0.5).nextState;
  }

  assert.ok(career.stats.stamina > initialStamina);
});
