import test from 'node:test';
import assert from 'node:assert/strict';
import type { PlayerStats, Position } from './types';
import {
  calculateSpecialSkillPointsEarned,
  getInitialSpecialSkills,
  getSpecialSkillsForPosition,
  getSpecialSkillRollAdjustment,
  learnCareerSpecialSkill,
  normalizeSpecialSkillState,
} from './specialSkills';
import type { CareerState, SpecialSkillId } from './types';

const strongForwardStats: PlayerStats = {
  attacking: 86,
  creativity: 84,
  defending: 48,
  technical: 88,
  tactical: 79,
};

function minimalCareer(position: Position = 'ATA'): CareerState {
  return {
    id: 'skills-test', playerName: 'Teste', nationality: 'Brasil', naturalidade: 'Brasil',
    kitNumber: 9, preferredFoot: 'Destro', height: 184, birthDate: '01 JAN 2000',
    position, archetype: 'COPEIRO', age: 26, season: 1, round: 1, clubId: 'fiorentina',
    weeklySalary: 1000, contractYearsLeft: 2, balance: 0, energy: 100, morale: 80,
    fanTrust: 50, coachTrust: 50, selecaoCaps: 0, selecaoGoals: 0,
    stats: strongForwardStats, xp: 0, seasonMatches: 0, seasonMinutesPlayed: 0,
    seasonGoals: 0, seasonAssists: 0, seasonCleanSheets: 0, seasonRatingSum: 0,
    seasonAttacking: { goals: 0, shotsTotal: 0, shotsOnTarget: 0, shotsOffTarget: 0, expectedGoals: 0, dribbleAttempts: 0, dribblesCompleted: 0, touchesInBox: 0 },
    seasonCreativity: { keyPasses: 0, assists: 0, expectedAssists: 0, passesAttempted: 0, passesCompleted: 0, progressivePasses: 0, crossesAndThroughBalls: 0 },
    seasonDefending: { tacklesWon: 0, interceptions: 0, clearances: 0, aerialDuelsWon: 0, blocksAndRecoveries: 0, duelsWon: 0, duelsTotal: 0 },
    careerMatches: 0, careerMinutesPlayed: 0, careerGoals: 0, careerAssists: 0, careerCleanSheets: 0, careerRatingSum: 0,
    careerAttacking: { goals: 0, shotsTotal: 0, shotsOnTarget: 0, shotsOffTarget: 0, expectedGoals: 0, dribbleAttempts: 0, dribblesCompleted: 0, touchesInBox: 0 },
    careerCreativity: { keyPasses: 0, assists: 0, expectedAssists: 0, passesAttempted: 0, passesCompleted: 0, progressivePasses: 0, crossesAndThroughBalls: 0 },
    careerDefending: { tacklesWon: 0, interceptions: 0, clearances: 0, aerialDuelsWon: 0, blocksAndRecoveries: 0, duelsWon: 0, duelsTotal: 0 },
    knockoutGoals: 0, motmCount: 0, recentForm: [], fixtures: [], standings: [],
    cupEliminated: false, cupStage: 1, continentalQualified: false, continentalEliminated: false,
    continentalStage: 1, trophies: [], history: [], offers: [], news: [], retired: false,
  };
}

