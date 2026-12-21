import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMatchdayCondition,
  calculateMatchEnergyCost,
  recoverEnergyBetweenMatches,
  calculateTeamChemistryAfterMatch,
  getLiveMatchConditionRollBonus,
  getMatchConditionProfile,
  getLateMatchStaminaModifier,
  getTeamworkRollAdjustment,
  recoverTeamChemistryForNewSeason,
  resetTeamChemistryForTransfer,
} from './classicFootball';

const neutralRandom = () => 0.5;

test('matchday arrows reflect physical readiness, morale, recent ratings and form', () => {
  const excellent = calculateMatchdayCondition({
    energy: 100,
    morale: 100,
    recentRatings: [{ id: 'a', label: 'A', competitionName: 'Liga', rating: 9.5, redCard: false, goals: 2, assists: 1 }],
    recentForm: ['V', 'V', 'V'],
  }, neutralRandom);
  const poor = calculateMatchdayCondition({
    energy: 10,
    morale: 12,
    recentRatings: [{ id: 'b', label: 'B', competitionName: 'Liga', rating: 4.2, redCard: false, goals: 0, assists: 0 }],
    recentForm: ['D', 'D', 'D'],
  }, neutralRandom);
  assert.equal(excellent, 'VERY_GOOD');
  assert.equal(poor, 'VERY_POOR');
});

test('matchday condition modifier is temporary and bounded to the strongest arrows', () => {
  assert.equal(getLiveMatchConditionRollBonus({ preMatchCondition: 'VERY_GOOD' }), 1);
  assert.equal(getLiveMatchConditionRollBonus({ preMatchCondition: 'GOOD' }), 0);
  assert.equal(getLiveMatchConditionRollBonus({ preMatchCondition: 'NORMAL' }), 0);
  assert.equal(getLiveMatchConditionRollBonus({ preMatchCondition: 'POOR' }), 0);
  assert.equal(getLiveMatchConditionRollBonus({ preMatchCondition: 'VERY_POOR' }), -1);
  assert.equal(getMatchConditionProfile(undefined).condition, 'NORMAL');
});

test('teamwork improves coordinated action checks only when familiarity is high', () => {
  assert.equal(getTeamworkRollAdjustment('wall-pass', 90), -1);
  assert.equal(getTeamworkRollAdjustment('offer-support', 20), 1);
  assert.equal(getTeamworkRollAdjustment('finish', 90), 0);
  assert.equal(getTeamworkRollAdjustment('wall-pass', 55), 0);
});

test('team chemistry grows gradually with continuity and collective performance', () => {
  const match = {
    minutesPlayed: 90,
    playerRating: 8.0,
    playerAssists: 1,
    playerKeyPlays: 4,
    playerRedCard: false,
  };
  assert.equal(calculateTeamChemistryAfterMatch(52, match, 'V'), 53);
  assert.ok(calculateTeamChemistryAfterMatch(99, match, 'V') <= 100);
  assert.ok(calculateTeamChemistryAfterMatch(52, { ...match, minutesPlayed: 0, playerRating: 4.8, playerAssists: 0, playerKeyPlays: 0 }, 'D') < 52);
});

test('team chemistry partially resets on transfer and recovers through a new season', () => {
  assert.equal(resetTeamChemistryForTransfer(100), 58);
  assert.equal(resetTeamChemistryForTransfer(52), 49);
  assert.equal(recoverTeamChemistryForNewSeason(70), 72);
  assert.equal(recoverTeamChemistryForNewSeason(100), 100);
});


test('energy recovers automatically according to calendar rest without requiring a bench appearance', () => {
  assert.equal(recoverEnergyBetweenMatches(72, 0), 72);
  assert.equal(recoverEnergyBetweenMatches(72, 3), 78);
  assert.equal(recoverEnergyBetweenMatches(72, 7), 86);
  assert.equal(recoverEnergyBetweenMatches(94, 7), 100);
  assert.equal(calculateMatchEnergyCost(90), 14);
  assert.equal(calculateMatchEnergyCost(45), 7);
  assert.equal(calculateMatchEnergyCost(0), 0);
});


test('neutral stamina preserves the original energy rules while resistance changes fatigue and recovery', () => {
  assert.equal(recoverEnergyBetweenMatches(72, 3, 60), 78);
  assert.equal(calculateMatchEnergyCost(90, 60), 14);
  assert.equal(calculateMatchEnergyCost(45, 60), 7);
  assert.ok(calculateMatchEnergyCost(90, 90) < calculateMatchEnergyCost(90, 30));
  assert.ok(recoverEnergyBetweenMatches(50, 3, 90) > recoverEnergyBetweenMatches(50, 3, 30));
});

test('stamina affects only late-match execution and remains neutral at the 60 baseline', () => {
  assert.equal(getLateMatchStaminaModifier(60, 90), 0);
  assert.equal(getLateMatchStaminaModifier(90, 55), 0);
  assert.ok(getLateMatchStaminaModifier(90, 90) > 0);
  assert.ok(getLateMatchStaminaModifier(30, 90) < 0);
});