test('each position only receives compatible PES-inspired special skills', () => {
  const expected: Record<Position, string[]> = {
    ATA: ['DRIBBLING', 'TACTICAL_DRIBBLING', 'POSITIONING', 'REACTION', 'PLAYMAKING', 'PASSING', 'SCORING', 'ONE_ON_ONE_SCORING', 'POST_PLAYER', 'LINES', 'MIDDLE_SHOOTING', 'PENALTIES', 'ONE_TOUCH_PASS', 'OUTSIDE'],
    MEI: ['DRIBBLING', 'TACTICAL_DRIBBLING', 'POSITIONING', 'REACTION', 'PLAYMAKING', 'PASSING', 'SCORING', 'ONE_ON_ONE_SCORING', 'LINES', 'MIDDLE_SHOOTING', 'PENALTIES', 'ONE_TOUCH_PASS', 'OUTSIDE'],
    VOL: ['DRIBBLING', 'TACTICAL_DRIBBLING', 'POSITIONING', 'REACTION', 'PLAYMAKING', 'PASSING', 'MIDDLE_SHOOTING', 'PENALTIES', 'ONE_TOUCH_PASS', 'OUTSIDE', 'MARKING', 'SLIDING', 'COVERING', 'D_LINE_CONTROL'],
    ZAG: ['POSITIONING', 'REACTION', 'PLAYMAKING', 'PASSING', 'PENALTIES', 'ONE_TOUCH_PASS', 'OUTSIDE', 'MARKING', 'SLIDING', 'COVERING', 'D_LINE_CONTROL'],
    GOL: ['POSITIONING', 'REACTION', 'PASSING', 'COVERING', 'ONE_ON_ONE_STOPPER'],
  };
  for (const position of Object.keys(expected) as Position[]) {
    assert.deepEqual(
      getSpecialSkillsForPosition(position).map((skill) => skill.id),
      expected[position],
    );
  }
});

test('new players receive two different signature skills compatible with their position', () => {
  const skills = getInitialSpecialSkills('ATA', strongForwardStats, 184);
  assert.equal(skills.length, 2);
  assert.equal(new Set(skills).size, 2);
  assert.ok(!skills.includes('PENALTIES'), 'penalty expertise is chosen deliberately, not auto-assigned');
  assert.ok(skills.every((id) => getSpecialSkillsForPosition('ATA').some((skill) => skill.id === id)));
  assert.deepEqual(skills, getInitialSpecialSkills('ATA', strongForwardStats, 184), 'assignment is deterministic');
});

test('an old save receives signature skills and one point for every two approved training cycles', () => {
  const migrated = normalizeSpecialSkillState(undefined, undefined, 'ATA', strongForwardStats, 184, 5);
  assert.equal(migrated.specialSkills.length, 2);
  assert.equal(migrated.specialSkillPoints, 2);
});

test('one special ability lowers only matching actions and abilities do not stack', () => {
  const context = { opponentGoalDistanceMeters: 12, lane: 'CENTRE' as const };
  assert.equal(getSpecialSkillRollAdjustment(['DRIBBLING'], 'dribble', context), -1);
  assert.equal(getSpecialSkillRollAdjustment(['DRIBBLING'], 'through-pass', context), 0);
  assert.equal(getSpecialSkillRollAdjustment(['SCORING', 'ONE_ON_ONE_SCORING'], 'finish', context), -1);
  assert.equal(getSpecialSkillRollAdjustment(['ONE_ON_ONE_SCORING'], 'finish', { ...context, opponentGoalDistanceMeters: 22 }), 0);
  assert.equal(getSpecialSkillRollAdjustment(['OUTSIDE'], 'cross', context), 0);
  assert.equal(getSpecialSkillRollAdjustment(['OUTSIDE'], 'cross', { ...context, lane: 'RIGHT' }), -1);
});

test('a player can learn a compatible skill by spending one point', () => {
  const career = { ...minimalCareer(), specialSkills: ['SCORING'] as SpecialSkillId[], specialSkillPoints: 1 };
  const learned = learnCareerSpecialSkill(career, 'PLAYMAKING');
  assert.notEqual(learned, career);
  assert.deepEqual(learned.specialSkills, ['SCORING', 'PLAYMAKING']);
  assert.equal(learned.specialSkillPoints, 0);
  assert.equal(learnCareerSpecialSkill(learned, 'DRIBBLING'), learned, 'cannot learn without a point');
  assert.equal(learnCareerSpecialSkill(learned, 'MARKING'), learned, 'incompatible role abilities cannot be learned');
});

test('special skill points are awarded once per pair of approved training cycles', () => {
  assert.equal(calculateSpecialSkillPointsEarned(0, 1), 0);
  assert.equal(calculateSpecialSkillPointsEarned(1, 2), 1);
  assert.equal(calculateSpecialSkillPointsEarned(2, 3), 0);
  assert.equal(calculateSpecialSkillPointsEarned(3, 4), 1);
  assert.equal(calculateSpecialSkillPointsEarned(4, 4), 0);
});
