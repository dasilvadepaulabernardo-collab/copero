import { getManagerSelectionScore } from './managerSelection';
import {
  CLUBS,
  CONTINENTAL_RIVALS,
  getClubById,
  getClubsByLeague,
  getLeagueMeta,
  getDivisionName,
} from './clubs';
import { normalizePlayerAttributes } from './playerAttributes';
import {
  Archetype,
  AttackingMetrics,
  CareerNews,
  CareerState,
  Club,
  ClubStint,
  CreativityMetrics,
  DecisionMoment,
  DecisionOption,
  DecisionOutcome,
  DecisionRollOutcome,
  DefendingMetrics,
  GoalkeepingMetrics,
  Fixture,
  LeagueId,
  LeagueRow,
  LiveMatchState,
  MatchEvent,
  MatchSpatialAction,
  MatchSubstitution,
  MatchRatingEntry,
  MatchRatingFactors,
  PlayerStats,
  Position,
  PreferredFoot,
  RatingContribution,
  RatingImpactBreakdown,
  SeasonRecord,
  TransferOffer,
  Trophy,
  TacticalMatchLogEntry,
  WorldTransferRecord,
} from './types';
import { roll2d6, shouldTriggerRealtimeDecision } from './matchMechanics';
import { buildProceduralDecisionMoment, createProceduralDecisionRng } from './proceduralMatchEngine';
import { generateDecisionOutcomeNarration } from './decisionNarration';
import { cryptoRandom } from './rng';
import { getTeamAttackingDirection, getTeamAttackingThirdX } from './tacticalPositioning';
import { applyTrainingMatch, createInitialTrainingState, normalizeTrainingState } from './training';
import { PLAYER_ORIGINS } from './playerOrigins';
import { calculateSpecialSkillPointsEarned, getInitialSpecialSkills, hasSpecialSkill, learnCareerSpecialSkill, normalizeSpecialSkillState } from './specialSkills';
import {
  calculateMatchdayCondition,
  calculateMatchEnergyCost,
  calculateTeamChemistryAfterMatch,
  recoverEnergyBetweenMatches,
  getMatchConditionProfile,
  recoverTeamChemistryForNewSeason,
  resetTeamChemistryForTransfer,
} from './classicFootball';
import { estimateWeeklySalaryBRL, getCurrentSquadPlayers, getSquadPositionBenchmark, getSquadRoleProjection, simulateWorldPlayerOffseason, simulateWorldTransferWindow, type WorldPlayer } from './worldFootball';

export const STORAGE_KEY = 'copeiro_career_save_v1';
export const COMPACT_SEASON_MANUAL_MATCH_TARGET = 5;

// Internal position weights used only for AI team balance & market matching
// The player attribute pillars (Attacking, Creativity and Defending) make up
// 80% of positional player level. Technical and Tactical remain supporting
// attributes rather than competing equally with the three deeply measured pillars.
const POSITION_WEIGHTS: Record<Position, Record<keyof PlayerStats, number>> = {
  ATA: { attacking: 0.44, creativity: 0.23, defending: 0.13, technical: 0.12, tactical: 0.08, stamina: 0 },
  MEI: { attacking: 0.22, creativity: 0.40, defending: 0.18, technical: 0.12, tactical: 0.08, stamina: 0 },
  VOL: { attacking: 0.16, creativity: 0.26, defending: 0.38, technical: 0.12, tactical: 0.08, stamina: 0 },
  ZAG: { attacking: 0.08, creativity: 0.17, defending: 0.55, technical: 0.12, tactical: 0.08, stamina: 0 },
  GOL: { attacking: 0.04, creativity: 0.10, defending: 0.66, technical: 0.12, tactical: 0.08, stamina: 0 },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Match momentum is stored as one signed value per minute:
 * positive = HOME is attacking/pressing, negative = AWAY is attacking/pressing,
 * zero = neutral. A single scalar makes simultaneous pressure impossible.
 */
function calculateExclusiveMomentumValue(
  ballX: number,
  homeShare: number,
  currentEvents: MatchEvent[],
  minute: number,
): number {
  const attackingEvent = [...currentEvents].reverse().find(
    (event) =>
      event.team !== 'NEUTRAL' &&
      (event.type === 'GOAL' || event.type === 'CHANCE' || event.type === 'SAVE')
  );

  if (attackingEvent) {
    const intensity =
      attackingEvent.type === 'GOAL'
        ? 100
        : attackingEvent.type === 'CHANCE'
          ? 76
          : 68;
    return attackingEvent.team === 'HOME' ? intensity : -intensity;
  }

  const territorialLean = ballX - 50;
  if (Math.abs(territorialLean) < 6) return 0;

  // The team attacking toward the right changes after halftime; momentum
  // remains signed by HOME/AWAY, not by the physical side of the pitch.
  const homeAttackingDirection = getTeamAttackingDirection(true, minute);
  const attackingSide = Math.sign(territorialLean) === homeAttackingDirection ? 'HOME' : 'AWAY';
  const possessionShare = attackingSide === 'HOME' ? homeShare : 1 - homeShare;
  const intensity = clamp(
    Math.round(22 + Math.abs(territorialLean) * 1.2 + (possessionShare - 0.5) * 26),
    18,
    72
  );

  return attackingSide === 'HOME' ? intensity : -intensity;
}

function writeExclusiveMomentumInterval(
  previous: number[],
  fromMinute: number,
  toMinute: number,
  signedMomentum: number
): number[] {
  const timeline = previous.slice(0, 90);
  const startIndex = clamp(Math.floor(fromMinute), 0, 89);
  const endIndex = clamp(Math.ceil(toMinute), startIndex + 1, 90);
  const safeMomentum = clamp(Math.round(signedMomentum), -100, 100);

  // Fill any gaps from legacy/partially populated match states as neutral.
  while (timeline.length < startIndex) timeline.push(0);
  for (let index = startIndex; index < endIndex; index += 1) {
    timeline[index] = safeMomentum;
  }
  return timeline;
}

function overwriteCurrentMomentumMinute(
  previous: number[],
  minute: number,
  signedMomentum: number
): number[] {
  const timeline = previous.slice(0, 90);
  const index = clamp(Math.ceil(minute) - 1, 0, 89);
  while (timeline.length <= index) timeline.push(0);
  timeline[index] = clamp(Math.round(signedMomentum), -100, 100);
  return timeline;
}

function getDecisionAttackingSideSign(
  playerIsHome: boolean,
  options: DecisionOption[],
  selectedOption?: DecisionOption
): 1 | -1 {
  const isDefensiveOption = (option: DecisionOption) =>
    option.rewardType === 'SAVE_GOAL' || option.statKey === 'defending';
  const defensiveCount = options.filter(isDefensiveOption).length;
  const isDefensiveMoment = selectedOption
    ? isDefensiveOption(selectedOption)
    : defensiveCount > options.length / 2;
  const playerSideSign = playerIsHome ? 1 : -1;
  return isDefensiveMoment ? (playerSideSign === 1 ? -1 : 1) : playerSideSign;
}

export interface AttributeColorTier {
  tier: 'purple' | 'cyan' | 'green' | 'yellow' | 'gray';
  label: string;
  bg: string;
  text: string;
  barBg: string;
}

export function getAttributeColorTier(value: number): AttributeColorTier {
  if (value >= 90) {
    return {
      tier: 'purple',
      label: 'Roxo',
      bg: '#7C3AED',
      text: '#FFFFFF',
      barBg: '#8B5CF6',
    };
  }
  if (value >= 80) {
    return {
      tier: 'cyan',
      label: 'Ciano',
      bg: '#06B6D4',
      text: '#081016',
      barBg: '#06B6D4',
    };
  }
  if (value >= 70) {
    return {
      tier: 'green',
      label: 'Verde claro',
      bg: '#22C55E',
      text: '#081016',
      barBg: '#22C55E',
    };
  }
  if (value >= 60) {
    return {
      tier: 'yellow',
      label: 'Amarelo',
      bg: '#DF9C00',
      text: '#081016',
      barBg: '#DF9C00',
    };
  }
  return {
    tier: 'gray',
    label: 'Cinza',
    bg: '#94A3B8',
    text: '#081016',
    barBg: '#94A3B8',
  };
}

function buildInitialClubStint(
  club: Club,
  season: number,
  age: number,
  idSuffix = 'init'
): ClubStint {
  return {
    id: `stint-${club.id}-s${season}-${idSuffix}`,
    clubId: club.id,
    clubName: club.name,
    leagueName: getDivisionName(club.leagueId, club.division),
    startSeason: season,
    endSeason: season,
    startAge: age,
    endAge: age,
    matches: 0,
    minutesPlayed: 0,
    goals: 0,
    assists: 0,
    ratingSum: 0,
    trophies: [],
    isCurrent: true,
  };
}

export function getChronologicalTrajectory(state: CareerState): ClubStint[] {
  if (state.clubStints && state.clubStints.length > 0) {
    return state.clubStints.map((stint, index, arr) => ({
      ...stint,
      isCurrent: !state.retired && index === arr.length - 1,
    }));
  }

  const chronologicalHistory = [...state.history].reverse();
  const stints: ClubStint[] = [];

  for (const rec of chronologicalHistory) {
    const club = getClubById(rec.clubId);
    const prev = stints[stints.length - 1];
    if (prev && prev.clubId === rec.clubId) {
      prev.endSeason = Math.max(prev.endSeason, rec.season);
      prev.endAge = Math.max(prev.endAge, rec.age);
      prev.matches += rec.matches;
      prev.minutesPlayed += rec.minutesPlayed ?? 0;
      prev.goals += rec.goals;
      prev.assists += rec.assists;
      prev.ratingSum = Number((prev.ratingSum + rec.avgRating * rec.matches).toFixed(2));
      for (const trophy of rec.trophiesWon) {
        if (!prev.trophies.includes(trophy)) {
          prev.trophies.push(trophy);
        }
      }
    } else {
      stints.push({
        id: `stint-${rec.clubId}-s${rec.season}-${stints.length}`,
        clubId: rec.clubId,
        clubName: club.name,
        leagueName: getDivisionName(club.leagueId, club.division),
        startSeason: rec.season,
        endSeason: rec.season,
        startAge: rec.age,
        endAge: rec.age,
        matches: rec.matches,
        minutesPlayed: rec.minutesPlayed ?? 0,
        goals: rec.goals,
        assists: rec.assists,
        ratingSum: Number((rec.avgRating * rec.matches).toFixed(2)),
        trophies: [...rec.trophiesWon],
        isCurrent: false,
      });
    }
  }

  const currentClub = getClubById(state.clubId);
  const currentSeasonTrophies = state.trophies
    .filter((t) => t.season === state.season)
    .map((t) => t.name);
  const last = stints[stints.length - 1];

  if (last && last.clubId === state.clubId && !state.retired) {
    last.endSeason = Math.max(last.endSeason, state.season);
    last.endAge = Math.max(last.endAge, state.age);
    last.matches += state.seasonMatches;
    last.minutesPlayed += state.seasonMinutesPlayed ?? 0;
    last.goals += state.seasonGoals;
    last.assists += state.seasonAssists;
    last.ratingSum = Number((last.ratingSum + state.seasonRatingSum).toFixed(2));
    for (const trophy of currentSeasonTrophies) {
      if (!last.trophies.includes(trophy)) {
        last.trophies.push(trophy);
      }
    }
    last.isCurrent = true;
  } else if (!state.retired || stints.length === 0) {
    stints.push({
      id: `stint-${currentClub.id}-s${state.season}-cur`,
      clubId: currentClub.id,
      clubName: currentClub.name,
      leagueName: getDivisionName(currentClub.leagueId, currentClub.division),
      startSeason: state.season,
      endSeason: state.season,
      startAge: state.age,
      endAge: state.age,
      matches: state.seasonMatches,
      minutesPlayed: state.seasonMinutesPlayed ?? 0,
      goals: state.seasonGoals,
      assists: state.seasonAssists,
      ratingSum: state.seasonRatingSum,
      trophies: currentSeasonTrophies,
      isCurrent: !state.retired,
    });
  }

  return stints;
}

/**
 * Prevents a player who has just changed clubs from immediately opening another
 * transfer negotiation. The first club of a career is not subject to this rule;
 * a later club move becomes available again after the next season begins.
 */
export function isTransferLockedByRecentMove(state: CareerState): boolean {
  if (state.contractDecisionRequired) return false;
  const trajectory = getChronologicalTrajectory(state);
  if (trajectory.length <= 1) return false;
  const currentStint = trajectory[trajectory.length - 1];
  return state.season <= currentStint.startSeason;
}

export function emptyAttackingMetrics(): AttackingMetrics {
  return {
    goals: 0,
    shotsTotal: 0,
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    expectedGoals: 0,
    dribbleAttempts: 0,
    dribblesCompleted: 0,
    touchesInBox: 0,
  };
}

export function mergeAttackingMetrics(
  a: AttackingMetrics,
  b: AttackingMetrics
): AttackingMetrics {
  return {
    goals: a.goals + b.goals,
    shotsTotal: (a.shotsTotal ?? 0) + (b.shotsTotal ?? 0),
    shotsOnTarget: a.shotsOnTarget + b.shotsOnTarget,
    shotsOffTarget: (a.shotsOffTarget ?? 0) + (b.shotsOffTarget ?? 0),
    expectedGoals: Number((a.expectedGoals + b.expectedGoals).toFixed(2)),
    dribbleAttempts: (a.dribbleAttempts ?? a.dribblesCompleted) + (b.dribbleAttempts ?? b.dribblesCompleted),
    dribblesCompleted: a.dribblesCompleted + b.dribblesCompleted,
    touchesInBox: a.touchesInBox + b.touchesInBox,
  };
}

export interface AttackingBreakdown {
  baseAttacking: number;
  effectiveAttacking: number;
  performanceDelta: number;
  matches: number;
  goals: number;
  shotsOnTarget: number;
  expectedGoals: number;
  goalsMinusXg: number;
  dribblesCompleted: number;
  touchesInBox: number;
  goalsPerMatch: number;
  shotsOnTargetPerMatch: number;
  xgPerMatch: number;
  dribblesPerMatch: number;
  touchesInBoxPerMatch: number;
}

/**
 * Evaluates Attacking from the 5 core attacking factors:
 * 1. Goals scored
 * 2. Shots on target
 * 3. Expected goals (xG) & Goals vs xG efficiency
 * 4. Dribbles completed
 * 5. Touches inside the box
 */
export function evaluateAttackingBreakdown(
  baseAttacking: number,
  metrics: AttackingMetrics,
  matches: number
): AttackingBreakdown {
  const safeMatches = Math.max(0, matches);
  const goalsMinusXg = Number((metrics.goals - metrics.expectedGoals).toFixed(2));

  if (safeMatches === 0) {
    return {
      baseAttacking,
      effectiveAttacking: baseAttacking,
      performanceDelta: 0,
      matches: 0,
      goals: metrics.goals,
      shotsOnTarget: metrics.shotsOnTarget,
      expectedGoals: metrics.expectedGoals,
      goalsMinusXg: 0,
      dribblesCompleted: metrics.dribblesCompleted,
      touchesInBox: metrics.touchesInBox,
      goalsPerMatch: 0,
      shotsOnTargetPerMatch: 0,
      xgPerMatch: 0,
      dribblesPerMatch: 0,
      touchesInBoxPerMatch: 0,
    };
  }

  const goalsPerMatch = Number((metrics.goals / safeMatches).toFixed(2));
  const shotsOnTargetPerMatch = Number(
    (metrics.shotsOnTarget / safeMatches).toFixed(2)
  );
  const xgPerMatch = Number((metrics.expectedGoals / safeMatches).toFixed(2));
  const dribblesPerMatch = Number(
    (metrics.dribblesCompleted / safeMatches).toFixed(2)
  );
  const touchesInBoxPerMatch = Number(
    (metrics.touchesInBox / safeMatches).toFixed(2)
  );

  // Performance index around realistic per-match football benchmarks
  const rawDelta =
    goalsPerMatch * 2.5 +
    shotsOnTargetPerMatch * 1.1 +
    xgPerMatch * 1.2 +
    (goalsMinusXg / safeMatches) * 2.4 +
    Math.min(dribblesPerMatch, 4) * 0.7 +
    Math.min(touchesInBoxPerMatch, 8) * 0.35 -
    2.2;

  const performanceDelta = Math.round(clamp(rawDelta, -4, 8));
  const effectiveAttacking = Math.round(
    clamp(baseAttacking + performanceDelta, 35, 99)
  );

  return {
    baseAttacking,
    effectiveAttacking,
    performanceDelta,
    matches: safeMatches,
    goals: metrics.goals,
    shotsOnTarget: metrics.shotsOnTarget,
    expectedGoals: Number(metrics.expectedGoals.toFixed(2)),
    goalsMinusXg,
    dribblesCompleted: metrics.dribblesCompleted,
    touchesInBox: metrics.touchesInBox,
    goalsPerMatch,
    shotsOnTargetPerMatch,
    xgPerMatch,
    dribblesPerMatch,
    touchesInBoxPerMatch,
  };
}

export function emptyCreativityMetrics(): CreativityMetrics {
  return {
    keyPasses: 0,
    assists: 0,
    expectedAssists: 0,
    passesAttempted: 0,
    passesCompleted: 0,
    progressivePasses: 0,
    crossesAndThroughBalls: 0,
  };
}

export function mergeCreativityMetrics(
  a: CreativityMetrics,
  b: CreativityMetrics
): CreativityMetrics {
  return {
    keyPasses: a.keyPasses + b.keyPasses,
    assists: a.assists + b.assists,
    expectedAssists: Number((a.expectedAssists + b.expectedAssists).toFixed(2)),
    passesAttempted: a.passesAttempted + b.passesAttempted,
    passesCompleted: a.passesCompleted + b.passesCompleted,
    progressivePasses: a.progressivePasses + b.progressivePasses,
    crossesAndThroughBalls: a.crossesAndThroughBalls + b.crossesAndThroughBalls,
  };
}

export interface CreativityBreakdown {
  baseCreativity: number;
  effectiveCreativity: number;
  performanceDelta: number;
  matches: number;
  keyPasses: number;
  assists: number;
  expectedAssists: number;
  assistsMinusXa: number;
  passesAttempted: number;
  passesCompleted: number;
  passCompletionRate: number;
  progressivePasses: number;
  crossesAndThroughBalls: number;
  keyPassesPerMatch: number;
  assistsPerMatch: number;
  xaPerMatch: number;
  progressivePassesPerMatch: number;
  crossesPerMatch: number;
}

/**
 * Evaluates Creativity from the 6 core creativity factors:
 * 1. Key Passes
 * 2. Assists
 * 3. Expected Assists (xA) & Assists vs xA
 * 4. Pass Completion Rate (%)
 * 5. Progressive Passes
 * 6. Crosses and Through Balls
 */
export function evaluateCreativityBreakdown(
  baseCreativity: number,
  metrics: CreativityMetrics,
  matches: number
): CreativityBreakdown {
  const safeMatches = Math.max(0, matches);
  const assistsMinusXa = Number(
    (metrics.assists - metrics.expectedAssists).toFixed(2)
  );
  const passCompletionRate =
    metrics.passesAttempted > 0
      ? Number(
          clamp((metrics.passesCompleted / metrics.passesAttempted) * 100, 0, 100).toFixed(1)
        )
      : 0;

  if (safeMatches === 0) {
    return {
      baseCreativity,
      effectiveCreativity: baseCreativity,
      performanceDelta: 0,
      matches: 0,
      keyPasses: metrics.keyPasses,
      assists: metrics.assists,
      expectedAssists: metrics.expectedAssists,
      assistsMinusXa: 0,
      passesAttempted: metrics.passesAttempted,
      passesCompleted: metrics.passesCompleted,
      passCompletionRate,
      progressivePasses: metrics.progressivePasses,
      crossesAndThroughBalls: metrics.crossesAndThroughBalls,
      keyPassesPerMatch: 0,
      assistsPerMatch: 0,
      xaPerMatch: 0,
      progressivePassesPerMatch: 0,
      crossesPerMatch: 0,
    };
  }

  const keyPassesPerMatch = Number((metrics.keyPasses / safeMatches).toFixed(2));
  const assistsPerMatch = Number((metrics.assists / safeMatches).toFixed(2));
  const xaPerMatch = Number((metrics.expectedAssists / safeMatches).toFixed(2));
  const progressivePassesPerMatch = Number(
    (metrics.progressivePasses / safeMatches).toFixed(2)
  );
  const crossesPerMatch = Number(
    (metrics.crossesAndThroughBalls / safeMatches).toFixed(2)
  );

  const accuracyBonus =
    metrics.passesAttempted > 0 ? ((passCompletionRate - 76) / 10) * 0.6 : 0;
  const rawDelta =
    keyPassesPerMatch * 1.3 +
    assistsPerMatch * 2.2 +
    xaPerMatch * 1.4 +
    Math.min(progressivePassesPerMatch, 10) * 0.28 +
    Math.min(crossesPerMatch, 6) * 0.45 +
    accuracyBonus -
    2.1;

  const performanceDelta = Math.round(clamp(rawDelta, -4, 8));
  const effectiveCreativity = Math.round(
    clamp(baseCreativity + performanceDelta, 35, 99)
  );

  return {
    baseCreativity,
    effectiveCreativity,
    performanceDelta,
    matches: safeMatches,
    keyPasses: metrics.keyPasses,
    assists: metrics.assists,
    expectedAssists: Number(metrics.expectedAssists.toFixed(2)),
    assistsMinusXa,
    passesAttempted: metrics.passesAttempted,
    passesCompleted: metrics.passesCompleted,
    passCompletionRate,
    progressivePasses: metrics.progressivePasses,
    crossesAndThroughBalls: metrics.crossesAndThroughBalls,
    keyPassesPerMatch,
    assistsPerMatch,
    xaPerMatch,
    progressivePassesPerMatch,
    crossesPerMatch,
  };
}

export function emptyDefendingMetrics(): DefendingMetrics {
  return {
    tacklesWon: 0,
    interceptions: 0,
    clearances: 0,
    aerialDuelsWon: 0,
    blocksAndRecoveries: 0,
    duelsWon: 0,
    duelsTotal: 0,
  };
}

export function emptyGoalkeepingMetrics(): GoalkeepingMetrics {
  return {
    saves: 0,
    shotsOnTargetFaced: 0,
    expectedGoalsOnTarget: 0,
    goalsConceded: 0,
    highClaims: 0,
    punches: 0,
  };
}

export function mergeDefendingMetrics(
  a: DefendingMetrics,
  b: DefendingMetrics
): DefendingMetrics {
  return {
    tacklesWon: a.tacklesWon + b.tacklesWon,
    interceptions: a.interceptions + b.interceptions,
    clearances: a.clearances + b.clearances,
    aerialDuelsWon: a.aerialDuelsWon + b.aerialDuelsWon,
    blocksAndRecoveries: a.blocksAndRecoveries + b.blocksAndRecoveries,
    duelsWon: (a.duelsWon ?? 0) + (b.duelsWon ?? 0),
    duelsTotal: (a.duelsTotal ?? 0) + (b.duelsTotal ?? 0),
  };
}

export interface DefendingBreakdown {
  baseDefending: number;
  effectiveDefending: number;
  performanceDelta: number;
  matches: number;
  tacklesWon: number;
  interceptions: number;
  clearances: number;
  aerialDuelsWon: number;
  blocksAndRecoveries: number;
  tacklesWonPerMatch: number;
  interceptionsPerMatch: number;
  clearancesPerMatch: number;
  aerialDuelsWonPerMatch: number;
  blocksAndRecoveriesPerMatch: number;
}

/**
 * Evaluates Defending from the 5 core defending factors:
 * 1. Tackles Won
 * 2. Interceptions
 * 3. Clearances
 * 4. Aerial Duels Won
 * 5. Blocks and Recoveries
 */
export function evaluateDefendingBreakdown(
  baseDefending: number,
  metrics: DefendingMetrics,
  matches: number
): DefendingBreakdown {
  const safeMatches = Math.max(0, matches);

  if (safeMatches === 0) {
    return {
      baseDefending,
      effectiveDefending: baseDefending,
      performanceDelta: 0,
      matches: 0,
      tacklesWon: metrics.tacklesWon,
      interceptions: metrics.interceptions,
      clearances: metrics.clearances,
      aerialDuelsWon: metrics.aerialDuelsWon,
      blocksAndRecoveries: metrics.blocksAndRecoveries,
      tacklesWonPerMatch: 0,
      interceptionsPerMatch: 0,
      clearancesPerMatch: 0,
      aerialDuelsWonPerMatch: 0,
      blocksAndRecoveriesPerMatch: 0,
    };
  }

  const tacklesWonPerMatch = Number((metrics.tacklesWon / safeMatches).toFixed(2));
  const interceptionsPerMatch = Number((metrics.interceptions / safeMatches).toFixed(2));
  const clearancesPerMatch = Number((metrics.clearances / safeMatches).toFixed(2));
  const aerialDuelsWonPerMatch = Number(
    (metrics.aerialDuelsWon / safeMatches).toFixed(2)
  );
  const blocksAndRecoveriesPerMatch = Number(
    (metrics.blocksAndRecoveries / safeMatches).toFixed(2)
  );

  const rawDelta =
    Math.min(tacklesWonPerMatch, 5) * 1.35 +
    Math.min(interceptionsPerMatch, 5) * 1.3 +
    Math.min(clearancesPerMatch, 6) * 0.65 +
    Math.min(aerialDuelsWonPerMatch, 5) * 0.85 +
    Math.min(blocksAndRecoveriesPerMatch, 8) * 0.45 -
    2.2;

  const performanceDelta = Math.round(clamp(rawDelta, -4, 8));
  const effectiveDefending = Math.round(
    clamp(baseDefending + performanceDelta, 35, 99)
  );

  return {
    baseDefending,
    effectiveDefending,
    performanceDelta,
    matches: safeMatches,
    tacklesWon: metrics.tacklesWon,
    interceptions: metrics.interceptions,
    clearances: metrics.clearances,
    aerialDuelsWon: metrics.aerialDuelsWon,
    blocksAndRecoveries: metrics.blocksAndRecoveries,
    tacklesWonPerMatch,
    interceptionsPerMatch,
    clearancesPerMatch,
    aerialDuelsWonPerMatch,
    blocksAndRecoveriesPerMatch,
  };
}

export function getPlayerLevel(stats: PlayerStats, position: Position): number {
  const weights = POSITION_WEIGHTS[position];
  const weighted =
    stats.attacking * weights.attacking +
    stats.creativity * weights.creativity +
    stats.defending * weights.defending +
    stats.technical * weights.technical +
    stats.tactical * weights.tactical;
  return Math.round(clamp(weighted, 45, 99));
}

/** Overall squad strength used to estimate how competitive the minutes are. */
export function calculateClubStrength(club: Club): number {
  return Math.round(
    club.prestige * 0.35 + club.attack * 0.325 + club.defense * 0.325
  );
}

/**
 * Generates a fresh playing-time projection for each fixture.
 * Stronger clubs have deeper squads and reduce a young player's minutes;
 * player level and coach trust can earn some of that time back.
 */
export function calculatePlayerMinutesForClub(
  state: CareerState,
  club: Club,
  rng: () => number = cryptoRandom
): number {
  const playerLevel = getPlayerLevel(state.stats, state.position);
  const projectedRole = getSquadRoleProjection(club.id, state.position, playerLevel, state.worldTransfers ?? [], state.worldPlayerDevelopment ?? {});
  // The match engine always starts the career player in the XI. Until a true
  // bench-entry flow exists, the projection must represent a starter's likely
  // substitution minute, not a season-long role translated into a 12-minute cameo.
  const roleBaseline: Record<ReturnType<typeof getSquadRoleProjection>, number> = {
    ESTRELA: 89,
    TITULAR: 82,
    'ROTAÇÃO': 74,
    POUCAS_CHANCES: 65,
  };
  const coachTrustBonus = (state.coachTrust - 60) * 0.22;
  const moraleBonus = (state.morale - 65) * 0.12;
  const divisionOpportunityBonus = club.leagueId === 'BRASILEIRAO_A' ? (club.division - 1) * 2 : 0;
  const eliteCompetitionPenalty = Math.max(0, calculateClubStrength(club) - 83) * 0.18;
  const qualityAdjustment = clamp((playerLevel - getSquadPositionBenchmark(club, state.position, state.worldTransfers ?? [])) * 0.28, -4, 4);
  const matchdayVariance = (rng() - 0.5) * 12;

  return clamp(
    Math.round(roleBaseline[projectedRole] + coachTrustBonus + moraleBonus + divisionOpportunityBonus - eliteCompetitionPenalty + qualityAdjustment + matchdayVariance),
    55,
    90
  );
}

/**
 * Positive in-match performances earn the player more trust from the coach.
 * A goal/assist or a successful interactive action must not be followed by an
 * arbitrary early substitution that was projected before the match began.
 */
export function adjustPlayerMinutesTargetForPerformance(
  currentTarget: number,
  hasGoalOrAssist: boolean,
  hasSuccessfulAction: boolean
): number {
  const target = clamp(currentTarget, 55, 90);
  if (hasGoalOrAssist) return Math.max(target, 85);
  if (hasSuccessfulAction) return Math.max(target, 78);
  return target;
}

export function getPlayingTimeContext(club: Club): string {
  const strength = calculateClubStrength(club);
  if (strength >= 89) return 'Elenco de elite · concorrência muito alta por vaga';
  if (strength >= 85) return 'Elenco de ponta · forte disputa por minutagem';
  if (strength >= 81) return 'Elenco competitivo · rotação frequente';
  if (strength >= 79) return 'Elenco equilibrado · minutos dependem da comissão';
  return 'Elenco de menor força relativa · mais espaço para jogar e evoluir';
}

/** Minutes on the pitch contribute to the seasonal development-progress meter. */
export function calculateMinutesDevelopmentXp(minutesPlayed: number): number {
  return Math.round(clamp(minutesPlayed, 0, 90) * 0.1);
}

export function emptyMatchRatingFactors(): MatchRatingFactors {
  return {
    goals: 0,
    assists: 0,
    bigChancesCreated: 0,
    penaltySaves: 0,
    clearancesOffLine: 0,
    lastManTackles: 0,
    penaltiesWon: 0,
    divingSaves: 0,
    yellowCards: 0,
    errorsLeadingToShot: 0,
    foulsCommitted: 0,
    redCards: 0,
    ownGoals: 0,
    penaltiesConceded: 0,
    errorsLeadingToGoal: 0,
    bigChancesMissed: 0,
    penaltiesMissed: 0,
    unsuccessfulDribbles: 0,
    lostChallenges: 0,
  };
}

export function computeMatchRating(params: {
  minute: number;
  finished: boolean;
  position: Position;
  playerWon: boolean;
  cleanSheet: boolean;
  attacking: AttackingMetrics;
  creativity: CreativityMetrics;
  defending: DefendingMetrics;
  factors: MatchRatingFactors;
  minutesPlayed?: number;
  goalkeeping?: GoalkeepingMetrics;
  goalsConceded?: number;
}): { rating: number; ready: boolean; breakdown?: RatingImpactBreakdown } {
  const { minute, finished, position, playerWon, cleanSheet, attacking, creativity, defending, factors } = params;
  const minutesPlayed = clamp(params.minutesPlayed ?? (finished ? 90 : minute), 0, 90);
  if (minutesPlayed < 10 && !finished) return { rating: 6.5, ready: false };
  if (minutesPlayed <= 0) return { rating: 6.5, ready: finished };

  const clampTo = (value: number, limit: number) => clamp(value, -limit, limit);
  const expectedPer90: Record<Position, {
    xg: number; shots: number; shotsOnTarget: number; dribbles: number; boxTouches: number;
    keyPasses: number; xa: number; progressivePasses: number; crosses: number;
    tackles: number; interceptions: number; clearances: number; aerial: number;
    blocks: number; duelWinRate: number; passAccuracy: number; passes: number;
  }> = {
    ATA: { xg: 0.48, shots: 2.9, shotsOnTarget: 1.15, dribbles: 1.25, boxTouches: 3.8, keyPasses: 0.75, xa: 0.1, progressivePasses: 2.1, crosses: 0.65, tackles: 0.8, interceptions: 0.35, clearances: 0.2, aerial: 0.45, blocks: 0.65, duelWinRate: 0.43, passAccuracy: 0.75, passes: 27 },
    MEI: { xg: 0.22, shots: 1.15, shotsOnTarget: 0.45, dribbles: 1.0, boxTouches: 2.4, keyPasses: 1.55, xa: 0.18, progressivePasses: 5.4, crosses: 1.0, tackles: 1.5, interceptions: 0.75, clearances: 0.8, aerial: 0.35, blocks: 1.1, duelWinRate: 0.48, passAccuracy: 0.82, passes: 43 },
    VOL: { xg: 0.08, shots: 0.55, shotsOnTarget: 0.18, dribbles: 0.45, boxTouches: 0.85, keyPasses: 0.7, xa: 0.08, progressivePasses: 4.2, crosses: 0.55, tackles: 2.4, interceptions: 1.55, clearances: 1.6, aerial: 0.75, blocks: 2.0, duelWinRate: 0.52, passAccuracy: 0.86, passes: 42 },
    ZAG: { xg: 0.04, shots: 0.38, shotsOnTarget: 0.1, dribbles: 0.15, boxTouches: 0.25, keyPasses: 0.18, xa: 0.03, progressivePasses: 3.0, crosses: 0.2, tackles: 1.5, interceptions: 1.7, clearances: 4.0, aerial: 1.9, blocks: 2.3, duelWinRate: 0.55, passAccuracy: 0.88, passes: 48 },
    GOL: { xg: 0, shots: 0.01, shotsOnTarget: 0, dribbles: 0.01, boxTouches: 0.01, keyPasses: 0.03, xa: 0.01, progressivePasses: 0.8, crosses: 0.03, tackles: 0.08, interceptions: 0.04, clearances: 0.25, aerial: 0.12, blocks: 0.15, duelWinRate: 0.5, passAccuracy: 0.75, passes: 22 },
  };
  const expected = expectedPer90[position];
  const atMinutes = (per90: number) => per90 * minutesPlayed / 90;
  // Ratings respond to performance on both sides of the positional baseline.
  // This avoids giving free positive credit merely because a stat count varies upward.
  const aboveExpected = (value: number, expectedPer90Value: number, cap = 99) =>
    clampTo(value - atMinutes(expectedPer90Value), cap);
  const exposure = 0.78 + 0.22 * Math.sqrt(minutesPlayed / 90);
  const roleWeight = {
    attacking: { ATA: 1.05, MEI: 0.95, VOL: 0.8, ZAG: 0.75, GOL: 0.1 },
    creativity: { ATA: 0.82, MEI: 1.05, VOL: 0.93, ZAG: 0.65, GOL: 0.1 },
    defending: { ATA: 0.65, MEI: 0.82, VOL: 1.05, ZAG: 1.1, GOL: 0.1 },
  } as const;
  const goals = Math.max(attacking.goals ?? 0, factors.goals ?? 0);
  const assists = Math.max(creativity.assists ?? 0, factors.assists ?? 0);
  const shotsTotal = Math.max(attacking.shotsTotal ?? 0, attacking.shotsOnTarget ?? 0);
  const shotsOffTarget = Math.max(0, attacking.shotsOffTarget ?? shotsTotal - attacking.shotsOnTarget);
  const dribbleAttempts = Math.max(attacking.dribbleAttempts ?? attacking.dribblesCompleted, attacking.dribblesCompleted);
  const failedDribbles = Math.max(factors.unsuccessfulDribbles ?? 0, dribbleAttempts - attacking.dribblesCompleted);

  let attackingImpact = 0;
  let creativityImpact = 0;
  let defendingImpact = 0;
  let goalkeeperImpact = 0;
  // Part of attackingImpact that comes from carries/dribbles. Only used to split
  // the breakdown; the rating itself keeps using attackingImpact unchanged.
  let dribblingImpact = 0;

  if (position !== 'GOL') {
    const goalsVsXg = shotsTotal > 0
      ? clampTo((goals - attacking.expectedGoals) * 0.07, 0.16)
      : 0;
    attackingImpact = (
      goals * 0.78 +
      aboveExpected(attacking.expectedGoals, expected.xg, 2.5) * 0.18 +
      aboveExpected(shotsTotal, expected.shots, 8) * 0.01 +
      aboveExpected(attacking.shotsOnTarget, expected.shotsOnTarget, 5) * 0.11 +
      aboveExpected(attacking.dribblesCompleted, expected.dribbles, 5) * 0.08 +
      aboveExpected(attacking.touchesInBox, expected.boxTouches, 10) * 0.015 +
      goalsVsXg -
      Math.min(6, failedDribbles) * 0.045
    ) * roleWeight.attacking[position];
    dribblingImpact = (
      aboveExpected(attacking.dribblesCompleted, expected.dribbles, 5) * 0.08 -
      Math.min(6, failedDribbles) * 0.045
    ) * roleWeight.attacking[position];

    const passAccuracy = creativity.passesAttempted > 0
      ? creativity.passesCompleted / creativity.passesAttempted
      : expected.passAccuracy;
    const passAccuracyImpact = creativity.passesAttempted >= 12
      ? clampTo((passAccuracy - expected.passAccuracy) * 0.75, 0.14)
      : 0;
    const passVolumeImpact = creativity.passesAttempted >= 12
      ? clampTo(aboveExpected(creativity.passesCompleted, expected.passes * expected.passAccuracy, 60) * 0.0018, 0.1)
      : 0;
    creativityImpact = (
      assists * 0.55 +
      aboveExpected(creativity.keyPasses, expected.keyPasses, 7) * 0.11 +
      aboveExpected(creativity.expectedAssists, expected.xa, 2) * 0.17 +
      Math.min(3, factors.bigChancesCreated) * 0.15 +
      aboveExpected(creativity.progressivePasses, expected.progressivePasses, 10) * 0.025 +
      aboveExpected(creativity.crossesAndThroughBalls, expected.crosses, 6) * 0.03 +
      passAccuracyImpact +
      passVolumeImpact
    ) * roleWeight.creativity[position];

    const duelWinRate = defending.duelsTotal > 0 ? defending.duelsWon / defending.duelsTotal : null;
    const duelImpact = duelWinRate === null
      ? 0
      : clampTo((duelWinRate - expected.duelWinRate) * 0.35, 0.12);
    defendingImpact = (
      aboveExpected(defending.tacklesWon, expected.tackles, 8) * 0.12 +
      aboveExpected(defending.interceptions, expected.interceptions, 6) * 0.1 +
      aboveExpected(defending.clearances, expected.clearances, 16) * 0.05 +
      aboveExpected(defending.aerialDuelsWon, expected.aerial, 6) * 0.06 +
      aboveExpected(defending.blocksAndRecoveries, expected.blocks, 6) * 0.07 +
      duelImpact +
      factors.lastManTackles * 0.18 +
      factors.clearancesOffLine * 1.3
    ) * roleWeight.defending[position];
  } else {
    const goalkeeper = params.goalkeeping;
    const saves = goalkeeper?.saves ?? factors.divingSaves;
    const conceded = goalkeeper?.goalsConceded ?? params.goalsConceded ?? 0;
    const xgot = goalkeeper?.expectedGoalsOnTarget ?? (saves * 0.22 + conceded * 0.48);
    const goalsPrevented = clamp(xgot - conceded, -1.5, 2.5);
    const keeperPassAccuracy = creativity.passesAttempted > 0
      ? creativity.passesCompleted / creativity.passesAttempted
      : expected.passAccuracy;
    const keeperAccuracyImpact = creativity.passesAttempted >= 8
      ? clampTo((keeperPassAccuracy - expected.passAccuracy) * 0.45, 0.1)
      : 0;
    goalkeeperImpact =
      Math.min(10, saves) * 0.13 +
      goalsPrevented * 0.8 +
      Math.min(4, goalkeeper?.highClaims ?? 0) * 0.04 +
      Math.min(4, goalkeeper?.punches ?? 0) * 0.025 +
      keeperAccuracyImpact +
      factors.penaltySaves * 0.25;
  }

  const negativeImpact =
    factors.bigChancesMissed * 0.14 +
    factors.penaltiesMissed * 0.78 +
    factors.redCards * 1.25 +
    factors.ownGoals * 0.9 +
    factors.penaltiesConceded * 0.45 +
    factors.errorsLeadingToGoal * 0.65 +
    factors.errorsLeadingToShot * 0.18 +
    factors.yellowCards * 0.045 +
    factors.foulsCommitted * 0.004 +
    Math.min(8, factors.lostChallenges) * 0.06 *
      ({ ATA: 0.65, MEI: 0.82, VOL: 1.05, ZAG: 1.1, GOL: 0 }[position]);
  const positiveImpact = position === 'GOL'
    ? goalkeeperImpact
    : attackingImpact + creativityImpact + defendingImpact;

  let netImpact = (positiveImpact - negativeImpact) * exposure + factors.penaltiesWon * 0.18;
  const uncompressedNetImpact = netImpact;
  // Compress only exceptional positive totals. Poor performances and explicit
  // mistakes retain their full negative impact on the final mark.
  if (netImpact > 2.2) netImpact -= 0.1 * Math.pow(netImpact - 2.2, 2);
  const impactScale = uncompressedNetImpact !== 0 ? netImpact / uncompressedNetImpact : 1;
  let score = 6.84 + netImpact;
  if (finished) {
    if (playerWon) score += 0.03;
    if (cleanSheet && (position === 'GOL' || position === 'ZAG' || position === 'VOL')) {
      score += position === 'GOL' ? 0.06 : 0.04;
    }
  }

  // Sofascore-style breakdown. Missed chances count against shooting; every other
  // negative factor (cards, errors, fouls, lost duels, own goals) counts against
  // defending, or against goalkeeping for keepers. The categories add up to the
  // same net impact that produced the rating, before the small win/clean-sheet bonus.
  const shootingNegative = factors.bigChancesMissed * 0.14 + factors.penaltiesMissed * 0.78;
  const scaled = (value: number) => Number((value * impactScale).toFixed(3));
  const penaltyAwardImpact = factors.penaltiesWon * 0.18;
  const breakdown: RatingImpactBreakdown = position === 'GOL'
    ? {
      shooting: 0,
      passing: 0,
      dribbling: 0,
      defending: 0,
      goalkeeping: scaled((goalkeeperImpact - negativeImpact) * exposure + penaltyAwardImpact),
    }
    : {
      shooting: scaled(((attackingImpact - dribblingImpact) - shootingNegative) * exposure + penaltyAwardImpact),
      passing: scaled(creativityImpact * exposure),
      dribbling: scaled(dribblingImpact * exposure),
      defending: scaled((defendingImpact - (negativeImpact - shootingNegative)) * exposure),
      goalkeeping: 0,
    };

  return { rating: Number(clamp(score, 3, 10).toFixed(1)), ready: true, breakdown };
}

export function getMatchRatingBreakdown(
  match: LiveMatchState,
  position: Position
): RatingContribution[] {
  const f = { ...emptyMatchRatingFactors(), ...(match.ratingFactors ?? {}) };
  const attacking = { ...emptyAttackingMetrics(), ...(match.playerAttacking ?? {}) };
  const creativity = { ...emptyCreativityMetrics(), ...(match.playerCreativity ?? {}) };
  const defending = { ...emptyDefendingMetrics(), ...(match.playerDefending ?? {}) };
  const goalkeeping = { ...emptyGoalkeepingMetrics(), ...(match.playerGoalkeeping ?? {}) };
  const minutesPlayed = clamp(match.minutesPlayed ?? (match.finished ? 90 : match.minute), 0, 90);
  const atMinutes = (per90: number) => per90 * minutesPlayed / 90;
  const aboveExpected = (value: number, per90: number, cap = 99) =>
    clamp(value - atMinutes(per90), -cap, cap);
  const exposure = 0.78 + 0.22 * Math.sqrt(minutesPlayed / 90);
  const expected: Record<Position, {
    xg: number; shots: number; shotsOnTarget: number; dribbles: number; boxTouches: number;
    keyPasses: number; xa: number; progressivePasses: number; crosses: number;
    tackles: number; interceptions: number; clearances: number; aerial: number;
    blocks: number; duelWinRate: number; passAccuracy: number; passes: number;
  }> = {
    ATA: { xg: 0.48, shots: 2.9, shotsOnTarget: 1.15, dribbles: 1.25, boxTouches: 3.8, keyPasses: 0.75, xa: 0.1, progressivePasses: 2.1, crosses: 0.65, tackles: 0.8, interceptions: 0.35, clearances: 0.2, aerial: 0.45, blocks: 0.65, duelWinRate: 0.43, passAccuracy: 0.75, passes: 27 },
    MEI: { xg: 0.22, shots: 1.15, shotsOnTarget: 0.45, dribbles: 1.0, boxTouches: 2.4, keyPasses: 1.55, xa: 0.18, progressivePasses: 5.4, crosses: 1.0, tackles: 1.5, interceptions: 0.75, clearances: 0.8, aerial: 0.35, blocks: 1.1, duelWinRate: 0.48, passAccuracy: 0.82, passes: 43 },
    VOL: { xg: 0.08, shots: 0.55, shotsOnTarget: 0.18, dribbles: 0.45, boxTouches: 0.85, keyPasses: 0.7, xa: 0.08, progressivePasses: 4.2, crosses: 0.55, tackles: 2.4, interceptions: 1.55, clearances: 1.6, aerial: 0.75, blocks: 2.0, duelWinRate: 0.52, passAccuracy: 0.86, passes: 42 },
    ZAG: { xg: 0.04, shots: 0.38, shotsOnTarget: 0.1, dribbles: 0.15, boxTouches: 0.25, keyPasses: 0.18, xa: 0.03, progressivePasses: 3.0, crosses: 0.2, tackles: 1.5, interceptions: 1.7, clearances: 4.0, aerial: 1.9, blocks: 2.3, duelWinRate: 0.55, passAccuracy: 0.88, passes: 48 },
    GOL: { xg: 0, shots: 0.01, shotsOnTarget: 0, dribbles: 0.01, boxTouches: 0.01, keyPasses: 0.03, xa: 0.01, progressivePasses: 0.8, crosses: 0.03, tackles: 0.08, interceptions: 0.04, clearances: 0.25, aerial: 0.12, blocks: 0.15, duelWinRate: 0.5, passAccuracy: 0.75, passes: 22 },
  };
  const e = expected[position];
  const roleWeight = {
    attacking: { ATA: 1.05, MEI: 0.95, VOL: 0.8, ZAG: 0.75, GOL: 0.1 },
    creativity: { ATA: 0.82, MEI: 1.05, VOL: 0.93, ZAG: 0.65, GOL: 0.1 },
    defending: { ATA: 0.65, MEI: 0.82, VOL: 1.05, ZAG: 1.1, GOL: 0.1 },
  } as const;
  const items: RatingContribution[] = [];
  const add = (key: string, label: string, count: number, rawImpact: number) => {
    const impact = rawImpact * exposure;
    if (count > 0 || Math.abs(impact) > 0.001) {
      items.push({ key, label, count: Number(count.toFixed(2)), impact, positive: impact >= 0 });
    }
  };

  const goals = Math.max(attacking.goals, f.goals);
  const assists = Math.max(creativity.assists, f.assists);
  const shotsTotal = Math.max(attacking.shotsTotal ?? 0, attacking.shotsOnTarget ?? 0);
  const dribbleAttempts = Math.max(attacking.dribbleAttempts ?? attacking.dribblesCompleted, attacking.dribblesCompleted);
  const failedDribbles = Math.max(f.unsuccessfulDribbles, dribbleAttempts - attacking.dribblesCompleted);

  if (position === 'GOL') {
    const saves = goalkeeping.saves || f.divingSaves;
    const conceded = goalkeeping.goalsConceded ?? 0;
    const expectedGoalsOnTarget = match.playerGoalkeeping?.expectedGoalsOnTarget ?? (saves * 0.22 + conceded * 0.48);
    const goalsPrevented = clamp(expectedGoalsOnTarget - conceded, -1.5, 2.5);
    const accuracy = creativity.passesAttempted > 0 ? creativity.passesCompleted / creativity.passesAttempted : e.passAccuracy;
    add('saves', 'Defesas do goleiro', saves, Math.min(10, saves) * 0.13);
    add('goalsPrevented', 'Gols evitados', Number(goalsPrevented.toFixed(2)), goalsPrevented * 0.8);
    add('highClaims', 'Saídas pelo alto', goalkeeping.highClaims, Math.min(4, goalkeeping.highClaims) * 0.04);
    add('punches', 'Socos na bola', goalkeeping.punches, Math.min(4, goalkeeping.punches) * 0.025);
    add('keeperPassAccuracy', 'Precisão na reposição', Math.round(accuracy * 100), creativity.passesAttempted >= 8 ? clamp((accuracy - e.passAccuracy) * 0.45, -0.1, 0.1) : 0);
    add('penaltySaves', 'Pênaltis defendidos', f.penaltySaves, f.penaltySaves * 0.25);
  } else {
    const attackWeight = roleWeight.attacking[position];
    const creativeWeight = roleWeight.creativity[position];
    const defendWeight = roleWeight.defending[position];
    const goalsVsXg = shotsTotal > 0 ? clamp((goals - attacking.expectedGoals) * 0.07, -0.16, 0.16) : 0;
    add('goals', 'Gols', goals, goals * 0.78 * attackWeight);
    add('xg', 'Qualidade das finalizações', attacking.expectedGoals, aboveExpected(attacking.expectedGoals, e.xg, 2.5) * 0.18 * attackWeight);
    add('shotsTotal', 'Finalizações', shotsTotal, aboveExpected(shotsTotal, e.shots, 8) * 0.01 * attackWeight);
    add('shotsOnTarget', 'Finalizações no alvo', attacking.shotsOnTarget, aboveExpected(attacking.shotsOnTarget, e.shotsOnTarget, 5) * 0.11 * attackWeight);
    add('dribbles', 'Dribles completos', attacking.dribblesCompleted, aboveExpected(attacking.dribblesCompleted, e.dribbles, 5) * 0.08 * attackWeight);
    add('boxTouches', 'Toques na área', attacking.touchesInBox, aboveExpected(attacking.touchesInBox, e.boxTouches, 10) * 0.015 * attackWeight);
    add('goalsVsXg', 'Eficiência diante do gol', goals, goalsVsXg * attackWeight);
    add('failedDribbles', 'Dribles malsucedidos', failedDribbles, -Math.min(6, failedDribbles) * 0.045 * attackWeight);

    const passAccuracy = creativity.passesAttempted > 0 ? creativity.passesCompleted / creativity.passesAttempted : e.passAccuracy;
    const passAccuracyImpact = creativity.passesAttempted >= 12 ? clamp((passAccuracy - e.passAccuracy) * 0.75, -0.14, 0.14) : 0;
    const passVolumeImpact = creativity.passesAttempted >= 12 ? clamp(aboveExpected(creativity.passesCompleted, e.passes * e.passAccuracy, 60) * 0.0018, -0.1, 0.1) : 0;
    add('assists', 'Assistências', assists, assists * 0.55 * creativeWeight);
    add('keyPasses', 'Passes decisivos', creativity.keyPasses, aboveExpected(creativity.keyPasses, e.keyPasses, 7) * 0.11 * creativeWeight);
    add('xa', 'Qualidade das chances criadas', creativity.expectedAssists, aboveExpected(creativity.expectedAssists, e.xa, 2) * 0.17 * creativeWeight);
    add('bigChancesCreated', 'Grandes chances criadas', f.bigChancesCreated, Math.min(3, f.bigChancesCreated) * 0.15 * creativeWeight);
    add('progressivePasses', 'Passes progressivos', creativity.progressivePasses, aboveExpected(creativity.progressivePasses, e.progressivePasses, 10) * 0.025 * creativeWeight);
    add('crosses', 'Cruzamentos e bolas em profundidade', creativity.crossesAndThroughBalls, aboveExpected(creativity.crossesAndThroughBalls, e.crosses, 6) * 0.03 * creativeWeight);
    add('passAccuracy', 'Precisão de passe', creativity.passesAttempted > 0 ? Math.round(passAccuracy * 100) : 0, passAccuracyImpact * creativeWeight);
    add('passVolume', 'Volume de passes completos', creativity.passesCompleted, passVolumeImpact * creativeWeight);

    const duelWinRate = defending.duelsTotal > 0 ? defending.duelsWon / defending.duelsTotal : null;
    const duelImpact = duelWinRate === null ? 0 : clamp((duelWinRate - e.duelWinRate) * 0.35, -0.12, 0.12);
    add('tackles', 'Desarmes ganhos', defending.tacklesWon, aboveExpected(defending.tacklesWon, e.tackles, 8) * 0.12 * defendWeight);
    add('interceptions', 'Interceptações', defending.interceptions, aboveExpected(defending.interceptions, e.interceptions, 6) * 0.1 * defendWeight);
    add('clearances', 'Cortes', defending.clearances, aboveExpected(defending.clearances, e.clearances, 16) * 0.05 * defendWeight);
    add('aerial', 'Duelos aéreos ganhos', defending.aerialDuelsWon, aboveExpected(defending.aerialDuelsWon, e.aerial, 6) * 0.06 * defendWeight);
    add('blocks', 'Bloqueios e recuperações', defending.blocksAndRecoveries, aboveExpected(defending.blocksAndRecoveries, e.blocks, 6) * 0.07 * defendWeight);
    add('duelWinRate', 'Aproveitamento nos duelos', duelWinRate === null ? 0 : Math.round(duelWinRate * 100), duelImpact * defendWeight);
    add('lastManTackles', 'Desarmes de último homem', f.lastManTackles, f.lastManTackles * 0.18 * defendWeight);
    add('clearancesOffLine', 'Cortes em cima da linha', f.clearancesOffLine, f.clearancesOffLine * 1.3 * defendWeight);
  }

  add('bigChancesMissed', 'Grandes chances desperdiçadas', f.bigChancesMissed, -f.bigChancesMissed * 0.14);
  add('penaltiesMissed', 'Pênaltis perdidos', f.penaltiesMissed, -f.penaltiesMissed * 0.78);
  add('lostChallenges', 'Disputas defensivas perdidas', f.lostChallenges, -Math.min(8, f.lostChallenges) * 0.06 * (position === 'GOL' ? 0 : roleWeight.defending[position]));
  add('redCards', 'Cartões vermelhos', f.redCards, -f.redCards * 1.25);
  add('ownGoals', 'Gols contra', f.ownGoals, -f.ownGoals * 0.9);
  add('penaltiesConceded', 'Pênaltis cometidos', f.penaltiesConceded, -f.penaltiesConceded * 0.45);
  add('errorsLeadingToGoal', 'Erros que resultaram em gol', f.errorsLeadingToGoal, -f.errorsLeadingToGoal * 0.65);
  add('errorsLeadingToShot', 'Erros que geraram finalização', f.errorsLeadingToShot, -f.errorsLeadingToShot * 0.18);
  add('yellowCards', 'Cartões amarelos', f.yellowCards, -f.yellowCards * 0.045);
  add('foulsCommitted', 'Faltas cometidas', f.foulsCommitted, -f.foulsCommitted * 0.004);
  add('penaltiesWon', 'Pênaltis sofridos', f.penaltiesWon, f.penaltiesWon * 0.18 / exposure);

  const playerWon = match.playerIsHome ? match.homeGoals > match.awayGoals : match.awayGoals > match.homeGoals;
  const cleanSheet = (match.playerIsHome ? match.awayGoals : match.homeGoals) === 0;
  if (match.finished && playerWon) add('teamWin', 'Vitória da equipe', 1, 0.03 / exposure);
  if (match.finished && cleanSheet && (position === 'GOL' || position === 'ZAG' || position === 'VOL')) {
    add('cleanSheet', 'Jogo sem sofrer gols', 1, (position === 'GOL' ? 0.06 : 0.04) / exposure);
  }

  const sum = items.reduce((total, item) => total + item.impact, 0);
  if (sum > 2.2) {
    const rawNet = sum / exposure;
    const compressed = 0.1 * Math.pow(rawNet * exposure - 2.2, 2);
    add('exceptionalPerformanceCompression', 'Ajuste de nota para atuação excepcional', 1, -compressed / exposure);
  }
  return items;
}

export interface CareerPhaseInfo {
  label: string;
  growthMultiplier: number;
  hint: string;
}

export function getCareerPhase(age: number): CareerPhaseInfo {
  if (age <= 20) {
    return {
      label: 'Promessa da Base',
      growthMultiplier: 1.15,
      hint: 'Maior potencial de evolução anual e adaptação ao futebol profissional.',
    };
  }
  if (age <= 24) {
    return {
      label: 'Jovem em Ascensão',
      growthMultiplier: 0.85,
      hint: 'Potencial consistente de evolução conforme rating e estatísticas da temporada.',
    };
  }
  if (age <= 29) {
    return {
      label: 'Auge da Carreira',
      growthMultiplier: 0.4,
      hint: 'Evolução mais seletiva, dependente de temporadas de alto rendimento.',
    };
  }
  if (age <= 33) {
    return {
      label: 'Veterano Copeiro',
      growthMultiplier: 0.1,
      hint: 'Manutenção e regressão passam a depender mais da consistência anual.',
    };
  }
  return {
    label: 'Lenda em Atividade',
    growthMultiplier: 0.0,
    hint: 'A experiência ajuda a preservar atributos, mas a regressão física ganha peso.',
  };
}

export function calculatePlayerMarketValue(state: CareerState): number {
  const level = getPlayerLevel(state.stats, state.position);
  const avgRating =
    state.careerMatches > 0 ? state.careerRatingSum / state.careerMatches : 6.6;
  const ageMultiplier =
    state.age <= 20
      ? 1.25
      : state.age <= 25
      ? 1.4
      : state.age <= 28
      ? 1.15
      : state.age <= 31
      ? 0.8
      : state.age <= 34
      ? 0.5
      : 0.3;

  const base = Math.pow(Math.max(1, level - 48), 2.0) * 18000;
  const ratingBonus = 1 + Math.max(-0.2, (avgRating - 6.5) * 0.25);
  const trophyBonus = 1 + Math.min(0.5, state.trophies.length * 0.06);
  const selecaoBonus = 1 + Math.min(0.35, state.selecaoCaps * 0.03);

  return Math.max(50_000, Math.round((base * ageMultiplier * ratingBonus * trophyBonus * selecaoBonus * (state.marketValueModifier ?? 1)) / 50000) * 50000);
}

export function formatCurrencyCompact(value: number): string {
  if (value >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toFixed(1).replace('.', ',')} mi`;
  }
  if (value >= 1000) {
    return `R$ ${Math.round(value / 1000)} mil`;
  }
  return `R$ ${value.toLocaleString('pt-BR')}`;
}

export function getSeasonProgress(state: CareerState): {
  played: number;
  total: number;
  remaining: number;
  percent: number;
} {
  const playerFixtures = state.fixtures.filter((f) => {
    const involvesPlayer = f.homeClubId === state.clubId || f.awayClubId === state.clubId;
    if (!involvesPlayer) return false;
    if (f.competition === 'COPA' && state.cupEliminated && !f.played) return false;
    if (
      f.competition === 'CONTINENTAL' &&
      (!state.continentalQualified || state.continentalEliminated) &&
      !f.played
    ) {
      return false;
    }
    return true;
  });
  const total = Math.max(1, playerFixtures.length);
  const played = playerFixtures.filter((f) => f.played).length;
  const remaining = Math.max(0, total - played);
  const percent = Math.round((played / total) * 100);
  return { played, total, remaining, percent };
}

export function getPositionLabel(position: Position): string {
  switch (position) {
    case 'ATA':
      return 'Atacante';
    case 'MEI':
      return 'Meia-Armador';
    case 'VOL':
      return 'Volante';
    case 'ZAG':
      return 'Zagueiro';
    case 'GOL':
      return 'Goleiro';
  }
}

export function getArchetypeLabel(archetype: Archetype): string {
  switch (archetype) {
    case 'COPEIRO':
      return 'Copeiro Nato';
    case 'ARTILHEIRO':
      return 'Artilheiro Frio';
    case 'MAESTRO':
      return 'Maestro Clássico';
    case 'MURALHA':
      return 'Muralha Defensiva';
  }
}

function getBaseStats(position: Position, archetype: Archetype): PlayerStats {
  const base: Record<Position, PlayerStats> = {
    ATA: { attacking: 68, creativity: 58, defending: 38, technical: 64, tactical: 61, stamina: 60 },
    MEI: { attacking: 61, creativity: 68, defending: 45, technical: 66, tactical: 62, stamina: 60 },
    VOL: { attacking: 52, creativity: 63, defending: 66, technical: 59, tactical: 65, stamina: 60 },
    ZAG: { attacking: 43, creativity: 54, defending: 68, technical: 52, tactical: 65, stamina: 60 },
    GOL: { attacking: 35, creativity: 52, defending: 70, technical: 54, tactical: 66, stamina: 60 },
  };
  const s = { ...base[position] };
  if (archetype === 'COPEIRO') {
    s.tactical += 7;
    s.attacking += 3;
  } else if (archetype === 'ARTILHEIRO') {
    s.attacking += 7;
    s.technical += 2;
  } else if (archetype === 'MAESTRO') {
    s.creativity += 7;
    s.technical += 3;
  } else if (archetype === 'MURALHA') {
    s.defending += 7;
    s.tactical += 3;
  }
  return s;
}

function buildRoundRobinFixtures(
  clubs: Club[],
  leagueId: LeagueId,
  season: number
): Fixture[] {
  const ids: Array<string | null> = clubs.map((club) => club.id);
  if (ids.length < 2) return [];
  if (ids.length % 2 !== 0) ids.push(null);
  const rotation = [...ids];
  const roundsPerLeg = rotation.length - 1;
  const firstLegPairings: Array<Array<{ home: string; away: string }>> = [];
  const competitionName = getDivisionName(leagueId, clubs[0]?.division ?? 1);

  // Circle method: every club meets every other club once in the first half.
  for (let roundIndex = 0; roundIndex < roundsPerLeg; roundIndex += 1) {
    const roundPairings: Array<{ home: string; away: string }> = [];
    for (let index = 0; index < rotation.length / 2; index += 1) {
      const first = rotation[index];
      const second = rotation[rotation.length - 1 - index];
      if (!first || !second) continue;
      const firstHosts = (roundIndex + index) % 2 === 0;
      roundPairings.push({ home: firstHosts ? first : second, away: firstHosts ? second : first });
    }
    firstLegPairings.push(roundPairings);

    const fixed = rotation[0];
    const rest = rotation.slice(1);
    const last = rest.pop()!;
    rotation.splice(0, rotation.length, fixed!, last, ...rest);
  }

  const fixtures: Fixture[] = [];
  for (let leg = 0; leg < 2; leg += 1) {
    for (let roundIndex = 0; roundIndex < roundsPerLeg; roundIndex += 1) {
      const matchday = leg * roundsPerLeg + roundIndex + 1;
      // Odd slots are weekend league rounds; even slots are reserved for midweek cups.
      const calendarSlot = (matchday - 1) * 2 + 1;
      const scheduledDay = (matchday - 1) * 7;
      for (const pairing of firstLegPairings[roundIndex]) {
        const home = leg === 0 ? pairing.home : pairing.away;
        const away = leg === 0 ? pairing.away : pairing.home;
        fixtures.push({
          id: `s${season}-md${matchday}-${home}-${away}`,
          round: calendarSlot,
          competition: 'LIGA',
          competitionName,
          stageLabel: `${matchday}ª Rodada`,
          homeClubId: home,
          awayClubId: away,
          isKnockout: false,
          played: false,
          scheduledDay,
          homeGoals: 0,
          awayGoals: 0,
        });
      }
    }
  }
  return fixtures;
}

/**
 * Calendar slots are encoded in `round`: odd slots are weekend league rounds;
 * even slots are midweek cup/continental matches between two league rounds.
 */
function getCanonicalFixtureCalendarDay(fixture: Fixture): number {
  const round = Math.max(1, Math.floor(Number.isFinite(fixture.round) ? fixture.round : 1));
  if (fixture.competition === 'LIGA') {
    // New calendars use odd slots (1, 3, 5...). Legacy league saves used 1, 2, 3...
    return round % 2 === 1 ? Math.floor((round - 1) / 2) * 7 : (round - 1) * 7;
  }
  if (round >= 2 && round % 2 === 0) {
    const matchdayBefore = round / 2;
    return Math.max(0, (matchdayBefore - 1) * 7 + 3);
  }
  return Math.max(0, (round - 1) * 7 + 3);
}

/** Legacy fixtures did not store dates and used sequential round numbers. */
function getFixtureCalendarDay(fixture: Fixture): number {
  return typeof fixture.scheduledDay === 'number' && Number.isFinite(fixture.scheduledDay)
    ? Math.max(0, fixture.scheduledDay)
    : Math.max(0, (Math.max(1, fixture.round) - 1) * 7);
}

/**
 * Fixes the old midweek offset in existing saves without changing completed
 * fixtures or match history. If a stale upcoming date is already behind the
 * player's last played date, it is moved forward while preserving sensible
 * rest windows (3 days into a midweek cup, 4 days back to the weekend round).
 */
function normalizeUpcomingFixtureCalendar(
  fixtures: Fixture[],
  playerClubId: string,
  lastPlayedDay?: number
): Fixture[] {
  const usesInterleavedCalendarSlots = fixtures.some((fixture) =>
    fixture.competition === 'LIGA' &&
    fixture.round >= 3 &&
    fixture.round % 2 === 1 &&
    fixture.stageLabel === `${(fixture.round + 1) / 2}ª Rodada`
  );
  const normalized = fixtures.map((fixture) => {
    if (fixture.played) return fixture;
    if (
      usesInterleavedCalendarSlots &&
      fixture.competition !== 'LIGA' &&
      fixture.round >= 2 &&
      fixture.round % 2 === 0
    ) {
      return { ...fixture, scheduledDay: getCanonicalFixtureCalendarDay(fixture) };
    }
    return fixture;
  });

  const latestPlayed = normalized
    .filter((fixture) => fixture.played && (fixture.homeClubId === playerClubId || fixture.awayClubId === playerClubId))
    .sort((a, b) => getFixtureCalendarDay(b) - getFixtureCalendarDay(a))[0];
  let previousDay = Math.max(
    typeof lastPlayedDay === 'number' && Number.isFinite(lastPlayedDay) ? lastPlayedDay : -1,
    latestPlayed ? getFixtureCalendarDay(latestPlayed) : -1
  );
  let previousCompetition = latestPlayed?.competition;

  const upcoming = normalized
    .filter((fixture) => !fixture.played && (fixture.homeClubId === playerClubId || fixture.awayClubId === playerClubId))
    .sort((a, b) => a.round - b.round || getFixtureCalendarDay(a) - getFixtureCalendarDay(b));
  const dayOverrides = new Map<string, number>();

  for (const fixture of upcoming) {
    let day = getFixtureCalendarDay(fixture);
    if (day <= previousDay) {
      const minimumGap = previousCompetition === 'LIGA' && fixture.competition !== 'LIGA'
        ? 3
        : previousCompetition !== 'LIGA' && fixture.competition === 'LIGA'
          ? 4
          : fixture.competition === 'LIGA'
            ? 7
            : 7;
      day = previousDay + minimumGap;
    }
    dayOverrides.set(fixture.id, day);
    previousDay = day;
    previousCompetition = fixture.competition;
  }

  return normalized
    .map((fixture) => dayOverrides.has(fixture.id)
      ? { ...fixture, scheduledDay: dayOverrides.get(fixture.id)! }
      : fixture)
    .sort((a, b) => getFixtureCalendarDay(a) - getFixtureCalendarDay(b) || a.round - b.round);
}

function reserveMidweekSlots(
  totalLeagueMatchdays: number,
  desiredAfterMatchdays: number[],
  used: Set<number>
): number[] {
  const selected: number[] = [];
  for (const desired of desiredAfterMatchdays) {
    const safeDesired = clamp(Math.round(desired), 1, Math.max(1, totalLeagueMatchdays - 1));
    let chosen = safeDesired;
    for (let offset = 0; offset < totalLeagueMatchdays; offset += 1) {
      const candidates = offset === 0 ? [safeDesired] : [safeDesired - offset, safeDesired + offset];
      const available = candidates.find((candidate) =>
        candidate >= 1 && candidate < totalLeagueMatchdays && !used.has(candidate)
      );
      if (available !== undefined) {
        chosen = available;
        break;
      }
    }
    used.add(chosen);
    selected.push(chosen);
  }
  return selected;
}

function pickOpponent(
  excludeId: string,
  pool: Club[],
  rng: () => number
): Club {
  const candidates = pool.filter((c) => c.id !== excludeId);
  return candidates[Math.floor(rng() * candidates.length)] ?? pool[0];
}

export function generateSeasonSchedule(
  leagueId: LeagueId,
  playerClubId: string,
  season: number,
  qualifiedContinental: boolean,
  rng: () => number = cryptoRandom,
  continentalCompetitionName?: string,
): { fixtures: Fixture[]; standings: LeagueRow[] } {
  const leagueMeta = getLeagueMeta(leagueId);
  const playerDivision = getClubById(playerClubId).division;
  const leagueClubs = getClubsByLeague(leagueId, playerDivision);
  const cupPool = getClubsByLeague(leagueId);
  const leagueFixtures = buildRoundRobinFixtures(leagueClubs, leagueId, season);
  const totalLeagueMatchdays = Math.max(2, (leagueClubs.length % 2 === 0 ? leagueClubs.length - 1 : leagueClubs.length) * 2);
  const usedMidweeks = new Set<number>();

  const standings: LeagueRow[] = leagueClubs.map((c) => ({
    clubId: c.id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    points: 0,
  }));

  const elitePool = [...cupPool].filter((club) => club.division === 1).sort((a, b) => b.prestige - a.prestige).slice(0, 5);
  const cupDrawPool = cupPool.length >= 2 ? cupPool : leagueClubs;
  const cupAfterMatchdays = reserveMidweekSlots(
    totalLeagueMatchdays,
    [totalLeagueMatchdays * 0.10, totalLeagueMatchdays * 0.35, totalLeagueMatchdays * 0.66, totalLeagueMatchdays * 0.90],
    usedMidweeks
  );
  const cupStages: Array<{ afterMatchday: number; label: string; pool: Club[] }> = [
    { afterMatchday: cupAfterMatchdays[0], label: 'Oitavas de Final', pool: cupDrawPool },
    { afterMatchday: cupAfterMatchdays[1], label: 'Quartas de Final', pool: cupDrawPool },
    { afterMatchday: cupAfterMatchdays[2], label: 'Semifinal', pool: elitePool },
    { afterMatchday: cupAfterMatchdays[3], label: 'Grande Final', pool: elitePool },
  ];

  const cupFixtures: Fixture[] = cupStages.map((stage, idx) => {
    const opp = pickOpponent(playerClubId, stage.pool, rng);
    const isHome = idx % 2 === 0 ? rng() > 0.45 : true;
    const round = stage.afterMatchday * 2;
    return {
      id: `s${season}-copa-slot${round}`,
      round,
      competition: 'COPA',
      competitionName: leagueMeta.cupName,
      stageLabel: stage.label,
      homeClubId: isHome ? playerClubId : opp.id,
      awayClubId: isHome ? opp.id : playerClubId,
      isKnockout: true,
      played: false,
      scheduledDay: (stage.afterMatchday - 1) * 7 + 3,
      homeGoals: 0,
      awayGoals: 0,
    };
  });

  let continentalFixtures: Fixture[] = [];
  if (qualifiedContinental) {
    const continentalAfterMatchdays = reserveMidweekSlots(
      totalLeagueMatchdays,
      [totalLeagueMatchdays * 0.22, totalLeagueMatchdays * 0.78],
      usedMidweeks
    );
    if (leagueId === 'BRASILEIRAO_A') {
      continentalFixtures = [
        {
          id: `s${season}-cont-slot${continentalAfterMatchdays[0] * 2}`,
          round: continentalAfterMatchdays[0] * 2,
          competition: 'CONTINENTAL',
          competitionName: continentalCompetitionName || leagueMeta.continentalName,
          stageLabel: leagueMeta.continentalStageLabel,
          homeClubId: CONTINENTAL_RIVALS[0].id,
          awayClubId: playerClubId,
          isKnockout: true,
          played: false,
          scheduledDay: (continentalAfterMatchdays[0] - 1) * 7 + 3,
          homeGoals: 0,
          awayGoals: 0,
        },
        {
          id: `s${season}-cont-slot${continentalAfterMatchdays[1] * 2}`,
          round: continentalAfterMatchdays[1] * 2,
          competition: 'CONTINENTAL',
          competitionName: continentalCompetitionName || leagueMeta.continentalName,
          stageLabel: 'Final Única',
          homeClubId: playerClubId,
          awayClubId: CONTINENTAL_RIVALS[1].id,
          isKnockout: true,
          played: false,
          scheduledDay: (continentalAfterMatchdays[1] - 1) * 7 + 3,
          homeGoals: 0,
          awayGoals: 0,
        },
      ];
    } else {
      const europeanGiants = CLUBS.filter(
        (c) => c.leagueId !== 'BRASILEIRAO_A' && c.leagueId !== leagueId && c.prestige >= 88
      );
      const semiOpp = pickOpponent(playerClubId, europeanGiants, rng);
      const finalCandidates = europeanGiants.filter((c) => c.id !== semiOpp.id);
      const finalOpp = pickOpponent(
        playerClubId,
        finalCandidates.length > 0 ? finalCandidates : europeanGiants,
        rng
      );
      continentalFixtures = [
        {
          id: `s${season}-cont-slot${continentalAfterMatchdays[0] * 2}`,
          round: continentalAfterMatchdays[0] * 2,
          competition: 'CONTINENTAL',
          competitionName: continentalCompetitionName || leagueMeta.continentalName,
          stageLabel: leagueMeta.continentalStageLabel,
          homeClubId: semiOpp.id,
          awayClubId: playerClubId,
          isKnockout: true,
          played: false,
          scheduledDay: (continentalAfterMatchdays[0] - 1) * 7 + 3,
          homeGoals: 0,
          awayGoals: 0,
        },
        {
          id: `s${season}-cont-slot${continentalAfterMatchdays[1] * 2}`,
          round: continentalAfterMatchdays[1] * 2,
          competition: 'CONTINENTAL',
          competitionName: continentalCompetitionName || leagueMeta.continentalName,
          stageLabel: 'Final Única',
          homeClubId: playerClubId,
          awayClubId: finalOpp.id,
          isKnockout: true,
          played: false,
          scheduledDay: (continentalAfterMatchdays[1] - 1) * 7 + 3,
          homeGoals: 0,
          awayGoals: 0,
        },
      ];
    }
  }

  const allFixtures = [...leagueFixtures, ...cupFixtures, ...continentalFixtures].sort(
    (a, b) => getFixtureCalendarDay(a) - getFixtureCalendarDay(b) || a.round - b.round
  );

  return { fixtures: allFixtures, standings };
}

/**
 * Assigns a realistic continental tier from the final league position. These
 * tiers are used to generate actual seasonal fixtures and are saved by name,
 * so the season history can report Champions/Europa/Conference/Libertadores
 * separately instead of treating every European qualifier as a Champions run.
 */
export function getContinentalCompetitionForPosition(
  leagueId: LeagueId,
  division: number,
  leaguePosition: number,
  wonDomesticCup = false,
): string | undefined {
  if (division !== 1 || leaguePosition < 1) return undefined;
  if (leagueId === 'BRASILEIRAO_A') {
    if (leaguePosition <= 4 || wonDomesticCup) return 'Copa Libertadores';
    if (leaguePosition <= 8) return 'Copa Sul-Americana';
    return undefined;
  }
  if (leaguePosition <= 4) return 'UEFA Champions League';
  if (leaguePosition === 5 || wonDomesticCup) return 'UEFA Europa League';
  if (leaguePosition === 6) return 'UEFA Conference League';
  return undefined;
}

export function createInitialCareer(
  config: {
    playerName: string;
    nationality?: string;
    naturalidade?: string;
    kitNumber?: number;
    preferredFoot?: PreferredFoot;
    height?: number;
    birthDate?: string;
    agentName?: string;
    position: Position;
    archetype: Archetype;
    startingClubId?: string;
  },
  rng: () => number = cryptoRandom
): CareerState {
  const defaultKitByPos: Record<Position, number> = {
    ATA: 9,
    MEI: 10,
    VOL: 5,
    ZAG: 3,
    GOL: 1,
  };
  const defaultHeightByPos: Record<Position, number> = {
    ATA: 184,
    MEI: 178,
    VOL: 182,
    ZAG: 188,
    GOL: 192,
  };

  const requestedClubId = config.startingClubId ?? 'anapolis';
  const club = getClubById(requestedClubId);
  const leagueMeta = getLeagueMeta(club.leagueId);
  const stats = getBaseStats(config.position, config.archetype);
  const { fixtures, standings } = generateSeasonSchedule(
    club.leagueId,
    club.id,
    1,
    false,
    rng
  );

  const cleanName = config.playerName.trim() || 'Matheus Costa';
  const cleanNat = config.nationality?.trim() || 'Brasil';
  const cleanNaturalidade = config.naturalidade?.trim() || cleanNat;
  const kitNumber =
    typeof config.kitNumber === 'number' && config.kitNumber >= 1 && config.kitNumber <= 99
      ? Math.floor(config.kitNumber)
      : (defaultKitByPos[config.position] ?? 10);
  const preferredFoot = config.preferredFoot || 'Destro';
  const height =
    typeof config.height === 'number' && config.height >= 150 && config.height <= 215
      ? Math.floor(config.height)
      : (defaultHeightByPos[config.position] ?? 182);
  const birthDate = config.birthDate?.trim() || '07 SET 2007';
  const agentName = config.agentName?.trim() || 'Desconhecido';

  return {
    id: `career-${Math.floor(rng() * 1e9)}`,
    playerName: cleanName,
    nationality: cleanNat,
    naturalidade: cleanNaturalidade,
    kitNumber,
    preferredFoot,
    height,
    birthDate,
    agentName,
    position: config.position,
    archetype: config.archetype,
    age: 17,
    season: 1,
    round: 1,
    seasonMode: 'TRADITIONAL',
    compactManualMatches: 0,
    clubId: club.id,
    weeklySalary: estimateWeeklySalaryBRL({ club, playerLevel: getPlayerLevel(stats, config.position), role: getSquadRoleProjection(club.id, config.position, getPlayerLevel(stats, config.position)), averageRating: 6.6, age: 17, position: config.position }),
    contractYearsLeft: 2,
    contractDecisionRequired: false,
    balance: 12000,
    energy: 95,
    morale: 76,
    teamChemistry: 52,
    fanTrust: 55,
    coachTrust: 62,
    selecaoCaps: 0,
    selecaoGoals: 0,
    stats,
    xp: 0,
    training: createInitialTrainingState(),
    specialSkills: getInitialSpecialSkills(config.position, stats, height),
    specialSkillPoints: 0,
    seasonMatches: 0,
    seasonMinutesPlayed: 0,
    seasonGoals: 0,
    seasonAssists: 0,
    seasonCleanSheets: 0,
    seasonRatingSum: 0,
    seasonAttacking: emptyAttackingMetrics(),
    seasonCreativity: emptyCreativityMetrics(),
    seasonDefending: emptyDefendingMetrics(),
    careerMatches: 0,
    careerMinutesPlayed: 0,
    careerGoals: 0,
    careerAssists: 0,
    careerCleanSheets: 0,
    careerRatingSum: 0,
    careerAttacking: emptyAttackingMetrics(),
    careerCreativity: emptyCreativityMetrics(),
    careerDefending: emptyDefendingMetrics(),
    knockoutGoals: 0,
    motmCount: 0,
    recentForm: [],
    recentRatings: [],
    recentActionKeys: [],
    recentChoiceActionKeys: [],
    recentChoiceLabels: [],
    fixtures,
    standings,
    cupEliminated: false,
    cupStage: 1,
    continentalQualified: false,
    continentalEliminated: true,
    continentalStage: 1,
    trophies: [],
    history: [],
    clubStints: [buildInitialClubStint(club, 1, 17, 'start')],
    offers: [],
    worldTransfers: [],
    news: [
      {
        id: 'news-init-1',
        season: 1,
        round: 1,
        title: `Promessa da base sobe ao profissional no ${club.name}`,
        body: `Aos 17 anos, ${cleanName} assina seu primeiro contrato na ${getDivisionName(club.leagueId, club.division)} como ${getPositionLabel(
          config.position
        )} e já chama atenção pela mentalidade ${getArchetypeLabel(config.archetype)}.`,
        category: 'IMPRENSA',
      },
    ],
    retired: false,
  };
}


/**
 * Creates a fully randomized player profile while keeping only name and position
 * supplied by the user. All random decisions live in the engine so the mode is
 * reproducible in tests and does not depend on UI-side randomization.
 */
export function createRandomCareer(
  config: { playerName: string; position: Position },
  rng: () => number = cryptoRandom
): CareerState {
  const pick = <T,>(items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  const randomInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const archetypes: Archetype[] = ['COPEIRO', 'ARTILHEIRO', 'MAESTRO', 'MURALHA'];
  const agentNames = ['Rui Fernandes', 'Marcos Vidal', 'André Bastos', 'Sérgio Monteiro', 'Lucas Nascimento', 'Daniel Costa', 'Henrique Almeida', 'Paulo Mendes'];
  const archetype = pick(archetypes);
  const agentName = pick(agentNames);
  const origin = pick(PLAYER_ORIGINS);
  const club = pick(CLUBS);
  const age = randomInt(17, 35);
  const footRoll = rng();
  const preferredFoot: PreferredFoot = footRoll < 0.46 ? 'Destro' : footRoll < 0.92 ? 'Canhoto' : 'Ambidestro';
  const baseStats = getBaseStats(config.position, archetype);
  const randomStat = (base: number) => Math.round(clamp(base + randomInt(-17, 17), 25, 95));
  const stats: PlayerStats = {
    attacking: randomStat(baseStats.attacking),
    creativity: randomStat(baseStats.creativity),
    defending: randomStat(baseStats.defending),
    technical: randomStat(baseStats.technical),
    tactical: randomStat(baseStats.tactical),
    stamina: randomStat(baseStats.stamina),
  };

  const heightRanges: Record<Position, [number, number]> = {
    ATA: [166, 196],
    MEI: [162, 192],
    VOL: [168, 198],
    ZAG: [176, 203],
    GOL: [182, 207],
  };
  const [minHeight, maxHeight] = heightRanges[config.position];
  const height = randomInt(minHeight, maxHeight);
  const kitNumber = randomInt(1, 99);
  const day = randomInt(1, 28);
  const monthIndex = randomInt(0, 11);
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const birthDate = `${String(day).padStart(2, '0')} ${months[monthIndex]} ${2026 - age}`;
  const marketValueModifier = Math.round((0.75 + rng() * 0.7) * 100) / 100;

  const career = createInitialCareer({
    playerName: config.playerName,
    position: config.position,
    archetype,
    startingClubId: club.id,
    nationality: origin.country,
    naturalidade: origin.value,
    preferredFoot,
    height,
    birthDate,
    agentName,
    kitNumber,
  }, rng);

  const playerLevel = getPlayerLevel(stats, config.position);
  const projectedRole = getSquadRoleProjection(club.id, config.position, playerLevel);
  const weeklySalary = estimateWeeklySalaryBRL({
    club,
    playerLevel,
    role: projectedRole,
    averageRating: 6.6,
    age,
    position: config.position,
  });

  return {
    ...career,
    age,
    stats,
    archetype,
    nationality: origin.country,
    naturalidade: origin.value,
    preferredFoot,
    height,
    birthDate,
    agentName,
    kitNumber,
    clubId: club.id,
    weeklySalary,
    marketValueModifier,
    specialSkills: getInitialSpecialSkills(config.position, stats, height),
    clubStints: [buildInitialClubStint(club, 1, age, 'random')],
    news: career.news.map((item) => ({
      ...item,
      title: `Novo jogador chega ao ${club.name}`,
      body: `Aos ${age} anos, ${config.playerName.trim()} inicia sua trajetória no ${getDivisionName(club.leagueId, club.division)} como ${getPositionLabel(config.position)}. Seu perfil, atributos e condições contratuais foram definidos pelo gerador aleatório.`,
    })),
  };
}

export function sortStandings(standings: LeagueRow[]): LeagueRow[] {
  return [...standings].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    return b.gf - a.gf;
  });
}

export function getNextPlayableFixture(state: CareerState): Fixture | null {
  if (state.retired) return null;
  const available = state.fixtures.filter((f) => {
    if (f.played) return false;
    const involvesPlayer = f.homeClubId === state.clubId || f.awayClubId === state.clubId;
    if (!involvesPlayer) return false;
    if (f.competition === 'COPA' && state.cupEliminated) return false;
    if (
      f.competition === 'CONTINENTAL' &&
      (!state.continentalQualified || state.continentalEliminated)
    ) {
      return false;
    }
    return true;
  });
  return available.sort(
    (a, b) => getFixtureCalendarDay(a) - getFixtureCalendarDay(b) || a.round - b.round
  )[0] ?? null;
}

/**
 * Returns the number of manually controlled fixtures in the current compact
 * season. The persisted counter remains the fast path; fixture markers make
 * the UI resilient to older saves where the counter and played fixtures drifted.
 */
export function getCompactManualMatchCount(state: CareerState): number {
  const markedFixtures = state.fixtures.filter((fixture) =>
    fixture.playedByUser &&
    (fixture.homeClubId === state.clubId || fixture.awayClubId === state.clubId)
  ).length;
  return Math.min(
    COMPACT_SEASON_MANUAL_MATCH_TARGET,
    Math.max(state.compactManualMatches ?? 0, markedFixtures)
  );
}

export function isCompactSeasonReady(state: CareerState): boolean {
  return state.seasonMode === 'COMPACT' &&
    getCompactManualMatchCount(state) >= COMPACT_SEASON_MANUAL_MATCH_TARGET;
}

export function setCareerSeasonMode(
  state: CareerState,
  seasonMode: 'TRADITIONAL' | 'COMPACT'
): CareerState {
  if (state.seasonMode === seasonMode) return state;
  return {
    ...state,
    seasonMode,
    compactManualMatches: 0,
    fixtures: state.fixtures.map((fixture) => ({ ...fixture, playedByUser: false })),
  };
}



export function calculateDecisionSuccessRate(
  statValue: number,
  primaryAttributeValue: number,
  energy: number,
  isKnockout: boolean,
  archetype: Archetype,
  minute: number
): number {
  let rate = 30 + (statValue - 50) * 0.85;
  if (energy < 40) rate -= 10;
  else if (energy >= 80) rate += 4;

  // Mística Copeira: shines in knockouts and late minutes (75'+)
  if (isKnockout || minute >= 75) {
    const clutchBonus = (primaryAttributeValue - 55) * 0.35 + (archetype === 'COPEIRO' ? 11 : 0);
    rate += clutchBonus;
  }

  return Math.round(clamp(rate, 18, 94));
}

const MATCH_STARTING_SHAPE: Array<{ position: Position; count: number }> = [
  { position: 'GOL', count: 1 }, { position: 'ZAG', count: 4 },
  { position: 'VOL', count: 2 }, { position: 'MEI', count: 1 }, { position: 'ATA', count: 3 },
];

function selectMatchStartingXI(roster: WorldPlayer[]): WorldPlayer[] {
  return MATCH_STARTING_SHAPE.flatMap(({ position, count }) => roster
    .filter((player) => player.position === position)
    .sort((a, b) => getManagerSelectionScore(b) - getManagerSelectionScore(a) || a.name.localeCompare(b.name))
    .slice(0, count));
}

function buildTeamSubstitutionPlan(
  clubId: string,
  side: 'HOME' | 'AWAY',
  state: CareerState,
  rng: () => number,
  careerTeam: boolean,
  careerSubMinute: number,
): { plan: MatchSubstitution[]; starters: WorldPlayer[] } {
  const roster = getCurrentSquadPlayers(clubId, state.worldTransfers ?? [], state.worldPlayerDevelopment ?? {});
  const starters = selectMatchStartingXI(roster);
  const plan: MatchSubstitution[] = [];
  let bench = roster.filter((player) => !starters.some((starter) => starter.id === player.id));
  const usedOutgoing = new Set<string>();
  const usedIncoming = new Set<string>();

  if (careerTeam) {
    const displaced = starters
      .filter((player) => player.position === state.position)
      .sort((a, b) => a.overall - b.overall || a.name.localeCompare(b.name))[0];
    if (displaced) {
      starters.splice(starters.findIndex((player) => player.id === displaced.id), 1);
      bench.push(displaced);
      const incoming = bench
        .filter((player) => player.position === state.position)
        .sort((a, b) => b.overall - a.overall || a.name.localeCompare(b.name))[0];
      if (incoming && careerSubMinute < 90) {
        usedIncoming.add(incoming.id);
        plan.push({
          id: `sub-${side}-career`, minute: Math.max(55, Math.min(89, Math.round(careerSubMinute))), team: side,
          outgoingPlayerId: `career:${state.id}`, outgoingPlayerName: state.playerName,
          incomingPlayerId: incoming.id, incomingPlayerName: incoming.name, position: state.position, careerPlayer: true,
        });
      }
    }
  }

  const candidatePositions: Position[] = ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'];
  const minuteSlots = [58, 64, 70, 76, 82];
  // Keep a five-change team limit. When the career player already has a
  // scheduled change, reserve one slot for it; otherwise the AI may use all five.
  const careerChangeScheduled = plan.some((entry) => entry.careerPlayer);
  const substitutionCount = Math.min(careerChangeScheduled ? 4 : 5, minuteSlots.length);
  for (let index = 0; index < substitutionCount; index += 1) {
    const availablePairs = candidatePositions.flatMap((position) => {
      const outgoing = starters
        .filter((player) => player.position === position && !usedOutgoing.has(player.id))
        .sort((a, b) => a.overall - b.overall)[0];
      const incoming = bench
        .filter((player) => player.position === position && !usedIncoming.has(player.id))
        .sort((a, b) => b.overall - a.overall)[0];
      return outgoing && incoming ? [{ position, outgoing, incoming }] : [];
    });
    if (!availablePairs.length) break;
    const choice = availablePairs[Math.floor(rng() * availablePairs.length)];
    usedOutgoing.add(choice.outgoing.id);
    usedIncoming.add(choice.incoming.id);
    const minute = minuteSlots[index] + Math.floor(rng() * 3);
    plan.push({
      id: `sub-${side}-${index + 1}`, minute, team: side,
      outgoingPlayerId: choice.outgoing.id, outgoingPlayerName: choice.outgoing.name,
      incomingPlayerId: choice.incoming.id, incomingPlayerName: choice.incoming.name,
      position: choice.position,
    });
  }

  return { plan: plan.sort((a, b) => a.minute - b.minute), starters };
}

function pitchPositionForActor(
  position: Position,
  random: () => number,
  side: 'HOME' | 'AWAY',
  minute: number,
  ballX: number,
  ballY: number,
  previous?: { x: number; y: number },
) {
  const bands: Record<Position, [number, number]> = {
    GOL: [5, 18], ZAG: [18, 40], VOL: [30, 58], MEI: [42, 76], ATA: [62, 94],
  };
  const [minX, maxX] = bands[position];
  const localX = minX + random() * (maxX - minX);
  const attackDirection = getTeamAttackingDirection(side === 'HOME', minute);
  const tacticalX = attackDirection > 0 ? localX : 100 - localX;
  const targetX = clamp(ballX * 0.58 + tacticalX * 0.42, 3, 97);
  const targetY = clamp(ballY * 0.60 + (8 + random() * 84) * 0.40, 4, 96);
  // Keep the same three RNG draws per action as the previous engine so adding
  // spatial coordinates does not change match outcomes or player ratings.
  const noise = (random() - 0.5) * 5;
  // Every minute advances a persistent on-pitch coordinate. The point follows
  // the live ball while retaining player movement and positional discipline.
  const x = previous ? previous.x * 0.56 + targetX * 0.44 : targetX;
  const y = previous ? previous.y * 0.52 + targetY * 0.48 : targetY;
  return {
    x: Math.round(clamp(x + noise, 2, 98) * 10) / 10,
    y: Math.round(clamp(y + noise, 2, 98) * 10) / 10,
  };
}

function trackActorPosition(
  actor: { id: string; position: Position },
  side: 'HOME' | 'AWAY',
  minute: number,
  ballX: number,
  ballY: number,
  previous?: { x: number; y: number },
): { x: number; y: number } {
  const bands: Record<Position, [number, number]> = {
    GOL: [5, 18], ZAG: [18, 40], VOL: [30, 58], MEI: [42, 76], ATA: [62, 94],
  };
  const [minX, maxX] = bands[actor.position];
  const identityPhase = [...actor.id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 6283, 7) / 1000;
  const lanePhase = identityPhase + minute * 0.105;
  const localX = minX + (maxX - minX) * (0.5 + Math.sin(minute * 0.075 + identityPhase) * 0.22);
  const attackingDirection = getTeamAttackingDirection(side === 'HOME', minute);
  const tacticalX = attackingDirection > 0 ? localX : 100 - localX;
  const targetX = clamp(ballX * 0.46 + tacticalX * 0.54, 3, 97);
  const roleLane = actor.position === 'GOL' ? 50 : 50 + Math.sin(lanePhase) * (actor.position === 'ZAG' ? 20 : 31);
  const targetY = clamp(ballY * 0.54 + roleLane * 0.46, 4, 96);
  const x = previous ? previous.x * 0.58 + targetX * 0.42 : targetX;
  const y = previous ? previous.y * 0.58 + targetY * 0.42 : targetY;
  return { x: Math.round(clamp(x, 2, 98) * 10) / 10, y: Math.round(clamp(y, 2, 98) * 10) / 10 };
}

/**
 * Places a shot at the player's simulated position in the attacking half.
 * Scenario ball coordinates can still be near the centre circle even after a
 * shot decision is selected; the shot origin therefore follows the shooter's
 * own tracking sample and is constrained to a plausible shooting zone.
 */
function getShotOriginFromTracking(
  position: Position,
  playerIsHome: boolean,
  minute: number,
  trackedPoint: { x: number; y: number } | undefined,
  fallbackPoint: { x: number; y: number },
): { x: number; y: number } {
  const source = trackedPoint ?? fallbackPoint;
  const direction = getTeamAttackingDirection(playerIsHome, minute);
  const territory = direction === 1 ? source.x : 100 - source.x;
  const minimumTerritory: Record<Position, number> = {
    GOL: 50,
    ZAG: 64,
    VOL: 66,
    MEI: 68,
    ATA: 72,
  };
  const shootingTerritory = clamp(Math.max(territory, minimumTerritory[position]), 4, 96);
  return {
    x: Math.round((direction === 1 ? shootingTerritory : 100 - shootingTerritory) * 10) / 10,
    y: Math.round(clamp(source.y, 12, 88) * 10) / 10,
  };
}

function getCareerPlayerShotOrigin(
  match: LiveMatchState,
  state: CareerState,
  minute: number,
): { x: number; y: number } {
  const playerId = `career:${state.id}`;
  const latestTracking = [...(match.spatialActions ?? [])]
    .reverse()
    .find((action) => action.playerId === playerId && action.type === 'TOUCH' && action.minute <= minute);
  const trackedPoint = latestTracking ? { x: latestTracking.x, y: latestTracking.y } : match.playerPositions?.[playerId];
  return getShotOriginFromTracking(
    state.position,
    match.playerIsHome,
    minute,
    trackedPoint,
    { x: match.ballX, y: match.ballY },
  );
}

function getActiveMatchActors(
  match: LiveMatchState,
  state: CareerState,
  side: 'HOME' | 'AWAY',
  minute: number,
): Array<{ id: string; name: string; position: Position; overall: number }> {
  const clubId = side === 'HOME' ? match.homeClubId : match.awayClubId;
  const roster = getCurrentSquadPlayers(clubId, state.worldTransfers ?? [], state.worldPlayerDevelopment ?? {});
  const starters = selectMatchStartingXI(roster);
  const isCareerSide = (side === 'HOME') === match.playerIsHome;
  const actors = new Map(starters.map((player) => [player.id, {
    id: player.id, name: player.name, position: player.position, overall: player.overall,
  }]));
  if (isCareerSide) {
    const displaced = starters.filter((player) => player.position === state.position)
      .sort((a, b) => a.overall - b.overall)[0];
    if (displaced) actors.delete(displaced.id);
    actors.set(`career:${state.id}`, {
      id: `career:${state.id}`, name: state.playerName, position: state.position,
      overall: getPlayerLevel(state.stats, state.position),
    });
  }
  for (const substitution of (match.substitutions ?? []).filter((entry) => entry.team === side && entry.minute <= minute)) {
    actors.delete(substitution.outgoingPlayerId);
    const incoming = roster.find((player) => player.id === substitution.incomingPlayerId);
    if (incoming) actors.set(incoming.id, { id: incoming.id, name: incoming.name, position: incoming.position, overall: incoming.overall });
  }
  return [...actors.values()];
}

function generateMinuteSpatialActions(
  match: LiveMatchState,
  state: CareerState,
  minute: number,
  elapsedMinutes: number,
  rng: () => number,
): { actions: MatchSpatialAction[]; positions: Record<string, { x: number; y: number }> } {
  const actions: MatchSpatialAction[] = [];
  const positions = { ...(match.playerPositions ?? {}) };
  for (const side of ['HOME', 'AWAY'] as const) {
    const actors = getActiveMatchActors(match, state, side, minute);
    if (!actors.length) continue;
    // Record a position sample for every player currently on the pitch, not
    // only the small subset selected for an event in this simulation step.
    // Coordinates follow ball location, attacking direction, role lane and the
    // player's previous position; this is the engine's simulated tracking data.
    for (const actor of actors) {
      const point = trackActorPosition(actor, side, minute, match.ballX, match.ballY, positions[actor.id]);
      positions[actor.id] = point;
      actions.push({
        id: `sp-track-${match.fixtureId}-${Math.round(minute * 10)}-${side}-${actor.id}`,
        minute: Math.max(1, Math.min(90, Math.round(minute))),
        playerId: actor.id,
        playerName: actor.name,
        team: side,
        type: 'TOUCH',
        x: point.x,
        y: point.y,
      });
    }
    const possession = side === 'HOME' ? match.homePossession / 100 : 1 - match.homePossession / 100;
    const count = Math.max(1, Math.min(4, Math.round(elapsedMinutes * (0.45 + possession * 0.35) + rng() * 1.1)));
    for (let index = 0; index < count; index += 1) {
      const actor = actors[Math.floor(rng() * actors.length)];
      const roll = rng();
      const type = roll < 0.50 ? 'PASS'
        : roll < 0.66 ? 'TOUCH'
          : roll < 0.76 ? 'DRIBBLE'
            : roll < 0.84 ? 'TACKLE'
              : roll < 0.90 ? 'INTERCEPTION'
                : roll < 0.94 ? 'CLEARANCE'
                  : roll < 0.97 ? 'RECOVERY' : 'SHOT';
      const point = pitchPositionForActor(
        actor.position, rng, side, minute, match.ballX, match.ballY, positions[actor.id]
      );
      positions[actor.id] = point;
      const successful = rng() < Math.max(0.48, Math.min(0.96, 0.70 + (actor.overall - 60) * 0.004));
      const action: MatchSpatialAction = {
        id: `sp-${match.fixtureId}-${Math.round(minute * 10)}-${side}-${match.spatialActions?.length ?? 0}-${index}`,
        minute: Math.max(1, Math.min(90, Math.round(minute))),
        playerId: actor.id,
        playerName: actor.name,
        team: side,
        type,
        x: point.x,
        y: point.y,
      };
      if (type === 'PASS') {
        const forward = rng() < 0.55;
        const length = 4 + rng() * (successful ? 27 : 18);
        const direction = getTeamAttackingDirection(side === 'HOME', minute);
        action.endX = Math.max(2, Math.min(98, point.x + (forward ? direction * length : -direction * length * 0.45)));
        action.endY = Math.max(2, Math.min(98, point.y + (rng() - 0.5) * (successful ? 32 : 42)));
        action.successful = successful;
      } else if (type === 'DRIBBLE' || type === 'TACKLE' || type === 'INTERCEPTION' || type === 'CLEARANCE' || type === 'RECOVERY') {
        action.successful = successful;
      } else if (type === 'SHOT') {
        action.onTarget = rng() < (actor.position === 'ATA' ? 0.42 : 0.30);
        action.goal = false;
      }
      // Do not store this free-running decorative sample as a match event.
      // The maps are materialized against the final stat line in playerMatchMaps,
      // using the tracked TOUCH coordinates below as spatial samples. We still
      // evaluate the same branches and consume the same RNG draws here so this
      // presentation fix does not alter match simulation outcomes.
    }
  }
  return { actions, positions };
}

export function createMatchSession(
  state: CareerState,
  fixture: Fixture,
  rng: () => number = cryptoRandom
): LiveMatchState {
  const homeClub = getClubById(fixture.homeClubId);
  const awayClub = getClubById(fixture.awayClubId);
  const playerIsHome = fixture.homeClubId === state.clubId;
  const playerClub = playerIsHome ? homeClub : awayClub;
  const playerMinutesTarget = calculatePlayerMinutesForClub(state, playerClub, rng);
  const scheduledDay = getFixtureCalendarDay(fixture);
  const restDaysBeforeMatch = state.lastMatchDay === undefined
    ? 0
    : Math.max(0, scheduledDay - state.lastMatchDay);
  const energyAtKickoff = recoverEnergyBetweenMatches(state.energy, restDaysBeforeMatch, state.stats.stamina);
  const preMatchCondition = calculateMatchdayCondition({ ...state, energy: energyAtKickoff }, rng);
  const conditionProfile = getMatchConditionProfile(preMatchCondition);
  const teamChemistryAtKickoff = clamp(state.teamChemistry ?? 52, 15, 100);
  const homePlan = buildTeamSubstitutionPlan(homeClub.id, 'HOME', state, rng, playerIsHome, playerMinutesTarget);
  const awayPlan = buildTeamSubstitutionPlan(awayClub.id, 'AWAY', state, rng, !playerIsHome, playerMinutesTarget);

  return {
    fixtureId: fixture.id,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    playerIsHome,
    competition: fixture.competition,
    competitionName: fixture.competitionName,
    stageLabel: fixture.stageLabel,
    isKnockout: fixture.isKnockout,
    minute: 0,
    preMatchCondition,
    conditionRollBonus: conditionProfile.rollBonus,
    teamChemistryAtKickoff,
    energyAtKickoff,
    restDaysBeforeMatch,
    scheduledDay,
    playerMinutesTarget,
    minutesPlayed: 0,
    playerSubstituted: false,
    homeGoals: 0,
    awayGoals: 0,
    playerGoals: 0,
    playerAssists: 0,
    playerSaves: 0,
    playerKeyPlays: 0,
    playerRating: 6.5,
    playerRatingReady: false,
    ratingUpdatesCount: 0,
    playerRedCard: false,
    ratingFactors: emptyMatchRatingFactors(),
    playerAttacking: emptyAttackingMetrics(),
    playerCreativity: emptyCreativityMetrics(),
    playerDefending: emptyDefendingMetrics(),
    playerGoalkeeping: emptyGoalkeepingMetrics(),
    homeShots: 0,
    awayShots: 0,
    homePossession: 50,
    ballX: 50,
    ballY: 50,
    momentumByMinute: [],
    spatialActions: [],
    playerPositions: {},
    substitutionPlan: [...homePlan.plan, ...awayPlan.plan].sort((a, b) => a.minute - b.minute),
    substitutions: [],
    events: [
      {
        id: 'ev-kickoff',
        minute: 0,
        type: 'KICKOFF',
        team: 'NEUTRAL',
        text: `Apita o árbitro! Começa ${homeClub.name} x ${awayClub.name} (${fixture.competitionName} · ${fixture.stageLabel}).`,
      },
    ],
    tacticalLog: [],
    pendingDecision: null,
    lastDecisionRoll: null,
    lastDecisionOutcome: null,
    decisionMinutesTriggered: [],
    recentScenarioLabels: [],
    recentChoiceActionKeys: [],
    recentChoiceLabels: [],
    finished: false,
    isMotm: false,
    xpEarned: 15,
  };
}

function opposingSide(side: 'HOME' | 'AWAY'): 'HOME' | 'AWAY' {
  return side === 'HOME' ? 'AWAY' : 'HOME';
}

function pickMatchPlayerRecord(
  clubId: string,
  preferredPositions: Position[],
  match: LiveMatchState,
  state: CareerState,
  rng: () => number
) {
  const roster = getCurrentSquadPlayers(
    clubId,
    state.worldTransfers ?? [],
    state.worldPlayerDevelopment ?? {}
  );
  const side: 'HOME' | 'AWAY' = clubId === match.homeClubId ? 'HOME' : 'AWAY';
  const activeIds = new Set(getActiveMatchActors(match, state, side, match.minute).map((player) => player.id));
  const activeRoster = roster.filter((player) => activeIds.has(player.id));
  const positionalPlayers = activeRoster.filter((player) => preferredPositions.includes(player.position));
  const outfieldPlayers = activeRoster.filter((player) => player.position !== 'GOL');
  // Generated reserves are valid in-world players too. Excluding them was the
  // reason many simulated goals had no scorer when a roster lacked a real attacker.
  // If a roster has no attacker/midfielder, prefer any outfield player over its keeper.
  const candidates = positionalPlayers.length
    ? positionalPlayers
    : outfieldPlayers.length
      ? outfieldPlayers
      : activeRoster;
  if (!candidates.length) return null;
  return candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
}

function pickMatchPlayer(
  clubId: string,
  preferredPositions: Position[],
  match: LiveMatchState,
  state: CareerState,
  rng: () => number
): string | null {
  return pickMatchPlayerRecord(clubId, preferredPositions, match, state, rng)?.name ?? null;
}

/** Adds names from the active 2026/27 squad database to newly-created match events. */
export function addRealPlayerNamesToEvents(
  events: MatchEvent[],
  startIndex: number,
  match: LiveMatchState,
  state: CareerState,
  rng: () => number = cryptoRandom
): MatchEvent[] {
  const clubForSide = (side: 'HOME' | 'AWAY') => getClubById(side === 'HOME' ? match.homeClubId : match.awayClubId);
  const careerSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'HOME' : 'AWAY';
  const playerName = state.playerName.toLocaleLowerCase('pt-BR');

  return events.map((event, index) => {
    if (index < startIndex || event.team === 'NEUTRAL') return event;
    const eventSide = event.team as 'HOME' | 'AWAY';
    const textLower = event.text.toLocaleLowerCase('pt-BR');
    const mentionsCareerPlayer = textLower.includes(playerName);
    const voiceMatch = event.text.match(/((?:INSTINTO|VISÃO|LEITURA DEFENSIVA|TÉCNICA|LEITURA DE JOGO)\s+—\s*[\s\S]*)$/i);
    const attributeVoice = voiceMatch?.[1]?.trim();
    const isAttributeVoice = Boolean(attributeVoice);
    // Decision events already carry a complete local narration. Keep it intact
    // instead of appending a second, unrelated broadcast line. Goal events still
    // pass through below so an assister can receive the real scorer's name.
    if (event.playerInvolved && isAttributeVoice && event.type !== 'GOAL') return event;

    if (event.type === 'GOAL') {
      // An own goal belongs to the defending player, not to a scorer on the
      // team receiving the goal. Keep that identity explicit for the report.
      if (event.ownGoal) {
        return {
          ...event,
          scorerId: undefined,
          scorerName: undefined,
          text: event.ownGoalPlayerName
            ? `GOL CONTRA DE ${event.ownGoalPlayerName.toLocaleUpperCase('pt-BR')}! ${event.text}`
            : `GOL CONTRA! ${event.text}`,
        };
      }

      const isCareerTeamScoring = eventSide === careerSide;
      const isAssist = isCareerTeamScoring && mentionsCareerPlayer && /(assist|deixa o companheiro|deixa.*na cara do gol|bola enfiada)/i.test(event.text);
      const isDefensiveError = /não consegue conter|falha.*marcação|erro.*saída/i.test(event.text);
      if (event.playerInvolved && isCareerTeamScoring && mentionsCareerPlayer && !isAssist && !isDefensiveError) {
        return {
          ...event,
          scorerId: `career:${state.id}`,
          scorerName: state.playerName,
        };
      }

      const scoringSide = eventSide;
      const scorer = pickMatchPlayerRecord(clubForSide(scoringSide).id, ['ATA', 'MEI'], match, state, rng);
      if (!scorer) return event;
      const textWithoutVoice = attributeVoice
        ? event.text.slice(0, event.text.lastIndexOf(attributeVoice)).trim()
        : event.text;
      const detail = textWithoutVoice.replace(/^GOL(?:\s+DE|\s+do)?\s+[^!]*!\s*/i, '').trim();
      if (isAssist) {
        return {
          ...event,
          scorerId: scorer.id,
          scorerName: scorer.name,
          assisterId: `career:${state.id}`,
          assisterName: state.playerName,
          text: `GOL DE ${scorer.name.toLocaleUpperCase('pt-BR')}! Assistência de ${state.playerName}.${attributeVoice ? ` ${attributeVoice}` : detail ? ` ${detail}` : ''}`.trim(),
        };
      }
      if (isDefensiveError) {
        return {
          ...event,
          scorerId: scorer.id,
          scorerName: scorer.name,
          text: `GOL DE ${scorer.name.toLocaleUpperCase('pt-BR')}! Aproveita o erro defensivo. ${attributeVoice || detail}`.trim(),
        };
      }
      return {
        ...event,
        scorerId: scorer.id,
        scorerName: scorer.name,
        text: `GOL DE ${scorer.name.toLocaleUpperCase('pt-BR')}! ${attributeVoice || detail || `A jogada termina em gol para ${clubForSide(scoringSide).name}.`}`,
      };
    }

    if (event.type === 'SAVE') {
      const attackingSide = event.playerInvolved && state.position === 'GOL'
        ? opposingSide(eventSide)
        : eventSide;
      const defendingSide = opposingSide(attackingSide);
      const shooter = pickMatchPlayer(clubForSide(attackingSide).id, ['ATA', 'MEI'], match, state, rng);
      const goalkeeper = pickMatchPlayer(clubForSide(defendingSide).id, ['GOL'], match, state, rng);
      if (event.playerInvolved && mentionsCareerPlayer) {
        const opponentText = shooter ? `Finalização de ${shooter} foi contida` : 'A finalização foi contida';
        const keeperText = state.position === 'GOL' ? state.playerName : goalkeeper;
        return { ...event, text: `${keeperText ? `DEFESA DE ${keeperText.toLocaleUpperCase('pt-BR')}! ` : ''}${opponentText}. ${event.text}` };
      }
      if (shooter || goalkeeper) {
        return {
          ...event,
          text: `${goalkeeper ? `DEFESA DE ${goalkeeper.toLocaleUpperCase('pt-BR')}! ` : ''}${shooter ? `${shooter} finaliza para ${clubForSide(attackingSide).shortName}. ` : ''}${event.text}`,
        };
      }
      return event;
    }

    if (event.type === 'CHANCE') {
      if (event.playerInvolved && mentionsCareerPlayer) {
        if (state.position === 'GOL') {
          const shooter = pickMatchPlayer(clubForSide(opposingSide(eventSide)).id, ['ATA', 'MEI'], match, state, rng);
          if (shooter && !textLower.includes(shooter.toLocaleLowerCase('pt-BR'))) {
            return { ...event, text: `${shooter} finaliza. ${event.text}` };
          }
        }
        return event;
      }
      const attacker = pickMatchPlayer(clubForSide(eventSide).id, ['ATA', 'MEI', 'VOL'], match, state, rng);
      if (attacker && !textLower.includes(attacker.toLocaleLowerCase('pt-BR'))) {
        return { ...event, text: `${attacker} participa da jogada. ${event.text}` };
      }
      return event;
    }

    if (event.type === 'CARD' && !event.playerInvolved) {
      const booked = pickMatchPlayer(clubForSide(eventSide).id, ['ZAG', 'VOL', 'MEI', 'ATA'], match, state, rng);
      if (booked) return { ...event, text: `${booked} recebe a advertência. ${event.text}` };
    }
    return event;
  });
}

const MATCH_SIMULATION_QUANTUM_MINUTES = 1.5;

/**
 * Advances the match by the requested elapsed time. Background statistics are
 * generated proportionally to stepMinutes, so normal play and fast simulation
 * produce comparable per-90 volumes without discarding elapsed time.
 */
export function advanceMatchMinute(
  match: LiveMatchState,
  state: CareerState,
  rng: () => number = cryptoRandom,
  stepMinutes = MATCH_SIMULATION_QUANTUM_MINUTES
): LiveMatchState {
  if (match.finished || match.pendingDecision) return match;

  const homeClub = getClubById(match.homeClubId);
  const awayClub = getClubById(match.awayClubId);
  let playerMinutesTarget = match.playerSubstituted
    ? clamp(match.playerMinutesTarget ?? 90, 0, 90)
    : clamp(match.playerMinutesTarget ?? 90, 55, 90);
  const rawNextMinute = Math.min(90, match.minute + stepMinutes);
  // Stop exactly at the planned substitution time; the match itself continues to 90'.
  const nextMinute =
    match.minute < playerMinutesTarget
      ? Math.min(rawNextMinute, playerMinutesTarget)
      : rawNextMinute;
  const displayMinute = Math.floor(nextMinute);
  const playerActiveDuringStep =
    !match.playerSubstituted && match.minute < playerMinutesTarget && !match.playerRedCard;
  const elapsedMatchMinutes = Math.max(0, nextMinute - match.minute);
  const minutesAdded = playerActiveDuringStep
    ? Math.max(0, Math.min(nextMinute, playerMinutesTarget) - match.minute)
    : 0;
  const minutesPlayed = clamp((match.minutesPlayed ?? 0) + minutesAdded, 0, 90);
  let homeGoals = match.homeGoals;
  let awayGoals = match.awayGoals;
  let homeShots = match.homeShots;
  let awayShots = match.awayShots;
  let playerGoals = match.playerGoals;
  let playerAssists = match.playerAssists;
  let playerSaves = match.playerSaves;
  let playerRedCard = match.playerRedCard;
  const ratingFactors: MatchRatingFactors = { ...emptyMatchRatingFactors(), ...(match.ratingFactors ?? {}) };
  const playerAttacking = { ...emptyAttackingMetrics(), ...(match.playerAttacking ?? {}) };
  const playerCreativity = { ...emptyCreativityMetrics(), ...(match.playerCreativity ?? {}) };
  const playerDefending = { ...emptyDefendingMetrics(), ...(match.playerDefending ?? {}) };
  const playerGoalkeeping = { ...(match.playerGoalkeeping ?? emptyGoalkeepingMetrics()) };
  const events = [...match.events];
  const substitutions = [...(match.substitutions ?? [])];

  const triggeredDecisionMinutes = match.decisionMinutesTriggered ?? [];
  const lastDecisionMinute = triggeredDecisionMinutes[triggeredDecisionMinutes.length - 1];
  const hasDecisionCooldownElapsed =
    lastDecisionMinute === undefined || nextMinute - lastDecisionMinute >= 12;
  // If randomness has not produced an event yet, protect two natural windows:
  // one in the first third and a second after halftime. Short appearances get one.
  const minimumMomentsForAppearance = playerMinutesTarget >= 60 ? 2 : 1;
  const guaranteedEarlyDecision =
    playerActiveDuringStep &&
    nextMinute < playerMinutesTarget &&
    triggeredDecisionMinutes.length < 1 &&
    nextMinute >= Math.min(25, playerMinutesTarget - Math.max(3, stepMinutes));
  const guaranteedSecondHalfDecision =
    playerActiveDuringStep &&
    playerMinutesTarget >= 60 &&
    nextMinute < playerMinutesTarget &&
    triggeredDecisionMinutes.length < minimumMomentsForAppearance &&
    hasDecisionCooldownElapsed &&
    nextMinute >= Math.min(64, playerMinutesTarget - Math.max(3, stepMinutes));
  const guaranteedDecision = guaranteedEarlyDecision || guaranteedSecondHalfDecision;
  const canGeneratePlayerDecision =
    playerActiveDuringStep &&
    nextMinute < playerMinutesTarget &&
    (shouldTriggerRealtimeDecision(match, nextMinute, stepMinutes, rng) ||
      guaranteedDecision);

  const generatedDecision = canGeneratePlayerDecision
    ? buildProceduralDecisionMoment(displayMinute, state, match, createProceduralDecisionRng(state, match, displayMinute))
    : null;

  const playerLevel = getPlayerLevel(state.stats, state.position);
  const playerTeamBonus = playerActiveDuringStep ? (playerLevel - 62) * 0.25 : 0;
  const homePower =
    homeClub.attack +
    homeClub.defense +
    (match.playerIsHome ? playerTeamBonus + 3 : 3);
  const awayPower =
    awayClub.attack + awayClub.defense + (!match.playerIsHome ? playerTeamBonus : 0);

  const homeShare = clamp(0.5 + (homePower - awayPower) * 0.008, 0.32, 0.68);
  const roll = rng();

  // The decision was generated from match.ballX/match.ballY above. Keep that
  // exact ball location visible while the player is choosing; randomizing it
  // in the same simulation tick made the tactical pitch contradict the event.
  let ballX = generatedDecision ? match.ballX : 50 + (rng() - 0.5) * 44;
  let ballY = generatedDecision ? match.ballY : 50 + (rng() - 0.5) * 62;

  const creativityPropensity =
    state.position === 'MEI'
      ? 0.22
      : state.position === 'VOL'
      ? 0.16
      : state.position === 'ATA'
      ? 0.13
      : state.position === 'ZAG'
      ? 0.07
      : 0.02;

  const defendPropensity =
    state.position === 'ZAG'
      ? 0.28
      : state.position === 'VOL'
      ? 0.24
      : state.position === 'GOL'
      ? 0.16
      : state.position === 'MEI'
      ? 0.12
      : 0.07;

  const assistPropensity =
    state.position === 'MEI'
      ? 0.30
      : state.position === 'ATA'
      ? 0.19
      : state.position === 'VOL'
      ? 0.12
      : 0.04;

  if (playerActiveDuringStep && !playerRedCard) {
    // Ambient match activity is generated for every elapsed match interval, not
    // only when the player receives an interactive decision or a major event.
    // Rates are scaled to the interval and adjusted for the player's team possession.
    const passesPer90: Record<Position, number> = {
      ATA: 34,
      MEI: 54,
      VOL: 50,
      ZAG: 56,
      GOL: 27,
    };
    const playerPossessionShare = match.playerIsHome ? homeShare : 1 - homeShare;
    const attackingOpportunity = clamp(playerPossessionShare / 0.5, 0.7, 1.3);
    const defensiveOpportunity = clamp((1 - playerPossessionShare) / 0.5, 0.7, 1.3);
    const expectedPasses = (passesPer90[state.position] * attackingOpportunity * minutesAdded) / 90;
    const stepPassesAttempted = Math.floor(expectedPasses) +
      (rng() < expectedPasses % 1 ? 1 : 0);
    const teamChemistryPassAdjustment = ((match.teamChemistryAtKickoff ?? state.teamChemistry ?? 52) - 50) * 0.00045;
    const matchdayConditionPassAdjustment = (match.conditionRollBonus ?? 0) * 0.008;
    const passSuccessProb = clamp(
      0.76 +
        (state.stats.creativity - 60) * 0.004 +
        (state.stats.technical - 60) * 0.0015 +
        teamChemistryPassAdjustment +
        matchdayConditionPassAdjustment,
      0.64,
      0.94
    );
    let stepPassesCompleted = 0;
    for (let p = 0; p < stepPassesAttempted; p++) {
      if (rng() < passSuccessProb) stepPassesCompleted += 1;
    }
    playerCreativity.passesAttempted += stepPassesAttempted;
    playerCreativity.passesCompleted += stepPassesCompleted;

    // Progressive passes, key passes and crosses are individual completed actions.
    // Their rates vary by position instead of being inferred from the player's
    // number of generic possession ticks.
    const progressivePer90: Record<Position, number> = {
      ATA: 2.2,
      MEI: 6.0,
      VOL: 4.5,
      ZAG: 3.5,
      GOL: 1.1,
    };
    const keyPassesPer90: Record<Position, number> = {
      ATA: 0.9,
      MEI: 1.45,
      VOL: 0.7,
      ZAG: 0.2,
      GOL: 0.05,
    };
    const crossesPer90: Record<Position, number> = {
      ATA: 0.65,
      MEI: 1.0,
      VOL: 0.55,
      ZAG: 0.2,
      GOL: 0.03,
    };
    const passVolume = passesPer90[state.position];
    for (let p = 0; p < stepPassesCompleted; p++) {
      if (rng() < progressivePer90[state.position] / passVolume) {
        playerCreativity.progressivePasses += 1;
      }
      if (rng() < keyPassesPer90[state.position] / passVolume) {
        playerCreativity.keyPasses += 1;
        const xaSlice = Number((0.05 + rng() * 0.12).toFixed(2));
        playerCreativity.expectedAssists = Number(
          (playerCreativity.expectedAssists + xaSlice).toFixed(2)
        );
        if (xaSlice >= 0.18) ratingFactors.bigChancesCreated += 1;
      }
      if (rng() < crossesPer90[state.position] / passVolume) {
        playerCreativity.crossesAndThroughBalls += 1;
      }
    }

    // Defensive actions accumulate continuously, with role-specific frequency.
    const defensiveActionsPer90: Record<Position, number> = {
      ATA: 1.5,
      MEI: 3.8,
      VOL: 6.0,
      ZAG: 7.5,
      GOL: 2.2,
    };
    const adjustedDefensiveRate = Math.max(
      0,
      defensiveActionsPer90[state.position] + (state.stats.defending - 60) * 0.025
    );
    const expectedDefensiveActions = (adjustedDefensiveRate * defensiveOpportunity * minutesAdded) / 90;
    const defensiveActions = Math.floor(expectedDefensiveActions) +
      (rng() < expectedDefensiveActions % 1 ? 1 : 0);
    const challengeWinProb = clamp(
      0.66 + (state.stats.defending - 60) * 0.004,
      0.45,
      0.9
    );
    for (let action = 0; action < defensiveActions; action++) {
      playerDefending.duelsTotal = (playerDefending.duelsTotal ?? 0) + 1;
      if (rng() < challengeWinProb) {
        playerDefending.duelsWon = (playerDefending.duelsWon ?? 0) + 1;
        const defRoll = rng();
        if (state.position === 'ZAG') {
          if (defRoll < 0.38) playerDefending.clearances += 1;
          else if (defRoll < 0.60) playerDefending.aerialDuelsWon += 1;
          else if (defRoll < 0.78) playerDefending.interceptions += 1;
          else if (defRoll < 0.92) playerDefending.tacklesWon += 1;
          else playerDefending.blocksAndRecoveries += 1;
        } else if (state.position === 'VOL') {
          if (defRoll < 0.30) playerDefending.tacklesWon += 1;
          else if (defRoll < 0.56) playerDefending.interceptions += 1;
          else if (defRoll < 0.82) playerDefending.blocksAndRecoveries += 1;
          else if (defRoll < 0.92) playerDefending.clearances += 1;
          else playerDefending.aerialDuelsWon += 1;
        } else if (state.position === 'GOL') {
          if (defRoll < 0.70) playerDefending.blocksAndRecoveries += 1;
          else if (defRoll < 0.88) playerDefending.clearances += 1;
          else playerDefending.aerialDuelsWon += 1;
        } else if (defRoll < 0.28) {
          playerDefending.tacklesWon += 1;
        } else if (defRoll < 0.52) {
          playerDefending.interceptions += 1;
        } else {
          playerDefending.blocksAndRecoveries += 1;
        }
      } else {
        ratingFactors.lostChallenges += 1;
        if (rng() < 0.0015 && nextMinute >= 18) {
          playerRedCard = true;
          ratingFactors.redCards += 1;
          events.push({
            id: `ev-${displayMinute}-rc`,
            minute: displayMinute,
            type: 'CARD',
            team: match.playerIsHome ? 'HOME' : 'AWAY',
            playerInvolved: true,
            text: `CARTÃO VERMELHO! ${state.playerName} chega atrasado na dividida aos ${displayMinute}' e deixa o gramado expulso!`,
          });
          break;
        }
      }
    }

    // Attacking involvements are also rate-based. A striker naturally receives
    // more box touches and dribble attempts than a centre-back or goalkeeper.
    const boxTouchesPer90: Record<Position, number> = {
      ATA: 2.2,
      MEI: 1.6,
      VOL: 0.65,
      ZAG: 0.2,
      GOL: 0.02,
    };
    const dribbleAttemptsPer90: Record<Position, number> = {
      ATA: 2.2,
      MEI: 2.0,
      VOL: 1.0,
      ZAG: 0.35,
      GOL: 0.02,
    };
    if (rng() < (boxTouchesPer90[state.position] * attackingOpportunity * minutesAdded) / 90) {
      playerAttacking.touchesInBox += 1;
    }
    if (rng() < (dribbleAttemptsPer90[state.position] * attackingOpportunity * minutesAdded) / 90) {
      playerAttacking.dribbleAttempts = (playerAttacking.dribbleAttempts ?? 0) + 1;
      const dribbleSuccessProb = clamp(
        0.50 + (state.stats.technical - 60) * 0.004 + (state.stats.attacking - 60) * 0.0015,
        0.35,
        0.82
      );
      if (rng() < dribbleSuccessProb) {
        playerAttacking.dribblesCompleted += 1;
      } else {
        ratingFactors.unsuccessfulDribbles += 1;
      }
    }
  }

  // Approximately 17-18 shot/chance events per full 90 minutes across both
  // teams. Probability is scaled to the actual slice duration.
  const baseChanceRatePerQuantum = 0.28;
  const chanceRate = 1 - Math.pow(
    1 - baseChanceRatePerQuantum,
    elapsedMatchMinutes / MATCH_SIMULATION_QUANTUM_MINUTES
  );
  // A generated player decision owns this phase of play. We still record the
  // player's ordinary passing/defending/attacking activity above, but do not
  // create a second unrelated shot event in the same interval.
  if (!generatedDecision && roll < chanceRate) {
    const homeAttacking = rng() < homeShare;
    const isPlayerTeamAttacking = homeAttacking === match.playerIsHome;
    if (homeAttacking) {
      homeShots += 1;
      ballX = getTeamAttackingThirdX(true, displayMinute);
      ballY = 48 + (rng() - 0.5) * 18;
      const goalProb = clamp(
        0.13 + (homeClub.attack - awayClub.defense) * 0.005,
        0.07,
        0.28
      );
      const goalScored = rng() < goalProb;
      const shotXgot = Number((0.18 + rng() * 0.11).toFixed(2));
      const shotOnTarget = goalScored || rng() < 0.52;
      if (playerActiveDuringStep && !playerRedCard && !isPlayerTeamAttacking && state.position === 'GOL' && shotOnTarget) {
        playerGoalkeeping.shotsOnTargetFaced += 1;
        playerGoalkeeping.expectedGoalsOnTarget = Number((playerGoalkeeping.expectedGoalsOnTarget + shotXgot).toFixed(2));
        if (goalScored) {
          playerGoalkeeping.goalsConceded += 1;
        } else {
          playerGoalkeeping.saves += 1;
          playerSaves += 1;
          ratingFactors.divingSaves += 1;
        }
      }
      const playerShotInvolvement: Record<Position, number> = {
        ATA: 0.32,
        MEI: 0.18,
        VOL: 0.09,
        ZAG: 0.025,
        GOL: 0,
      };
      let playerWasInvolvedInShot = false;
      let playerShotWasOnTarget = false;
      if (playerActiveDuringStep && !playerRedCard && isPlayerTeamAttacking && state.position !== 'GOL') {
        if (rng() < playerShotInvolvement[state.position]) {
          playerWasInvolvedInShot = true;
          playerAttacking.shotsTotal = (playerAttacking.shotsTotal ?? 0) + 1;
          const xgSlice = Number((0.07 + rng() * 0.18).toFixed(2));
          playerAttacking.expectedGoals = Number(
            (playerAttacking.expectedGoals + xgSlice).toFixed(2)
          );
          playerAttacking.touchesInBox += 1;
          const onTargetChance = clamp(0.58 + (state.stats.attacking - 60) * 0.0025, 0.48, 0.78);
          if (rng() < onTargetChance) {
            playerShotWasOnTarget = true;
            playerAttacking.shotsOnTarget += 1;
          } else {
            playerAttacking.shotsOffTarget = (playerAttacking.shotsOffTarget ?? 0) + 1;
          }
          if (xgSlice >= 0.26 && !playerShotWasOnTarget) {
            ratingFactors.bigChancesMissed += 1;
          }
          if (rng() < 0.035) {
            ratingFactors.penaltiesWon += 1;
          }
        } else if (rng() < creativityPropensity + 0.1) {
          playerCreativity.keyPasses += 1;
          playerCreativity.crossesAndThroughBalls += 1;
          const xaSlice = Number((0.06 + rng() * 0.16).toFixed(2));
          playerCreativity.expectedAssists = Number(
            (playerCreativity.expectedAssists + xaSlice).toFixed(2)
          );
          if (xaSlice >= 0.22) {
            ratingFactors.bigChancesCreated += 1;
          }
        }
      }
      if (goalScored) {
        homeGoals += 1;
        if (
          playerActiveDuringStep && (playerRedCard as boolean) !== true &&
          isPlayerTeamAttacking &&
          playerWasInvolvedInShot &&
          (state.position === 'ATA' || state.position === 'MEI') &&
          rng() < 0.75
        ) {
          playerGoals += 1;
          ratingFactors.goals += 1;
          playerAttacking.goals += 1;
          if (!playerShotWasOnTarget) {
            playerAttacking.shotsOnTarget += 1;
            playerAttacking.shotsOffTarget = Math.max(0, (playerAttacking.shotsOffTarget ?? 0) - 1);
          }
          events.push({
            id: `ev-${displayMinute}-hg`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'HOME',
            playerInvolved: true,
            scorerId: `career:${state.id}`,
            scorerName: state.playerName,
            text: `GOL DE ${state.playerName.toUpperCase()}! Aproveita bola na área aos ${displayMinute}' para o ${homeClub.shortName}!`,
          });
        } else if (
          playerActiveDuringStep && (playerRedCard as boolean) !== true &&
          isPlayerTeamAttacking &&
          rng() < assistPropensity + (state.stats.creativity - 60) * 0.004
        ) {
          playerAssists += 1;
          ratingFactors.assists += 1;
          playerCreativity.assists += 1;
          playerCreativity.keyPasses += 1;
          playerCreativity.progressivePasses += 1;
          playerCreativity.crossesAndThroughBalls += 1;
          playerCreativity.expectedAssists = Number(
            (playerCreativity.expectedAssists + 0.24).toFixed(2)
          );
          events.push({
            id: `ev-${displayMinute}-hg`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'HOME',
            playerInvolved: true,
            assisterId: `career:${state.id}`,
            assisterName: state.playerName,
            text: `GOL do ${homeClub.shortName}! Passe decisivo de ${state.playerName} deixa o ataque na cara do gol aos ${displayMinute}'!`,
          });
        } else if (
          playerActiveDuringStep && !playerRedCard &&
          !isPlayerTeamAttacking &&
          (state.position === 'ZAG' || state.position === 'VOL' || state.position === 'GOL') &&
          rng() < 0.08
        ) {
          const wasOwnGoal = rng() < 0.14 && state.position === 'ZAG';
          if (wasOwnGoal) {
            ratingFactors.ownGoals += 1;
          } else if (rng() < 0.35) {
            ratingFactors.penaltiesConceded += 1;
          } else {
            ratingFactors.errorsLeadingToGoal += 1;
          }
          events.push({
            id: `ev-${displayMinute}-hg`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'HOME',
            ...(wasOwnGoal ? {
              playerInvolved: true,
              ownGoal: true,
              ownGoalPlayerId: `career:${state.id}`,
              ownGoalPlayerName: state.playerName,
              text: `GOL CONTRA DE ${state.playerName.toUpperCase()}! Desvio para a própria meta aos ${displayMinute}'.`,
            } : {
              text: `GOL do ${homeClub.shortName}! Ataque rápido da equipe mandante balança a rede aos ${displayMinute}'.`,
            }),
          });
        } else {
          events.push({
            id: `ev-${displayMinute}-hg`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'HOME',
            text: `GOL do ${homeClub.shortName}! Ataque rápido da equipe mandante balança a rede aos ${displayMinute}'.`,
          });
        }
      } else {
        if (playerActiveDuringStep && !playerRedCard && !isPlayerTeamAttacking) {
          if (state.position !== 'GOL' && rng() < defendPropensity + 0.25) {
            const stopRoll = rng();
            if (stopRoll < 0.37) {
              playerDefending.clearances += 1;
            } else if (stopRoll < 0.45) {
              playerDefending.tacklesWon += 1;
            } else if (stopRoll < 0.78) {
              playerDefending.blocksAndRecoveries += 1;
            } else {
              playerDefending.aerialDuelsWon += 1;
            }
          }
        }
        events.push({
          id: `ev-${displayMinute}-hs`,
          minute: displayMinute,
          type: shotOnTarget ? 'SAVE' : 'CHANCE',
          team: 'HOME',
          text: shotOnTarget
            ? `Defesa segura do goleiro após finalização do ${homeClub.shortName}.`
            : `${homeClub.shortName} leva perigo com finalização para fora.`,
        });
      }
    } else {
      awayShots += 1;
      ballX = getTeamAttackingThirdX(false, displayMinute);
      ballY = 48 + (rng() - 0.5) * 18;
      const goalProb = clamp(
        0.12 + (awayClub.attack - homeClub.defense) * 0.005,
        0.06,
        0.26
      );
      const goalScored = rng() < goalProb;
      const shotXgot = Number((0.18 + rng() * 0.11).toFixed(2));
      const shotOnTarget = goalScored || rng() < 0.52;
      if (playerActiveDuringStep && !playerRedCard && !isPlayerTeamAttacking && state.position === 'GOL' && shotOnTarget) {
        playerGoalkeeping.shotsOnTargetFaced += 1;
        playerGoalkeeping.expectedGoalsOnTarget = Number((playerGoalkeeping.expectedGoalsOnTarget + shotXgot).toFixed(2));
        if (goalScored) {
          playerGoalkeeping.goalsConceded += 1;
        } else {
          playerGoalkeeping.saves += 1;
          playerSaves += 1;
          ratingFactors.divingSaves += 1;
        }
      }
      const playerShotInvolvement: Record<Position, number> = {
        ATA: 0.32,
        MEI: 0.18,
        VOL: 0.09,
        ZAG: 0.025,
        GOL: 0,
      };
      let playerWasInvolvedInShot = false;
      let playerShotWasOnTarget = false;
      if (playerActiveDuringStep && !playerRedCard && isPlayerTeamAttacking && state.position !== 'GOL') {
        if (rng() < playerShotInvolvement[state.position]) {
          playerWasInvolvedInShot = true;
          playerAttacking.shotsTotal = (playerAttacking.shotsTotal ?? 0) + 1;
          const xgSlice = Number((0.07 + rng() * 0.18).toFixed(2));
          playerAttacking.expectedGoals = Number(
            (playerAttacking.expectedGoals + xgSlice).toFixed(2)
          );
          playerAttacking.touchesInBox += 1;
          const onTargetChance = clamp(0.58 + (state.stats.attacking - 60) * 0.0025, 0.48, 0.78);
          if (rng() < onTargetChance) {
            playerShotWasOnTarget = true;
            playerAttacking.shotsOnTarget += 1;
          } else {
            playerAttacking.shotsOffTarget = (playerAttacking.shotsOffTarget ?? 0) + 1;
          }
          if (xgSlice >= 0.26 && !playerShotWasOnTarget) {
            ratingFactors.bigChancesMissed += 1;
          }
          if (rng() < 0.035) {
            ratingFactors.penaltiesWon += 1;
          }
        } else if (rng() < creativityPropensity + 0.1) {
          playerCreativity.keyPasses += 1;
          playerCreativity.crossesAndThroughBalls += 1;
          const xaSlice = Number((0.06 + rng() * 0.16).toFixed(2));
          playerCreativity.expectedAssists = Number(
            (playerCreativity.expectedAssists + xaSlice).toFixed(2)
          );
          if (xaSlice >= 0.22) {
            ratingFactors.bigChancesCreated += 1;
          }
        }
      }
      if (goalScored) {
        awayGoals += 1;
        if (
          playerActiveDuringStep && (playerRedCard as boolean) !== true &&
          isPlayerTeamAttacking &&
          playerWasInvolvedInShot &&
          (state.position === 'ATA' || state.position === 'MEI') &&
          rng() < 0.75
        ) {
          playerGoals += 1;
          ratingFactors.goals += 1;
          playerAttacking.goals += 1;
          if (!playerShotWasOnTarget) {
            playerAttacking.shotsOnTarget += 1;
            playerAttacking.shotsOffTarget = Math.max(0, (playerAttacking.shotsOffTarget ?? 0) - 1);
          }
          events.push({
            id: `ev-${displayMinute}-ag`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'AWAY',
            playerInvolved: true,
            scorerId: `career:${state.id}`,
            scorerName: state.playerName,
            text: `GOL DE ${state.playerName.toUpperCase()}! Finalização mortal aos ${displayMinute}' para o ${awayClub.shortName}!`,
          });
        } else if (
          playerActiveDuringStep && (playerRedCard as boolean) !== true &&
          isPlayerTeamAttacking &&
          rng() < assistPropensity + (state.stats.creativity - 60) * 0.004
        ) {
          playerAssists += 1;
          ratingFactors.assists += 1;
          playerCreativity.assists += 1;
          playerCreativity.keyPasses += 1;
          playerCreativity.progressivePasses += 1;
          playerCreativity.crossesAndThroughBalls += 1;
          playerCreativity.expectedAssists = Number(
            (playerCreativity.expectedAssists + 0.24).toFixed(2)
          );
          events.push({
            id: `ev-${displayMinute}-ag`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'AWAY',
            playerInvolved: true,
            assisterId: `career:${state.id}`,
            assisterName: state.playerName,
            text: `GOL do ${awayClub.shortName}! Bola enfiada de ${state.playerName} rompe a zaga aos ${displayMinute}'!`,
          });
        } else if (
          playerActiveDuringStep && !playerRedCard &&
          !isPlayerTeamAttacking &&
          (state.position === 'ZAG' || state.position === 'VOL' || state.position === 'GOL') &&
          rng() < 0.08
        ) {
          const wasOwnGoal = rng() < 0.14 && state.position === 'ZAG';
          if (wasOwnGoal) {
            ratingFactors.ownGoals += 1;
          } else if (rng() < 0.35) {
            ratingFactors.penaltiesConceded += 1;
          } else {
            ratingFactors.errorsLeadingToGoal += 1;
          }
          events.push({
            id: `ev-${displayMinute}-ag`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'AWAY',
            ...(wasOwnGoal ? {
              playerInvolved: true,
              ownGoal: true,
              ownGoalPlayerId: `career:${state.id}`,
              ownGoalPlayerName: state.playerName,
              text: `GOL CONTRA DE ${state.playerName.toUpperCase()}! Desvio para a própria meta aos ${displayMinute}'.`,
            } : {
              text: `GOL do ${awayClub.shortName}! Finalização precisa cala o estádio aos ${displayMinute}'.`,
            }),
          });
        } else {
          events.push({
            id: `ev-${displayMinute}-ag`,
            minute: displayMinute,
            type: 'GOAL',
            team: 'AWAY',
            text: `GOL do ${awayClub.shortName}! Finalização precisa cala o estádio aos ${displayMinute}'.`,
          });
        }
      } else {
        if (playerActiveDuringStep && !playerRedCard && !isPlayerTeamAttacking) {
          if (state.position !== 'GOL' && rng() < defendPropensity + 0.25) {
            const stopRoll = rng();
            if (stopRoll < 0.37) {
              playerDefending.clearances += 1;
            } else if (stopRoll < 0.45) {
              playerDefending.tacklesWon += 1;
            } else if (stopRoll < 0.78) {
              playerDefending.blocksAndRecoveries += 1;
            } else {
              playerDefending.aerialDuelsWon += 1;
            }
          }
        }
        events.push({
          id: `ev-${displayMinute}-as`,
          minute: displayMinute,
          type: shotOnTarget ? 'SAVE' : 'CHANCE',
          team: 'AWAY',
          text: shotOnTarget
            ? `Defesa segura do goleiro após finalização do ${awayClub.shortName}.`
            : `${awayClub.shortName} leva perigo com finalização para fora.`,
        });
      }
    }
  }

  const successfulInteractiveAction = (match.tacticalLog ?? []).some(
    (entry) => entry.outcomeStatus === 'SUCCESS'
  );
  playerMinutesTarget = adjustPlayerMinutesTargetForPerformance(
    playerMinutesTarget,
    playerGoals > match.playerGoals || playerAssists > match.playerAssists,
    successfulInteractiveAction
  );
  const reachesSubstitution =
    !playerRedCard &&
    !match.playerSubstituted &&
    playerMinutesTarget < 90 &&
    match.minute < playerMinutesTarget &&
    nextMinute >= playerMinutesTarget;

  let playerSubstituted = match.playerSubstituted;
  if (reachesSubstitution && !playerRedCard) {
    playerSubstituted = true;
    const careerSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'HOME' : 'AWAY';
    const planned = (match.substitutionPlan ?? []).find((entry) => entry.careerPlayer);
    if (planned) {
      const executed = { ...planned, minute: displayMinute };
      substitutions.push(executed);
      events.push({
        id: `ev-${planned.id}`, minute: displayMinute, type: 'SUBSTITUTION', team: careerSide,
        playerInvolved: true, substitutionId: planned.id,
        text: `SUBSTITUIÇÃO! ${state.playerName} deixa o gramado aos ${displayMinute}' e ${planned.incomingPlayerName} entra em seu lugar.`,
      });
    } else {
      events.push({
        id: `ev-${Math.round(playerMinutesTarget)}-sub`, minute: Math.round(playerMinutesTarget), type: 'SUBSTITUTION',
        team: careerSide, playerInvolved: true,
        text: `SUBSTITUIÇÃO! ${state.playerName} deixa o gramado aos ${Math.round(playerMinutesTarget)}' após ${Math.round(minutesPlayed)} minutos em campo.`,
      });
    }
  }

  for (const planned of (match.substitutionPlan ?? [])) {
    if (planned.careerPlayer || planned.minute <= match.minute || planned.minute > nextMinute) continue;
    if (substitutions.some((entry) => entry.id === planned.id)) continue;
    substitutions.push(planned);
    events.push({
      id: `ev-${planned.id}`, minute: planned.minute, type: 'SUBSTITUTION', team: planned.team,
      playerInvolved: false, substitutionId: planned.id,
      text: `SUBSTITUIÇÃO: ${planned.outgoingPlayerName} sai aos ${planned.minute}' e ${planned.incomingPlayerName} entra (${planned.team === 'HOME' ? homeClub.name : awayClub.name}).`,
    });
  }

  const spatialStep = generateMinuteSpatialActions(
    { ...match, minute: nextMinute, substitutions, ballX, ballY },
    state,
    nextMinute,
    elapsedMatchMinutes,
    rng,
  );
  const goalActions: MatchSpatialAction[] = events
    .slice(match.events.length)
    .filter((event) => event.type === 'GOAL' && event.team !== 'NEUTRAL' && !event.ownGoal)
    .map((event, index): MatchSpatialAction | null => {
      const side = event.team as 'HOME' | 'AWAY';
      const actors = getActiveMatchActors({ ...match, minute: nextMinute, substitutions }, state, side, nextMinute);
      const scorer = actors.find((actor) => actor.id === event.scorerId)
        ?? actors.find((actor) => event.scorerName && actor.name === event.scorerName)
        ?? [...actors].sort((a, b) => Number(b.position === 'ATA') - Number(a.position === 'ATA'))[0];
      if (!scorer) return null;
      const latestTracking = [...spatialStep.actions]
        .reverse()
        .find((action) => action.playerId === scorer.id && action.type === 'TOUCH');
      const point = getShotOriginFromTracking(
        scorer.position,
        side === 'HOME',
        nextMinute,
        latestTracking ? { x: latestTracking.x, y: latestTracking.y } : spatialStep.positions[scorer.id],
        { x: ballX, y: ballY },
      );
      return {
        id: `sp-goal-${event.id}-${index}`,
        minute: event.minute,
        playerId: scorer.id,
        playerName: scorer.name,
        team: side,
        type: 'SHOT' as const,
        x: point.x,
        y: point.y,
        onTarget: true,
        successful: true,
        goal: true,
      };
    })
    .filter((action): action is MatchSpatialAction => action !== null);
  const spatialActions = [
    ...(match.spatialActions ?? []),
    ...spatialStep.actions,
    ...goalActions,
  ].slice(-4000);

  const finished = nextMinute >= 90;
  let penaltiesResult: LiveMatchState['penaltiesResult'];

  // Stop at the end of regulation and ask the career player whether they want
  // to take a kick. Previously the shootout was generated immediately, which
  // could eliminate the user's team without ever offering the player a shot.
  if (finished && match.isKnockout && homeGoals === awayGoals && !match.pendingPenaltyShootout && !match.penaltiesResult) {
    return {
      ...match,
      minute: nextMinute,
      playerMinutesTarget,
      minutesPlayed,
      playerSubstituted,
      homeGoals,
      awayGoals,
      homeShots,
      awayShots,
      playerGoals,
      playerAssists,
      playerSaves,
      playerRedCard,
      homePossession: Math.round(homeShare * 100),
      ballX,
      ballY,
      momentumByMinute: writeExclusiveMomentumInterval(match.momentumByMinute ?? [], match.minute, nextMinute, 0),
      ratingFactors,
      playerAttacking,
      playerCreativity,
      playerDefending,
      playerGoalkeeping,
      events: addRealPlayerNamesToEvents(events, match.events.length, { ...match, minute: nextMinute, substitutions }, state, rng),
      spatialActions,
      playerPositions: spatialStep.positions,
      substitutions,
      pendingDecision: null,
      pendingPenaltyShootout: true,
      finished: false,
    };
  }

  if (finished) {
    if (match.isKnockout && homeGoals === awayGoals) {
      const clutchBoost =
        (state.stats.attacking - 60) * 0.004 + (state.archetype === 'COPEIRO' ? 0.08 : 0);
      const playerTakesPenalty = playerActiveDuringStep && !playerRedCard;
      const penaltySkillBonus = hasSpecialSkill(state.specialSkills, 'PENALTIES') ? 0.08 : 0;
      const playerPenSuccess = playerTakesPenalty
        ? rng() < clamp(0.75 + clutchBoost + penaltySkillBonus, 0.55, 0.96)
        : undefined;
      let hPen = 3 + Math.floor(rng() * 3);
      let aPen = 3 + Math.floor(rng() * 3);
      if (hPen === aPen) {
        const homeWinsTie =
          playerPenSuccess === undefined
            ? rng() < 0.5
            : match.playerIsHome
              ? playerPenSuccess
              : !playerPenSuccess;
        if (homeWinsTie) hPen += 1;
        else aPen += 1;
      }
      const winnerId = hPen > aPen ? match.homeClubId : match.awayClubId;
      const winnerClub = getClubById(winnerId);
      if (playerPenSuccess !== undefined) {
        if (!playerPenSuccess) {
          ratingFactors.penaltiesMissed += 1;
        } else if (
          state.position === 'GOL' &&
          rng() < 0.45
        ) {
          ratingFactors.penaltySaves += 1;
        }
      }
      penaltiesResult = {
        homeScore: hPen,
        awayScore: aPen,
        winnerId,
        ...(playerPenSuccess === undefined ? {} : { playerScoredPenalty: playerPenSuccess }),
      };
      const penaltyNarrative =
        playerPenSuccess === undefined
          ? 'A disputa é decidida pelos cobradores do elenco.'
          : playerPenSuccess
            ? `${state.playerName} converte sua cobrança com categoria!`
            : `${state.playerName} desperdiça na marca da cal!`;
      const penaltySkillNarrative = playerTakesPenalty && penaltySkillBonus > 0
        ? ' Habilidade Especialista em pênaltis aplicada: +8 pontos percentuais na chance de conversão.'
        : '';
      events.push({
        id: 'ev-pens',
        minute: 90,
        type: 'PENALTIES',
        team: winnerId === match.homeClubId ? 'HOME' : 'AWAY',
        playerInvolved: playerPenSuccess !== undefined,
        text: `PÊNALTIS! ${penaltyNarrative}${penaltySkillNarrative} Placar das penalidades: ${homeClub.shortName} ${hPen} x ${aPen} ${awayClub.shortName}. Classificado: ${winnerClub.name}!`,
      });
    } else {
      events.push({
        id: 'ev-ft',
        minute: 90,
        type: 'FULLTIME',
        team: 'NEUTRAL',
        text: `Fim de jogo! ${homeClub.name} ${homeGoals} x ${awayGoals} ${awayClub.name}.`,
      });
    }
  }

  const playerWon =
    (match.playerIsHome && homeGoals > awayGoals) ||
    (!match.playerIsHome && awayGoals > homeGoals) ||
    penaltiesResult?.winnerId === state.clubId;
  const cleanSheet = (match.playerIsHome ? awayGoals : homeGoals) === 0;

  const computedRating = computeMatchRating({
    minute: nextMinute,
    finished,
    position: state.position,
    playerWon,
    cleanSheet,
    attacking: playerAttacking,
    creativity: playerCreativity,
    defending: playerDefending,
    factors: ratingFactors,
    minutesPlayed,
    goalkeeping: playerGoalkeeping,
    goalsConceded: match.playerIsHome ? awayGoals : homeGoals,
  });

  // 60 live iterations during 90' + 3 post-whistle calibration iterations
  const ratingUpdatesCount = finished
    ? 63
    : Math.min(60, Math.floor((nextMinute / 90) * 60));

  const isMotm =
    finished &&
    (computedRating.rating >= 8.2 ||
      (playerGoals >= 2 && playerWon) ||
      (playerGoals >= 1 && playerAssists >= 1));

  const momentumValue = generatedDecision
    ? getDecisionAttackingSideSign(match.playerIsHome, generatedDecision.options) * 86
    : calculateExclusiveMomentumValue(
        ballX,
        homeShare,
        events.slice(match.events.length),
        displayMinute
      );
  const momentumByMinute = writeExclusiveMomentumInterval(
    match.momentumByMinute ?? [],
    match.minute,
    nextMinute,
    momentumValue
  );

  return {
    ...match,
    minute: nextMinute,
    playerMinutesTarget,
    minutesPlayed,
    playerSubstituted,
    homeGoals,
    awayGoals,
    homeShots,
    awayShots,
    playerGoals,
    playerAssists,
    playerSaves,
    playerRedCard,
    homePossession: Math.round(homeShare * 100),
    ballX,
    ballY,
    momentumByMinute,
    playerRating: computedRating.rating,
    playerRatingReady: computedRating.ready,
    ratingUpdatesCount,
    ratingFactors,
    playerAttacking,
    playerCreativity,
    playerDefending,
    playerGoalkeeping,
    events: addRealPlayerNamesToEvents(events, match.events.length, { ...match, minute: nextMinute, substitutions }, state, rng),
    spatialActions,
    playerPositions: spatialStep.positions,
    substitutions,
    pendingDecision: generatedDecision,
    decisionMinutesTriggered: generatedDecision
      ? [...match.decisionMinutesTriggered, displayMinute]
      : match.decisionMinutesTriggered,
    recentScenarioLabels: generatedDecision
      ? [...(match.recentScenarioLabels ?? []), generatedDecision.scenarioLabel ?? ''].filter(Boolean).slice(-4)
      : match.recentScenarioLabels,
    recentChoiceActionKeys: generatedDecision
      ? [
          ...(match.recentChoiceActionKeys ?? []),
          ...generatedDecision.options.map((option) => option.actionKey).filter((key): key is string => Boolean(key)),
        ].slice(-36)
      : match.recentChoiceActionKeys,
    recentChoiceLabels: generatedDecision
      ? [...(match.recentChoiceLabels ?? []), ...generatedDecision.options.map((option) => option.label)].slice(-36)
      : match.recentChoiceLabels,
    finished,
    penaltiesResult,
    isMotm,
  };
}

export function resolvePenaltyShootout(
  match: LiveMatchState,
  state: CareerState,
  takePlayerPenalty: boolean,
  rng: () => number,
): LiveMatchState {
  if (!match.pendingPenaltyShootout || !match.isKnockout || match.homeGoals !== match.awayGoals) return match;
  const playerSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'HOME' : 'AWAY';
  const skillBonus = hasSpecialSkill(state.specialSkills, 'PENALTIES') ? 0.08 : 0;
  const playerChance = clamp(0.74 + (state.stats.attacking - 60) * 0.004 + skillBonus, 0.55, 0.96);
  let homeScore = 0;
  let awayScore = 0;
  let playerScoredPenalty: boolean | undefined;
  const attempt = (side: 'HOME' | 'AWAY', isPlayerKick = false) => {
    const chance = isPlayerKick ? playerChance : 0.76;
    const scored = rng() < chance;
    if (scored) {
      if (side === 'HOME') homeScore += 1;
      else awayScore += 1;
    }
    if (isPlayerKick) playerScoredPenalty = scored;
  };

  // Five regular kicks per side. The career player takes the first kick for
  // their side when they opt in; otherwise a teammate is selected.
  for (let round = 0; round < 5; round += 1) {
    attempt('HOME', playerSide === 'HOME' && round === 0 && takePlayerPenalty);
    attempt('AWAY', playerSide === 'AWAY' && round === 0 && takePlayerPenalty);
  }
  // Sudden death: paired kicks until a winner exists, with a hard safety cap.
  for (let round = 0; homeScore === awayScore && round < 12; round += 1) {
    attempt('HOME');
    attempt('AWAY');
  }
  if (homeScore === awayScore) {
    if (match.playerIsHome) homeScore += 1;
    else awayScore += 1;
  }

  const winnerId = homeScore > awayScore ? match.homeClubId : match.awayClubId;
  const winnerClub = getClubById(winnerId);
  const ratingFactors = { ...match.ratingFactors };
  if (playerScoredPenalty === false) ratingFactors.penaltiesMissed = (ratingFactors.penaltiesMissed ?? 0) + 1;
  const playerWon = winnerId === state.clubId;
  const computedRating = computeMatchRating({
    minute: 90, finished: true, position: state.position, playerWon,
    cleanSheet: (match.playerIsHome ? match.awayGoals : match.homeGoals) === 0,
    attacking: match.playerAttacking, creativity: match.playerCreativity,
    defending: match.playerDefending, factors: ratingFactors,
    minutesPlayed: match.minutesPlayed, goalkeeping: match.playerGoalkeeping,
    goalsConceded: match.playerIsHome ? match.awayGoals : match.homeGoals,
  });
  const penaltiesResult: LiveMatchState['penaltiesResult'] = {
    homeScore, awayScore, winnerId,
    ...(playerScoredPenalty === undefined ? {} : { playerScoredPenalty }),
  };
  const playerKickText = playerScoredPenalty === undefined
    ? 'Um companheiro assumiu a cobrança do jogador.'
    : playerScoredPenalty ? `${state.playerName} converteu sua cobrança.` : `${state.playerName} desperdiçou sua cobrança.`;
  const event = {
    id: 'ev-pens', minute: 90, type: 'PENALTIES' as const,
    team: homeScore > awayScore ? 'HOME' as const : 'AWAY' as const,
    playerInvolved: playerScoredPenalty !== undefined,
    text: `PÊNALTIS! ${playerKickText} ${getClubById(match.homeClubId).shortName} ${homeScore} x ${awayScore} ${getClubById(match.awayClubId).shortName}. Classificado: ${winnerClub.name}!`,
  };
  return {
    ...match, penaltiesResult, pendingPenaltyShootout: false, finished: true,
    ratingFactors, playerRating: computedRating.rating, playerRatingReady: computedRating.ready,
    ratingUpdatesCount: 63,
    isMotm: computedRating.rating >= 8.2 || (match.playerGoals >= 2 && playerWon) || (match.playerGoals >= 1 && match.playerAssists >= 1),
    events: [...match.events, event],
  };
}

function buildDecisionOutcome(
  decisionId: string,
  minute: number,
  optionLabel: string,
  eventText: string,
  status: DecisionOutcome['status']
): DecisionOutcome {
  const headline = status === 'SUCCESS'
    ? 'DEU CERTO'
    : status === 'PARTIAL'
      ? 'DEU PARCIALMENTE CERTO'
      : 'A AÇÃO FALHOU';

  // The event text is now the complete local, attribute-voiced account of the
  // action. Keeping interpretation equal to it prevents the UI from printing
  // an extra quoted, predefined broadcast sentence underneath.
  const interpretation = eventText;
  return {
    decisionId,
    minute,
    optionLabel,
    status,
    headline,
    interpretation,
    eventText,
  };
}

export function resolveDecisionMoment(
  match: LiveMatchState,
  optionId: string,
  state: CareerState,
  rng: () => number = cryptoRandom
): LiveMatchState {
  if (!match.pendingDecision) return match;
  const option = match.pendingDecision.options.find((o) => o.id === optionId);
  if (!option) return match;

  const diceRoll = roll2d6(rng);
  const total = option.statValue + diceRoll.sum;
  const success = total >= option.targetValue;
  const decisionRoll: DecisionRollOutcome = {
    minute: Math.floor(match.minute),
    optionLabel: option.label,
    statKey: option.statKey,
    statValue: option.statValue,
    dice: diceRoll.dice,
    diceSum: diceRoll.sum,
    total,
    targetValue: option.targetValue,
    success,
    ...(option.specialSkillId ? { specialSkillId: option.specialSkillId } : {}),
    ...(option.specialSkillTargetReduction ? { specialSkillTargetReduction: option.specialSkillTargetReduction } : {}),
  };
  let homeGoals = match.homeGoals;
  let awayGoals = match.awayGoals;
  let decisionStatus: DecisionOutcome['status'] = success ? 'SUCCESS' : 'FAILURE';
  let homeShots = match.homeShots;
  let awayShots = match.awayShots;
  let playerGoals = match.playerGoals;
  let playerAssists = match.playerAssists;
  let playerSaves = match.playerSaves;
  let playerKeyPlays = match.playerKeyPlays;
  let xpEarned = match.xpEarned;
  const ratingFactors: MatchRatingFactors = { ...emptyMatchRatingFactors(), ...(match.ratingFactors ?? {}) };
  const playerAttacking = { ...emptyAttackingMetrics(), ...(match.playerAttacking ?? {}) };
  const playerCreativity = { ...emptyCreativityMetrics(), ...(match.playerCreativity ?? {}) };
  const playerDefending = { ...emptyDefendingMetrics(), ...(match.playerDefending ?? {}) };
  const playerGoalkeeping = { ...(match.playerGoalkeeping ?? emptyGoalkeepingMetrics()) };
  const events = [...match.events];

  const teamSide: 'HOME' | 'AWAY' = match.playerIsHome ? 'HOME' : 'AWAY';
  const actionKey = option.actionKey ?? option.id;
  const isGoalkeeperDistribution = state.position === 'GOL' && option.rewardType === 'KEY_PLAY';
  const isDribbleAction =
    actionKey.includes('dribble') ||
    actionKey.includes('take-on') ||
    actionKey.includes('solo') ||
    actionKey === 'carry';
  const isPassAction =
    option.rewardType === 'ASSIST' ||
    actionKey.includes('pass') ||
    actionKey.includes('cross') ||
    actionKey.includes('switch-play') ||
    actionKey.includes('build-from-back') ||
    actionKey.includes('keeper-distribution') ||
    actionKey.includes('keeper-quick-launch');
  const isInterceptCounter =
    actionKey.includes('intercept') ||
    (option.rewardType === 'ASSIST' && (state.position === 'ZAG' || state.position === 'VOL'));
  const narrationInput = {
    actionKey,
    actionLabel: option.label,
    statKey: option.statKey,
    minute: Math.floor(match.minute),
    margin: total - option.targetValue,
    ownGoals: match.playerIsHome ? match.homeGoals : match.awayGoals,
    opponentGoals: match.playerIsHome ? match.awayGoals : match.homeGoals,
  };
  const successNarration = () => generateDecisionOutcomeNarration({ ...narrationInput, result: 'SUCCESS' });
  let failureContext: 'SHOT_SAVED' | 'SHOT_OFF_TARGET' | 'PENALTY_NOT_WON' | 'OPPONENT_SCORED' | 'DISTRIBUTION_LOST' | undefined;
  if (option.rewardType === 'SAVE_GOAL') {
    failureContext = 'OPPONENT_SCORED';
  } else if (option.rewardType === 'GOAL' && option.outcomeTag === 'PENALTY_WIN') {
    failureContext = 'PENALTY_NOT_WON';
  } else if (isGoalkeeperDistribution) {
    failureContext = 'DISTRIBUTION_LOST';
  }
  const failureNarration = () => generateDecisionOutcomeNarration({
    ...narrationInput,
    result: 'FAILURE',
    failureContext,
  });
  const partialNarration = () => generateDecisionOutcomeNarration({ ...narrationInput, result: 'PARTIAL' });

  // Record attempts as well as successful actions so the rating can distinguish
  // efficiency from volume. A failed 1v1 is not invisible in the match report.
  if (isDribbleAction) playerAttacking.dribbleAttempts = (playerAttacking.dribbleAttempts ?? 0) + 1;
  if (option.statKey === 'defending') playerDefending.duelsTotal = (playerDefending.duelsTotal ?? 0) + 1;

  // Track attacking involvement (box touch, dribble attempt, shot xG)
  if (option.rewardType === 'GOAL' || option.rewardType === 'ASSIST') {
    playerAttacking.touchesInBox += 1;
  }
  if (option.rewardType === 'GOAL' && option.outcomeTag !== 'PENALTY_WIN') {
    const chanceXg = isDribbleAction ? 0.42 : 0.34;
    playerAttacking.expectedGoals = Number(
      (playerAttacking.expectedGoals + chanceXg).toFixed(2)
    );
  }

  // Only actual pass/cross actions enter pass accuracy. A creative decision such
  // as carrying into space is not a failed pass just because it used Creativity.
  if (isPassAction) playerCreativity.passesAttempted += 1;

  if (success) {
    xpEarned += option.xpGain;
    playerKeyPlays += 1;
    if (isDribbleAction) playerAttacking.dribblesCompleted += 1;
    if (option.statKey === 'defending') playerDefending.duelsWon = (playerDefending.duelsWon ?? 0) + 1;
    if (option.outcomeTag === 'PENALTY_WIN') {
      ratingFactors.penaltiesWon += 1;
      const penaltyConversionBonus = hasSpecialSkill(state.specialSkills, 'PENALTIES') ? 0.08 : 0;
      const penaltySkillNarrative = penaltyConversionBonus > 0
        ? ' Habilidade Especialista em pênaltis aplicada: +8 pontos percentuais na chance de conversão.'
        : '';
      const penaltyConverted = rng() < clamp(0.84 + penaltyConversionBonus, 0, 0.98);
      if (penaltyConverted) {
        if (match.playerIsHome) {
          homeGoals += 1;
          homeShots += 1;
        } else {
          awayGoals += 1;
          awayShots += 1;
        }
        playerGoals += 1;
        ratingFactors.goals += 1;
        playerAttacking.goals += 1;
        playerAttacking.shotsTotal = (playerAttacking.shotsTotal ?? 0) + 1;
        playerAttacking.shotsOnTarget += 1;
        playerAttacking.expectedGoals = Number((playerAttacking.expectedGoals + 0.78).toFixed(2));
        events.push({
          id: `ev-dec-${match.minute}`,
          minute: Math.floor(match.minute),
          type: 'GOAL',
          team: teamSide,
          playerInvolved: true,
          text: `PÊNALTI CONVERTIDO! ${state.playerName} sofre a falta na área e transforma a cobrança.${penaltySkillNarrative} ${successNarration()}`,
        });
      } else {
        decisionStatus = 'PARTIAL';
        ratingFactors.penaltiesMissed += 1;
        playerAttacking.shotsTotal = (playerAttacking.shotsTotal ?? 0) + 1;
        playerAttacking.shotsOnTarget += 1;
        playerAttacking.expectedGoals = Number((playerAttacking.expectedGoals + 0.78).toFixed(2));
        events.push({
          id: `ev-dec-${match.minute}`,
          minute: Math.floor(match.minute),
          type: 'CHANCE',
          team: teamSide,
          playerInvolved: true,
          text: `${partialNarration()}${penaltySkillNarrative} PÊNALTI SOFRIDO, MAS A COBRANÇA FOI DEFENDIDA.`,
        });
      }
    } else if (option.rewardType === 'GOAL') {
      if (match.playerIsHome) {
        homeGoals += 1;
        homeShots += 1;
      } else {
        awayGoals += 1;
        awayShots += 1;
      }
      playerGoals += 1;
      ratingFactors.goals += 1;
      playerAttacking.goals += 1;
      playerAttacking.shotsTotal = (playerAttacking.shotsTotal ?? 0) + 1;
      playerAttacking.shotsOnTarget += 1;
      events.push({
        id: `ev-dec-${match.minute}`,
        minute: Math.floor(match.minute),
        type: 'GOAL',
        team: teamSide,
        playerInvolved: true,
        text: `GOLAÇO DE ${state.playerName.toLocaleUpperCase('pt-BR')}! ${successNarration()}`,
      });
    } else if (option.rewardType === 'ASSIST') {
      if (match.playerIsHome) {
        homeGoals += 1;
        homeShots += 1;
      } else {
        awayGoals += 1;
        awayShots += 1;
      }
      playerAssists += 1;
      ratingFactors.assists += 1;
      ratingFactors.bigChancesCreated += 1;
      playerCreativity.assists += 1;
      playerCreativity.passesCompleted += 1;
      playerCreativity.keyPasses += 1;
      playerCreativity.expectedAssists = Number(
        (playerCreativity.expectedAssists + 0.34).toFixed(2)
      );
      if (['through-pass', 'cross', 'build-from-back'].includes(actionKey)) {
        playerCreativity.progressivePasses += 1;
        playerCreativity.crossesAndThroughBalls += 1;
      } else if (['switch-play', 'keeper-quick-launch'].includes(actionKey)) {
        playerCreativity.progressivePasses += 1;
      }
      if (isInterceptCounter) {
        playerDefending.interceptions += 1;
        playerDefending.blocksAndRecoveries += 1;
      }
      events.push({
        id: `ev-dec-${match.minute}`,
        minute: Math.floor(match.minute),
        type: 'GOAL',
        team: teamSide,
        playerInvolved: true,
        text: `ASSISTÊNCIA! ${state.playerName} encontra o companheiro para finalizar. ${successNarration()}`,
      });
    } else {
      const isGoalkeeperSave = option.rewardType === 'SAVE_GOAL';
      const isGoalkeeperDistribution = state.position === 'GOL' && option.rewardType === 'KEY_PLAY';

      if (isGoalkeeperSave && state.position === 'GOL') {
        playerSaves += 1;
        playerGoalkeeping.saves += 1;
        playerGoalkeeping.shotsOnTargetFaced += 1;
        playerGoalkeeping.expectedGoalsOnTarget = Number((playerGoalkeeping.expectedGoalsOnTarget + (option.outcomeTag === 'PENALTY_SAVE' ? 0.76 : 0.3)).toFixed(2));
        ratingFactors.divingSaves += 1;
        if (option.outcomeTag === 'PENALTY_SAVE') {
          ratingFactors.penaltySaves += 1;
        }
      }

      if (isGoalkeeperDistribution) {
        // A successful goalkeeper distribution is a build-up action, not a save or an automatic assist.
        playerCreativity.passesCompleted += 1;
        playerCreativity.progressivePasses += 1;
        events.push({
          id: `ev-dec-${match.minute}`,
          minute: Math.floor(match.minute),
          type: 'CHANCE',
          team: teamSide,
          playerInvolved: true,
          text: successNarration(),
        });
      } else {
        if (isPassAction) {
          playerCreativity.passesCompleted += 1;
          if (['through-pass', 'cross', 'switch-play', 'build-from-back'].includes(actionKey)) {
            playerCreativity.progressivePasses += 1;
          }
          if (['cross', 'through-pass', 'build-from-back'].includes(actionKey)) {
            playerCreativity.crossesAndThroughBalls += 1;
          }
        }
        if (isGoalkeeperSave && state.position === 'GOL') {
          playerDefending.blocksAndRecoveries += 1;
          if (actionKey.includes('keeper-claim')) playerDefending.aerialDuelsWon += 1;
        } else if (option.statKey === 'defending') {
          // Attribute-specific defensive actions feed the corresponding player rating metric.
          if (actionKey.includes('intercept') || actionKey === 'press') {
            playerDefending.interceptions += 1;
            playerDefending.blocksAndRecoveries += 1;
          } else if (actionKey.includes('clearance')) {
            playerDefending.clearances += 1;
            playerDefending.blocksAndRecoveries += 1;
            if (state.position !== 'GOL' && actionKey === 'goal-line-clearance') {
              ratingFactors.clearancesOffLine += 1;
            }
          } else if (actionKey.includes('aerial')) {
            playerDefending.aerialDuelsWon += 1;
            playerDefending.blocksAndRecoveries += 1;
          } else if (actionKey.includes('second-ball')) {
            playerDefending.blocksAndRecoveries += 1;
          } else if (actionKey.includes('block')) {
            playerDefending.blocksAndRecoveries += 1;
            playerDefending.clearances += 1;
          } else {
            playerDefending.tacklesWon += 1;
            playerDefending.blocksAndRecoveries += 1;
            if (state.position !== 'GOL' && actionKey === 'last-man-tackle') {
              ratingFactors.lastManTackles += 1;
            }
          }
        }
        events.push({
          id: `ev-dec-${match.minute}`,
          minute: Math.floor(match.minute),
          type: isGoalkeeperSave ? 'SAVE' : 'CHANCE',
          team: teamSide,
          playerInvolved: true,
          text: option.outcomeTag === 'PENALTY_SAVE'
            ? `DEFESA DE PÊNALTI! ${state.playerName} chega à cobrança e impede o gol. ${successNarration()}`
            : successNarration(),
        });
      }
    }
  } else {
    xpEarned += 10;
    if (option.rewardType === 'SAVE_GOAL') {
      if (match.playerIsHome) {
        awayGoals += 1;
        awayShots += 1;
      } else {
        homeGoals += 1;
        homeShots += 1;
      }
      if (state.position === 'GOL') {
        playerGoalkeeping.shotsOnTargetFaced += 1;
        playerGoalkeeping.goalsConceded += 1;
        playerGoalkeeping.expectedGoalsOnTarget = Number((playerGoalkeeping.expectedGoalsOnTarget + 0.32).toFixed(2));
      }
      if (option.outcomeTag === 'HIGH_RISK' && rng() < 0.28) {
        ratingFactors.penaltiesConceded += 1;
      } else {
        ratingFactors.errorsLeadingToGoal += 1;
      }
      if (option.statKey === 'defending' && state.position !== 'GOL') {
        ratingFactors.lostChallenges += 1;
      }
      events.push({
        id: `ev-dec-${match.minute}`,
        minute: Math.floor(match.minute),
        type: 'GOAL',
        team: match.playerIsHome ? 'AWAY' : 'HOME',
        playerInvolved: true,
        text: failureNarration(),
      });
    } else {
      if (!isGoalkeeperDistribution) {
        if (match.playerIsHome) homeShots += 1;
        else awayShots += 1;
      }
      if (option.rewardType === 'GOAL') {
        ratingFactors.bigChancesMissed += 1;
        // Reuse the existing shot-outcome roll so the description matches the
        // recorded match event without introducing another random draw.
        const shotOnTarget = rng() < 0.5;
        if (shotOnTarget) {
          playerAttacking.shotsOnTarget += 1;
          if (option.outcomeTag !== 'PENALTY_WIN') failureContext = 'SHOT_SAVED';
        } else {
          playerAttacking.shotsOffTarget += 1;
          if (option.outcomeTag !== 'PENALTY_WIN') failureContext = 'SHOT_OFF_TARGET';
        }
      } else if (option.statKey === 'defending') {
        ratingFactors.lostChallenges += 1;
      }
      if (isDribbleAction) ratingFactors.unsuccessfulDribbles += 1;
      events.push({
        id: `ev-dec-${match.minute}`,
        minute: Math.floor(match.minute),
        type: isGoalkeeperDistribution ? 'CHANCE' : 'SAVE',
        team: isGoalkeeperDistribution ? (match.playerIsHome ? 'AWAY' : 'HOME') : teamSide,
        playerInvolved: true,
        text: failureNarration(),
      });
    }
  }

  const playerWon =
    (match.playerIsHome && homeGoals > awayGoals) ||
    (!match.playerIsHome && awayGoals > homeGoals);
  const cleanSheet = (match.playerIsHome ? awayGoals : homeGoals) === 0;
  const computedRating = computeMatchRating({
    minute: match.minute,
    finished: match.finished,
    position: state.position,
    playerWon,
    cleanSheet,
    attacking: playerAttacking,
    creativity: playerCreativity,
    defending: playerDefending,
    factors: ratingFactors,
    minutesPlayed: match.minutesPlayed,
    goalkeeping: playerGoalkeeping,
    goalsConceded: match.playerIsHome ? awayGoals : homeGoals,
  });

  const namedEvents = addRealPlayerNamesToEvents(events, match.events.length, match, state, rng);
  const latestDecisionEvent = namedEvents[namedEvents.length - 1];
  const lastDecisionOutcome = buildDecisionOutcome(
    match.pendingDecision.id,
    Math.floor(match.minute),
    option.label,
    latestDecisionEvent?.text ?? (decisionStatus === 'SUCCESS' ? successNarration() : decisionStatus === 'PARTIAL' ? partialNarration() : failureNarration()),
    decisionStatus
  );
  const tacticalEntry: TacticalMatchLogEntry = {
    id: `${match.pendingDecision.id}:${option.id}`,
    minute: Math.floor(match.minute),
    scenarioLabel: match.pendingDecision.scenarioLabel ?? 'Momento decisivo',
    title: match.pendingDecision.title,
    context: match.pendingDecision.context,
    actionLabel: option.label,
    actionKey: option.actionKey,
    outcomeStatus: lastDecisionOutcome.status,
    outcomeHeadline: lastDecisionOutcome.headline,
    outcomeInterpretation: lastDecisionOutcome.interpretation,
    eventText: lastDecisionOutcome.eventText,
    statKey: option.statKey,
    statValue: option.statValue,
    targetValue: option.targetValue,
    dice: decisionRoll.dice,
    diceSum: decisionRoll.diceSum,
    total: decisionRoll.total,
  };
  const tacticalLog = [...(match.tacticalLog ?? []), tacticalEntry].slice(-48);
  const actionLabelForCoordinates = `${option.actionKey ?? ''} ${option.label}`.toLocaleLowerCase('pt-BR');
  const decisionSpatialType: MatchSpatialAction['type'] = option.rewardType === 'GOAL'
    || /finaliz|chute|arremat|shoot|cavadinha/.test(actionLabelForCoordinates)
    ? 'SHOT'
    : /dribl|conduz|finta|arranc/.test(actionLabelForCoordinates)
      ? 'DRIBBLE'
      : option.statKey === 'defending'
        ? (/intercept|antecipa/.test(actionLabelForCoordinates) ? 'INTERCEPTION' : 'TACKLE')
        : option.statKey === 'creativity'
          ? 'PASS'
          : 'TOUCH';
  const decisionDirection = getTeamAttackingDirection(match.playerIsHome, match.minute);
  const decisionShotOrigin = decisionSpatialType === 'SHOT'
    ? getCareerPlayerShotOrigin(match, state, match.minute)
    : null;
  const decisionSpatialAction: MatchSpatialAction = {
    id: `sp-decision-${match.fixtureId}-${match.pendingDecision.id}-${option.id}`,
    minute: Math.max(1, Math.min(90, Math.round(match.minute))),
    playerId: `career:${state.id}`,
    playerName: state.playerName,
    team: match.playerIsHome ? 'HOME' : 'AWAY',
    type: decisionSpatialType,
    x: decisionShotOrigin?.x ?? clamp(match.ballX, 2, 98),
    y: decisionShotOrigin?.y ?? clamp(match.ballY, 2, 98),
    ...(decisionSpatialType === 'PASS' ? {
      endX: clamp(match.ballX + decisionDirection * 14, 2, 98),
      endY: clamp(match.ballY, 2, 98),
    } : {}),
    successful: decisionStatus === 'SUCCESS',
    ...(decisionSpatialType === 'SHOT' ? {
      onTarget: decisionStatus !== 'FAILURE',
      goal: playerGoals > match.playerGoals,
    } : {}),
  };
  const spatialActions = [...(match.spatialActions ?? []), decisionSpatialAction].slice(-4000);

  const decisionMomentum =
    getDecisionAttackingSideSign(
      match.playerIsHome,
      match.pendingDecision.options,
      option
    ) * 90;
  const momentumByMinute = overwriteCurrentMomentumMinute(
    match.momentumByMinute ?? [],
    match.minute,
    decisionMomentum
  );

  return {
    ...match,
    homeGoals,
    awayGoals,
    homeShots,
    awayShots,
    playerGoals,
    playerAssists,
    playerSaves,
    playerKeyPlays,
    playerRating: computedRating.rating,
    playerRatingReady: computedRating.ready,
    ratingFactors,
    playerAttacking,
    playerCreativity,
    playerDefending,
    playerGoalkeeping,
    xpEarned,
    events: namedEvents,
    momentumByMinute,
    tacticalLog,
    spatialActions,
    pendingDecision: null,
    lastDecisionRoll: decisionRoll,
    lastDecisionOutcome,
  };
}

function chooseAutonomousDecisionOption(
  match: LiveMatchState,
  state: CareerState,
  rng: () => number
): DecisionOption | null {
  const options = match.pendingDecision?.options ?? [];
  if (options.length === 0) return null;
  if (options.length === 1) return options[0];

  const playerGoals = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const opponentGoals = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const goalDifference = playerGoals - opponentGoals;
  const lateGame = match.minute >= 68;
  const urgency = lateGame && (
    goalDifference < 0 ||
    (match.isKnockout && goalDifference === 0 && match.minute >= 78)
  );
  const protectingLead = lateGame && goalDifference > 0;

  const primaryAttribute: Record<Position, keyof PlayerStats> = {
    ATA: 'attacking',
    MEI: 'creativity',
    VOL: 'defending',
    ZAG: 'defending',
    GOL: 'defending',
  };

  const weightedOptions = options.map((option) => {
    let tacticalBonus = option.statKey === primaryAttribute[state.position] ? 6 : 0;
    if (state.position === 'ATA') {
      if (option.rewardType === 'GOAL') tacticalBonus += 5;
      if (option.statKey === 'technical') tacticalBonus += 2;
    } else if (state.position === 'MEI') {
      if (option.rewardType === 'ASSIST') tacticalBonus += 6;
      if (option.rewardType === 'KEY_PLAY') tacticalBonus += 2;
    } else if (state.position === 'GOL' && option.rewardType === 'SAVE_GOAL') {
      tacticalBonus += 6;
    } else if ((state.position === 'VOL' || state.position === 'ZAG') && option.statKey === 'defending') {
      tacticalBonus += 3;
    }

    const risk = option.riskLevel ?? 'EQUILIBRADA';
    let gameStateBonus = 0;
    if (urgency) {
      gameStateBonus = risk === 'OUSADA' ? 8 : risk === 'EQUILIBRADA' ? 2 : -4;
    } else if (protectingLead) {
      gameStateBonus = risk === 'SEGURA' ? 7 : risk === 'EQUILIBRADA' ? 2 : -6;
    } else {
      gameStateBonus = risk === 'EQUILIBRADA' ? 4 : risk === 'SEGURA' ? 2 : 0;
    }

    if (state.energy < 35 && risk === 'OUSADA') gameStateBonus -= 3;
    const actionKey = option.actionKey ?? option.id;
    const recentRepeatPenalty = (match.tacticalLog ?? []).slice(-2).some(
      (entry) => entry.actionKey && entry.actionKey === actionKey
    ) ? 3 : 0;
    const score = Math.max(
      8,
      option.successRate + tacticalBonus + gameStateBonus - recentRepeatPenalty
    );

    return { option, weight: Math.pow(score, 2.2) };
  });

  const totalWeight = weightedOptions.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;
  for (const item of weightedOptions) {
    roll -= item.weight;
    if (roll <= 0) return item.option;
  }
  return weightedOptions[weightedOptions.length - 1].option;
}

export function simulateRemainderOfMatch(
  match: LiveMatchState,
  state: CareerState,
  rng: () => number = cryptoRandom,
  deferPenaltyChoice = false,
): LiveMatchState {
  let current = match;
  let guard = 0;
  // Keep the same deterministic simulation quantum as live play. Larger batch
  // sizes previously produced fewer statistical actions per full match.
  while (!current.finished && guard < 100) {
    guard += 1;
    if (current.pendingPenaltyShootout) {
      if (deferPenaltyChoice) break;
      current = resolvePenaltyShootout(current, state, false, rng);
    } else if (current.pendingDecision) {
      const selected = chooseAutonomousDecisionOption(current, state, rng);
      if (!selected) break;
      current = resolveDecisionMoment(current, selected.id, state, rng);
    } else {
      current = advanceMatchMinute(current, state, rng, MATCH_SIMULATION_QUANTUM_MINUTES);
    }
  }
  return current;
}

function updateStandingsWithFixture(
  standings: LeagueRow[],
  fixture: Fixture
): LeagueRow[] {
  if (fixture.competition !== 'LIGA') return standings;
  return standings.map((row) => {
    if (row.clubId !== fixture.homeClubId && row.clubId !== fixture.awayClubId) {
      return row;
    }
    const isHome = row.clubId === fixture.homeClubId;
    const gf = isHome ? fixture.homeGoals : fixture.awayGoals;
    const ga = isHome ? fixture.awayGoals : fixture.homeGoals;
    const won = gf > ga ? 1 : 0;
    const drawn = gf === ga ? 1 : 0;
    const lost = gf < ga ? 1 : 0;
    return {
      ...row,
      played: row.played + 1,
      won: row.won + won,
      drawn: row.drawn + drawn,
      lost: row.lost + lost,
      gf: row.gf + gf,
      ga: row.ga + ga,
      points: row.points + won * 3 + drawn,
    };
  });
}

function getPositionClubBenchmark(club: Club, position: Position, worldTransfers: readonly WorldTransferRecord[] = []): number {
  // Recruitment departments value different parts of a squad depending on the role.
  const weights: Record<Position, [number, number, number]> = {
    ATA: [0.64, 0.14, 0.22],
    MEI: [0.40, 0.22, 0.38],
    VOL: [0.24, 0.48, 0.28],
    ZAG: [0.14, 0.62, 0.24],
    GOL: [0.08, 0.68, 0.24],
  };
  const [attackWeight, defenseWeight, prestigeWeight] = weights[position];
  const clubProfileBenchmark = Math.round(
    club.attack * attackWeight +
      club.defense * defenseWeight +
      club.prestige * prestigeWeight
  );
  const actualPositionalBenchmark = getSquadPositionBenchmark(club, position, worldTransfers);
  return Math.max(clubProfileBenchmark, actualPositionalBenchmark);
}

function getOfferRole(
  scoutingLevel: number,
  clubBenchmark: number
): TransferOffer['role'] | null {
  const difference = scoutingLevel - clubBenchmark;
  if (difference >= 12) return 'ESTRELA';
  if (difference >= -3) return 'TITULAR';
  if (difference >= -13) return 'ROTAÇÃO';
  return null;
}

function getScoutingRating(state: CareerState): { average: number; matches: number; scope: 'temporada' | 'carreira' | 'perfil' } {
  if (state.seasonMatches > 0) {
    return {
      average: state.seasonRatingSum / state.seasonMatches,
      matches: state.seasonMatches,
      scope: 'temporada',
    };
  }
  if (state.careerMatches > 0) {
    return {
      average: state.careerRatingSum / state.careerMatches,
      matches: state.careerMatches,
      scope: 'carreira',
    };
  }
  return { average: 6.6, matches: 0, scope: 'perfil' };
}

function getPositionAttributeLabel(position: Position): { key: keyof PlayerStats; label: string } {
  const focus: Record<Position, { key: keyof PlayerStats; label: string }> = {
    ATA: { key: 'attacking', label: 'Shooting' },
    MEI: { key: 'creativity', label: 'Passing' },
    VOL: { key: 'defending', label: 'Defesa' },
    ZAG: { key: 'defending', label: 'Defesa' },
    GOL: { key: 'defending', label: 'Defesa' },
  };
  return focus[position];
}

function getOfferSalary(
  state: CareerState,
  currentClub: Club,
  targetClub: Club,
  role: TransferOffer['role'],
  averageRating: number,
  isRenewal = false
): number {
  const playerLevel = getPlayerLevel(state.stats, state.position);
  const performanceAdjustment = clamp((averageRating - 6.5) * 0.8, -2, 2.5);
  const contractLevel = clamp(playerLevel + performanceAdjustment, 48, 99);
  const marketEstimate = estimateWeeklySalaryBRL({
    club: targetClub,
    playerLevel: contractLevel,
    role,
    averageRating,
    age: state.age,
    position: state.position,
    isRenewal,
  });
  // A renewal may add a modest loyalty premium, but the market model—not the old save salary—sets the wage band.
  const loyaltyPremium = isRenewal ? 1.03 + Math.max(0, state.coachTrust - 65) * 0.001 : 1;
  return Math.max(500, Math.round((marketEstimate * loyaltyPremium) / 50) * 50);
}

function buildOfferReason(
  state: CareerState,
  averageRating: number,
  ratingMatches: number,
  ratingScope: 'temporada' | 'carreira' | 'perfil',
  role: TransferOffer['role'],
  isRenewal = false
): string {
  const position = getPositionLabel(state.position).toLowerCase();
  const focus = getPositionAttributeLabel(state.position);
  const attributeValue = state.stats[focus.key];
  const roleText = role === 'ESTRELA' ? 'protagonista do projeto' : role === 'TITULAR' ? 'titular' : role === 'POUCAS_CHANCES' ? 'uma opção de desenvolvimento com poucas oportunidades imediatas' : 'opção de rotação';
  const performanceText = ratingMatches > 0
    ? `Média ${averageRating.toFixed(1).replace('.', ',')} em ${ratingMatches} ${ratingMatches === 1 ? 'partida' : 'partidas'} na ${ratingScope}.`
    : `O departamento de análise avaliou seu perfil técnico e físico.`;

  if (isRenewal) {
    return `${performanceText} O clube quer manter o ${position} no elenco e oferece continuidade como ${roleText}. Seu ${focus.label} (${attributeValue}) pesa na avaliação da comissão.`;
  }

  return `${performanceText} O clube procura um ${position} com seu perfil e projeta você como ${roleText}. O atributo ${focus.label} (${attributeValue}) foi um dos pontos observados pelos scouts.`;
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function generateTransferOffers(
  state: CareerState,
  rng: () => number,
  forceContractDecision = false
): TransferOffer[] {
  const currentClub = getClubById(state.clubId);
  const playerLevel = getPlayerLevel(state.stats, state.position);
  const rating = getScoutingRating(state);
  const averageRating = clamp(rating.average, 4, 10);
  const currentBenchmark = getPositionClubBenchmark(currentClub, state.position, state.worldTransfers ?? []);
  const averageMinutes = state.seasonMatches > 0
    ? (state.seasonMinutesPlayed ?? 0) / state.seasonMatches
    : 55;

  // Scouts combine the position-specific attributes with current form, exposure and trust.
  const formBonus = (averageRating - 6.5) * 4.5;
  const exposureBonus = clamp((averageMinutes - 55) * 0.06, -2, 3);
  const trustBonus = (state.coachTrust - 60) * 0.045;
  const scoutingLevel = clamp(
    playerLevel + formBonus + exposureBonus + trustBonus,
    45,
    105
  );
  const maxReachableStrength = Math.max(
    currentBenchmark + 5,
    scoutingLevel + 26 + Math.max(0, averageRating - 7) * 4
  );
  const maxPrestigeRise = clamp(
    3 + (averageRating - 6.5) * 9 + (playerLevel - currentBenchmark) * 0.12,
    2,
    20
  );

  const transferLocked = isTransferLockedByRecentMove(state) && !forceContractDecision;
  const candidates = CLUBS.filter((club) => {
    if (transferLocked) return false;
    if (club.id === state.clubId) return false;
    const prestigeDelta = club.prestige - currentClub.prestige;
    const clubBenchmark = getPositionClubBenchmark(club, state.position, state.worldTransfers ?? []);
    const role = getOfferRole(scoutingLevel, clubBenchmark);
    return (
      prestigeDelta >= -23 &&
      prestigeDelta <= maxPrestigeRise &&
      clubBenchmark <= maxReachableStrength &&
      role !== null
    );
  });

  const rankedCandidates = candidates
    .map((club) => {
      const benchmark = getPositionClubBenchmark(club, state.position, state.worldTransfers ?? []);
      const role = getOfferRole(scoutingLevel, benchmark)!;
      const fitDifference = Math.abs(scoutingLevel - benchmark);
      const leagueContinuityBonus = club.leagueId === currentClub.leagueId ? 1.5 : 0;
      // Small deterministic noise prevents the same clubs from appearing every refresh.
      const scoutingScore = 40 - fitDifference + leagueContinuityBonus + rng() * 5;
      return { club, role, scoutingScore };
    })
    .sort((a, b) => b.scoutingScore - a.scoutingScore);

  let selectedCandidates = shuffleWithRng(
    rankedCandidates.slice(0, forceContractDecision ? 10 : 6),
    rng
  ).slice(0, forceContractDecision ? 2 : averageRating >= 7.6 ? 3 : 2);

  // A compulsory contract decision must always show two external clubs. If the strict
  // scouting filter found fewer than two, widen the shortlist gradually while keeping
  // club fit, salary and role calculations from the same market model.
  if (forceContractDecision && selectedCandidates.length < 2) {
    const alreadySelected = new Set(selectedCandidates.map((item) => item.club.id));
    const fallback = CLUBS
      .filter((club) => club.id !== state.clubId && !alreadySelected.has(club.id))
      .map((club) => {
        const benchmark = getPositionClubBenchmark(club, state.position, state.worldTransfers ?? []);
        const projectedRole = getOfferRole(scoutingLevel, benchmark) ?? 'POUCAS_CHANCES';
        return {
          club,
          role: projectedRole,
          scoutingScore: 42 - Math.abs(scoutingLevel - benchmark) + rng() * 4,
        };
      })
      .sort((a, b) => b.scoutingScore - a.scoutingScore);
    selectedCandidates = [
      ...selectedCandidates,
      ...shuffleWithRng(fallback.slice(0, 8), rng).slice(0, 2 - selectedCandidates.length),
    ];
  }

  const offers: TransferOffer[] = selectedCandidates.map(({ club, role }, index) => ({
    id: `transfer-s${state.season}-r${state.round}-${index}-${club.id}`,
    offerType: 'TRANSFER',
    clubId: club.id,
    weeklySalary: getOfferSalary(state, currentClub, club, role, averageRating),
    contractYears: 2 + Math.floor(rng() * 3),
    role,
    reason: buildOfferReason(
      state,
      averageRating,
      rating.matches,
      rating.scope,
      role
    ),
  }));

  if (forceContractDecision) {
    const renewalRole = getOfferRole(scoutingLevel, currentBenchmark) ?? 'POUCAS_CHANCES';
    const renewalYears = renewalRole === 'ESTRELA' && averageRating >= 7.5
      ? 3 + Math.floor(rng() * 2)
      : 2 + Math.floor(rng() * 2);
    const renewal: TransferOffer = {
      id: `renewal-expired-s${state.season}-${currentClub.id}`,
      offerType: 'RENEWAL',
      clubId: currentClub.id,
      weeklySalary: getOfferSalary(
        state,
        currentClub,
        currentClub,
        renewalRole,
        averageRating,
        true
      ),
      contractYears: renewalYears,
      role: renewalRole,
      reason: buildOfferReason(
        state,
        averageRating,
        rating.matches,
        rating.scope,
        renewalRole,
        true
      ),
    };
    return [renewal, ...offers.slice(0, 2)];
  }

  // The current club can also make a renewal offer, especially near the final contract year
  // or after a strong run of performances. This is a separate decision from a transfer.
  const contractExpiring = state.contractYearsLeft <= 1;
  const strongSeason =
    state.seasonMatches >= 4 &&
    averageRating >= 7.2 &&
    scoutingLevel >= currentBenchmark - 8;
  if (contractExpiring || strongSeason) {
    const renewalChance = contractExpiring
      ? clamp(
          0.55 +
            (averageRating - 6.5) * 0.18 +
            (playerLevel - currentBenchmark) * 0.003 +
            (state.coachTrust - 60) * 0.004,
          0.2,
          0.95
        )
      : clamp(
          0.12 +
            Math.max(0, averageRating - 7) * 0.25 +
            Math.max(0, playerLevel - currentBenchmark) * 0.008 +
            (state.coachTrust - 65) * 0.003,
          0.08,
          0.55
        );

    if (rng() < renewalChance) {
      const renewalRole = getOfferRole(scoutingLevel, currentBenchmark) ?? 'ROTAÇÃO';
      const renewalYears = renewalRole === 'ESTRELA' && averageRating >= 7.5
        ? 3 + Math.floor(rng() * 2)
        : 2 + Math.floor(rng() * 2);
      offers.unshift({
        id: `renewal-s${state.season}-r${state.round}-${currentClub.id}`,
        offerType: 'RENEWAL',
        clubId: currentClub.id,
        weeklySalary: getOfferSalary(
          state,
          currentClub,
          currentClub,
          renewalRole,
          averageRating,
          true
        ),
        contractYears: renewalYears,
        role: renewalRole,
        reason: buildOfferReason(
          state,
          averageRating,
          rating.matches,
          rating.scope,
          renewalRole,
          true
        ),
      });
    }
  }

  return offers;
}

export function commitMatchResult(
  state: CareerState,
  match: LiveMatchState,
  rng: () => number = cryptoRandom,
  commitOptions: { playedByUser?: boolean } = {}
): {
  nextState: CareerState;
  newOffers: TransferOffer[];
  unlockedTrophy?: Trophy;
  seasonEnded: boolean;
} {
  if (state.contractDecisionRequired) {
    return { nextState: state, newOffers: state.offers, seasonEnded: false };
  }
  const currentClub = getClubById(state.clubId);
  const actualMinutesPlayed = Math.round(
    clamp(match.minutesPlayed ?? match.playerMinutesTarget ?? 90, 0, 90)
  );
  const minutesDevelopmentXp = calculateMinutesDevelopmentXp(actualMinutesPlayed);
  const energyAtKickoff = typeof match.energyAtKickoff === 'number' ? match.energyAtKickoff : state.energy;
  const energyCost = calculateMatchEnergyCost(actualMinutesPlayed, state.stats.stamina);
  const playedMatchDay = typeof match.scheduledDay === 'number' ? match.scheduledDay : getFixtureCalendarDay(state.fixtures.find((fixture) => fixture.id === match.fixtureId) ?? { round: state.round } as Fixture);
  let fixtures = state.fixtures.map((f) =>
    f.id === match.fixtureId
      ? {
          ...f,
          played: true,
          playedByUser: state.seasonMode === 'COMPACT' && commitOptions.playedByUser === true,
          homeGoals: match.homeGoals,
          awayGoals: match.awayGoals,
          penaltiesWinnerId: match.penaltiesResult?.winnerId,
        }
      : f
  );

  let standings = [...state.standings];
  const playedFixture = fixtures.find((f) => f.id === match.fixtureId)!;

  if (playedFixture.competition === 'LIGA') {
    standings = updateStandingsWithFixture(standings, playedFixture);
    fixtures = fixtures.map((f) => {
      if (
        f.round === playedFixture.round &&
        f.competition === 'LIGA' &&
        f.id !== playedFixture.id &&
        !f.played
      ) {
        const hc = getClubById(f.homeClubId);
        const ac = getClubById(f.awayClubId);
        const hg = Math.max(0, Math.round(rng() * 2.5 + (hc.attack - ac.defense) * 0.04));
        const ag = Math.max(0, Math.round(rng() * 2.1 + (ac.attack - hc.defense) * 0.04));
        const updated = { ...f, played: true, homeGoals: hg, awayGoals: ag };
        standings = updateStandingsWithFixture(standings, updated);
        return updated;
      }
      return f;
    });
  }

  const playerGoalsForTeam = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const goalsConceded = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const cleanSheet = goalsConceded === 0 ? 1 : 0;

  let outcome: 'V' | 'E' | 'D' = 'E';
  if (match.penaltiesResult) {
    outcome = match.penaltiesResult.winnerId === state.clubId ? 'V' : 'D';
  } else if (playerGoalsForTeam > goalsConceded) {
    outcome = 'V';
  } else if (playerGoalsForTeam < goalsConceded) {
    outcome = 'D';
  }

  let cupEliminated = state.cupEliminated;
  let cupStage = state.cupStage;
  let continentalEliminated = state.continentalEliminated;
  let continentalStage = state.continentalStage;
  let continentalQualified = state.continentalQualified;
  let unlockedTrophy: Trophy | undefined;
  const trophies = [...state.trophies];
  const news = [...state.news];

  const leagueMeta = getLeagueMeta(currentClub.leagueId);

  if (playedFixture.competition === 'COPA') {
    if (outcome === 'D') {
      cupEliminated = true;
      news.unshift({
        id: `news-cup-out-${state.season}-${playedFixture.round}`,
        season: state.season,
        round: playedFixture.round,
        title: `Fim do sonho na ${leagueMeta.cupName} (${playedFixture.stageLabel})`,
        body: `O ${currentClub.name} lutou até o fim, mas acabou eliminado na fase ${playedFixture.stageLabel}.`,
        category: 'COPA',
      });
    } else if (cupStage === 4) {
      unlockedTrophy = {
        id: `trophy-copa-s${state.season}`,
        name: leagueMeta.cupName,
        season: state.season,
        clubName: currentClub.name,
        competition: 'COPA',
        decidedInFinal: match.playerGoals > 0 || match.playerAssists > 0 || match.isMotm,
      };
      trophies.push(unlockedTrophy);
      continentalQualified = true;
      news.unshift({
        id: `news-cup-win-${state.season}`,
        season: state.season,
        round: playedFixture.round,
        title: `CAMPEÃO DA ${leagueMeta.cupName.toUpperCase()}! ${currentClub.name} faz história!`,
        body: `${state.playerName} brilha na grande decisão e ergue a taça nacional com alma copeira!`,
        category: 'COPA',
      });
    } else {
      cupStage += 1;
    }
  }

  if (playedFixture.competition === 'CONTINENTAL') {
    if (outcome === 'D') {
      continentalEliminated = true;
    } else if (continentalStage === 2) {
      unlockedTrophy = {
        id: `trophy-lib-s${state.season}`,
        name: leagueMeta.continentalName,
        season: state.season,
        clubName: currentClub.name,
        competition: 'CONTINENTAL',
        decidedInFinal: true,
      };
      trophies.push(unlockedTrophy);
      news.unshift({
        id: `news-lib-win-${state.season}`,
        season: state.season,
        round: playedFixture.round,
        title: `GLÓRIA CONTINENTAL! ${currentClub.name} conquista a ${leagueMeta.continentalName}!`,
        body: `${state.playerName} entra para a história após atuação memorável na grande final!`,
        category: 'COPA',
      });
    } else {
      continentalStage += 1;
    }
  }

  // Seasonal development progress; attributes remain unchanged until the offseason review.
  const phase = getCareerPhase(state.age);
  let rawXp = Math.round(match.xpEarned * 0.38) + minutesDevelopmentXp;
  if (
    match.playerAttacking.goals > match.playerAttacking.expectedGoals &&
    match.playerAttacking.goals >= 1
  ) {
    rawXp += 8;
  }
  if (
    match.playerCreativity.keyPasses >= 3 ||
    (match.playerCreativity.assists >= 1 &&
      match.playerCreativity.assists >= match.playerCreativity.expectedAssists)
  ) {
    rawXp += 8;
  }
  if (
    match.playerDefending.tacklesWon >= 3 ||
    match.playerDefending.interceptions >= 3 ||
    (cleanSheet === 1 &&
      (state.position === 'ZAG' || state.position === 'VOL' || state.position === 'GOL'))
  ) {
    rawXp += 8;
  }
  if (match.playerRating >= 8.0) {
    rawXp += 10;
  }

  // XP now represents seasonal development progress only. Attributes are frozen during
  // the season and are recalculated once, at the offseason, from the average rating and stats.
  const xp = clamp(
    state.xp + Math.round(rawXp * phase.growthMultiplier),
    0,
    100
  );
  const nextPlayerLevel = getPlayerLevel(state.stats, state.position);
  const moraleDelta = outcome === 'V' ? 6 : outcome === 'E' ? 1 : -5;
  const fanDelta =
    match.playerGoals * 4 +
    match.playerAssists * 3 +
    (match.isMotm ? 5 : 0) -
    (outcome === 'D' ? 3 : 0);

  let selecaoCaps = state.selecaoCaps;
  let selecaoGoals = state.selecaoGoals;
  if ((nextPlayerLevel >= 77 || match.playerRating >= 8.4) && rng() < 0.25) {
    selecaoCaps += 1;
    if (state.position === 'ATA' || state.position === 'MEI') {
      if (rng() < 0.45) selecaoGoals += 1;
    }
    news.unshift({
      id: `news-sel-s${state.season}-r${playedFixture.round}`,
      season: state.season,
      round: playedFixture.round,
      title: `Convocação para a Seleção Brasileira!`,
      body: `Em grande fase no ${currentClub.name}, ${state.playerName} é chamado para defender a Amarelinha.`,
      category: 'SELECAO',
    });
  }

  const nextSeasonAttacking = mergeAttackingMetrics(
    state.seasonAttacking,
    match.playerAttacking
  );
  const nextCareerAttacking = mergeAttackingMetrics(
    state.careerAttacking,
    match.playerAttacking
  );
  const nextSeasonCreativity = mergeCreativityMetrics(
    state.seasonCreativity,
    match.playerCreativity
  );
  const nextCareerCreativity = mergeCreativityMetrics(
    state.careerCreativity,
    match.playerCreativity
  );
  const nextSeasonDefending = mergeDefendingMetrics(
    state.seasonDefending,
    match.playerDefending
  );
  const nextCareerDefending = mergeDefendingMetrics(
    state.careerDefending,
    match.playerDefending
  );

  const opponentId = match.playerIsHome ? match.awayClubId : match.homeClubId;
  const opponentClub = getClubById(opponentId);
  const nextRatingEntry: MatchRatingEntry = {
    id: `${match.fixtureId}-${state.careerMatches + 1}`,
    label: opponentClub.shortName,
    competitionName: match.competitionName,
    rating: match.playerRating,
    redCard: match.playerRedCard,
    goals: match.playerGoals,
    assists: match.playerAssists,
  };
  const recentRatings = [...(state.recentRatings ?? []), nextRatingEntry].slice(-12);

  const baseStints = getChronologicalTrajectory(state);
  const updatedStints = baseStints.map((stint, idx) => {
    if (idx !== baseStints.length - 1) {
      return { ...stint, isCurrent: false };
    }
    const nextTrophies =
      unlockedTrophy && !stint.trophies.includes(unlockedTrophy.name)
        ? [...stint.trophies, unlockedTrophy.name]
        : stint.trophies;
    return {
      ...stint,
      endSeason: Math.max(stint.endSeason, state.season),
      endAge: Math.max(stint.endAge, state.age),
      matches: stint.matches + 1,
      minutesPlayed: (stint.minutesPlayed ?? 0) + actualMinutesPlayed,
      goals: stint.goals + match.playerGoals,
      assists: stint.assists + match.playerAssists,
      ratingSum: Number((stint.ratingSum + match.playerRating).toFixed(2)),
      trophies: nextTrophies,
      isCurrent: true,
    };
  });

  let nextState: CareerState = {
    ...state,
    stats: state.stats,
    xp,
    energy: clamp(energyAtKickoff - energyCost, 15, 100),
    lastMatchDay: playedMatchDay,
    morale: clamp(state.morale + moraleDelta, 10, 100),
    teamChemistry: calculateTeamChemistryAfterMatch(state.teamChemistry, match, outcome),
    fanTrust: clamp(state.fanTrust + fanDelta, 10, 100),
    coachTrust: clamp(state.coachTrust + (match.playerRating >= 7.0 ? 4 : -2), 10, 100),
    balance: state.balance + state.weeklySalary + (match.isMotm ? 2500 : 0),
    selecaoCaps,
    selecaoGoals,
    seasonMatches: state.seasonMatches + 1,
    compactManualMatches: state.seasonMode === 'COMPACT'
      ? Math.max(
          (state.compactManualMatches ?? 0) + (commitOptions.playedByUser ? 1 : 0),
          fixtures.filter((fixture) => fixture.playedByUser).length
        )
      : 0,
    seasonMinutesPlayed: (state.seasonMinutesPlayed ?? 0) + actualMinutesPlayed,
    seasonGoals: state.seasonGoals + match.playerGoals,
    seasonAssists: state.seasonAssists + match.playerAssists,
    seasonCleanSheets: state.seasonCleanSheets + cleanSheet,
    seasonRatingSum: Number((state.seasonRatingSum + match.playerRating).toFixed(2)),
    seasonAttacking: nextSeasonAttacking,
    seasonCreativity: nextSeasonCreativity,
    seasonDefending: nextSeasonDefending,
    careerMatches: state.careerMatches + 1,
    careerMinutesPlayed: (state.careerMinutesPlayed ?? 0) + actualMinutesPlayed,
    careerGoals: state.careerGoals + match.playerGoals,
    careerAssists: state.careerAssists + match.playerAssists,
    careerCleanSheets: state.careerCleanSheets + cleanSheet,
    careerRatingSum: Number((state.careerRatingSum + match.playerRating).toFixed(2)),
    careerAttacking: nextCareerAttacking,
    careerCreativity: nextCareerCreativity,
    careerDefending: nextCareerDefending,
    knockoutGoals: state.knockoutGoals + (match.isKnockout ? match.playerGoals : 0),
    motmCount: state.motmCount + (match.isMotm ? 1 : 0),
    recentForm: [outcome, ...state.recentForm].slice(0, 5),
    recentRatings,
    recentActionKeys: [
      ...(state.recentActionKeys ?? []),
      ...(match.tacticalLog ?? []).map((entry) => entry.actionKey).filter((key): key is string => Boolean(key)),
    ].slice(-18),
    recentChoiceActionKeys: [
      ...(state.recentChoiceActionKeys ?? []),
      ...(match.recentChoiceActionKeys ?? []),
    ].slice(-36),
    recentChoiceLabels: [
      ...(state.recentChoiceLabels ?? []),
      ...(match.recentChoiceLabels ?? []),
    ].slice(-36),
    fixtures,
    standings,
    cupEliminated,
    cupStage,
    continentalQualified,
    continentalEliminated,
    continentalStage,
    trophies,
    clubStints: updatedStints,
    news: news.slice(0, 14),
  };

  // Training advances in match units: each official match is one session in the
  // active three-match focus. Rewards are applied before a possible offseason.
  const previousApprovedTrainingCycles = normalizeTrainingState(nextState.training).completedCycles;
  const trainingUpdate = applyTrainingMatch(nextState, match);
  const specialSkillPointsEarned = calculateSpecialSkillPointsEarned(
    previousApprovedTrainingCycles,
    trainingUpdate.training.completedCycles,
  );
  nextState = {
    ...nextState,
    stats: trainingUpdate.stats,
    training: trainingUpdate.training,
    specialSkillPoints: Math.min(999, (nextState.specialSkillPoints ?? 0) + specialSkillPointsEarned),
  };

  let newOffers = state.offers;
  const previousPositionBenchmark = getPositionClubBenchmark(currentClub, state.position, state.worldTransfers ?? []);
  const playerLevelAfterTraining = getPlayerLevel(nextState.stats, state.position);
  const playerReachedNewMarketTier =
    getPlayerLevel(state.stats, state.position) < previousPositionBenchmark + 4 &&
    playerLevelAfterTraining >= previousPositionBenchmark + 4;
  if (nextState.seasonMatches % 4 === 0 || playerReachedNewMarketTier) {
    newOffers = generateTransferOffers(nextState, rng);
    nextState = { ...nextState, offers: newOffers };
  }

  const remaining = getNextPlayableFixture(nextState);
  let seasonEnded = false;
  if (!remaining) {
    seasonEnded = true;
    nextState = advanceToNextSeason(nextState, rng);
  } else {
    nextState = { ...nextState, round: remaining.round };
  }

  return { nextState, newOffers, unlockedTrophy, seasonEnded };
}

const STAT_LABELS_PT: Record<keyof PlayerStats, string> = {
  attacking: 'Shooting',
  creativity: 'Passing',
  defending: 'Defending',
  technical: 'Dribbling',
  tactical: 'Intensity',
  stamina: 'Stamina',
};

function normalizeSeasonMetric(value: number, useful: number, elite: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return clamp(((value - useful) / Math.max(0.001, elite - useful)) * 100, 0, 100);
}

function applyOffseasonAgeEvolution(
  state: CareerState,
  avgRating: number,
  rng: () => number
): { nextStats: PlayerStats; summary: string } {
  const nextStats = { ...state.stats };
  const matches = state.seasonMatches;
  const minutes = Math.max(90, state.seasonMinutesPlayed ?? matches * 90);
  const per90 = (value: number) => (value / minutes) * 90;
  const passAccuracy = state.seasonCreativity.passesAttempted > 0
    ? state.seasonCreativity.passesCompleted / state.seasonCreativity.passesAttempted
    : 0;
  // A 7.0-7.5 season is genuinely positive. Rating establishes the development
  // potential; position-relevant statistics decide which attributes benefit most.
  const ratingScore = normalizeSeasonMetric(avgRating, 6.25, 7.85);
  const ratingBlend = (statScore: number, ratingWeight = 0.32) =>
    statScore * (1 - ratingWeight) + ratingScore * ratingWeight;

  const attackingMetricsScore =
    normalizeSeasonMetric(per90(state.seasonAttacking.goals), 0.12, 0.65) * 0.28 +
    normalizeSeasonMetric(per90(state.seasonAttacking.expectedGoals), 0.12, 0.65) * 0.24 +
    normalizeSeasonMetric(per90(state.seasonAttacking.shotsOnTarget), 0.35, 1.8) * 0.22 +
    normalizeSeasonMetric(per90(state.seasonAttacking.touchesInBox), 0.8, 3.5) * 0.16 +
    normalizeSeasonMetric(per90(state.seasonAttacking.dribblesCompleted), 0.35, 1.8) * 0.10;

  const creativityMetricsScore =
    normalizeSeasonMetric(per90(state.seasonCreativity.assists), 0.04, 0.32) * 0.18 +
    normalizeSeasonMetric(per90(state.seasonCreativity.expectedAssists), 0.05, 0.35) * 0.17 +
    normalizeSeasonMetric(per90(state.seasonCreativity.keyPasses), 0.25, 1.8) * 0.22 +
    normalizeSeasonMetric(per90(state.seasonCreativity.progressivePasses), 0.8, 4.5) * 0.16 +
    normalizeSeasonMetric(passAccuracy, 0.68, 0.92) * 0.17 +
    normalizeSeasonMetric(per90(state.seasonCreativity.crossesAndThroughBalls), 0.15, 1.0) * 0.10;

  const defendingActions = state.seasonDefending;
  const defendingMetricsScore = state.position === 'GOL'
    ? ratingScore
    : normalizeSeasonMetric(per90(defendingActions.tacklesWon), 0.15, 1.5) * 0.22 +
      normalizeSeasonMetric(per90(defendingActions.interceptions), 0.10, 1.0) * 0.20 +
      normalizeSeasonMetric(per90(defendingActions.clearances), 0.2, 2.2) * 0.17 +
      normalizeSeasonMetric(per90(defendingActions.aerialDuelsWon), 0.08, 1.2) * 0.14 +
      normalizeSeasonMetric(per90(defendingActions.blocksAndRecoveries), 0.4, 3.0) * 0.27;

  const technicalMetricsScore =
    normalizeSeasonMetric(per90(state.seasonAttacking.dribblesCompleted), 0.35, 2.0) * 0.34 +
    normalizeSeasonMetric(passAccuracy, 0.68, 0.92) * 0.33 +
    normalizeSeasonMetric(per90(state.seasonCreativity.progressivePasses), 0.8, 4.5) * 0.20 +
    normalizeSeasonMetric(per90(state.seasonCreativity.crossesAndThroughBalls), 0.15, 1.0) * 0.13;

  // Tactical has no deep statistical breakdown in this model.
  // It stays a light, general performance descriptor instead of borrowing the
  // defensive and passing metrics already counted by the three main pillars.
  const tacticalMetricsScore = ratingScore;
  const averageMinutesPerMatch = matches > 0 ? state.seasonMinutesPlayed / matches : 0;
  const staminaMetricsScore = normalizeSeasonMetric(averageMinutesPerMatch, 55, 90);

  const scoreByAttribute: Record<keyof PlayerStats, number> = {
    attacking: ratingBlend(attackingMetricsScore),
    creativity: ratingBlend(creativityMetricsScore),
    defending: ratingBlend(defendingMetricsScore),
    technical: ratingBlend(technicalMetricsScore),
    tactical: ratingBlend(tacticalMetricsScore, 0.42),
    stamina: ratingBlend(staminaMetricsScore, 0.18),
  };

  const deltas: Partial<Record<keyof PlayerStats, number>> = {};
  const sufficientSample = matches >= 4 && minutes >= 240;
  if (sufficientSample) {
    // Rating determines how many attributes may grow this offseason. Statistics
    // rank the attributes, so a striker's goals/dribbles and a defender's recoveries
    // influence different parts of the profile instead of giving +1 to everything.
    let growthSlots = 0;
    if (state.age <= 20) {
      growthSlots = avgRating >= 7.75 ? 3 : avgRating >= 7.35 ? 2 : avgRating >= 6.95 ? 1 : 0;
    } else if (state.age <= 24) {
      growthSlots = avgRating >= 7.45 ? 2 : avgRating >= 7.0 ? 1 : 0;
    } else if (state.age <= 28) {
      growthSlots = avgRating >= 7.2 ? 1 : 0;
    } else if (state.age <= 32) {
      growthSlots = avgRating >= 7.5 ? 1 : 0;
    } else if (state.age <= 34) {
      growthSlots = avgRating >= 7.85 ? 1 : 0;
    }

    const primaryPriority: Record<Position, Array<keyof PlayerStats>> = {
      ATA: ['attacking', 'creativity', 'stamina', 'defending'],
      MEI: ['creativity', 'attacking', 'stamina', 'defending'],
      VOL: ['defending', 'stamina', 'creativity', 'attacking'],
      ZAG: ['defending', 'stamina', 'creativity', 'attacking'],
      GOL: ['defending', 'stamina', 'creativity', 'attacking'],
    };
    const priorityIndex = new Map<keyof PlayerStats, number>(primaryPriority[state.position].map((key, index) => [key, index] as const));
    const rankedPrimary = primaryPriority[state.position]
      .slice()
      .sort((a, b) => scoreByAttribute[b] - scoreByAttribute[a] ||
        (priorityIndex.get(a) ?? 99) - (priorityIndex.get(b) ?? 99));
    const canGrow = (key: keyof PlayerStats) => {
      const current = state.stats[key];
      const cap = current >= 88 && avgRating < 8.2 ? current : 92;
      return current < cap;
    };
    const growthKeys = new Set<keyof PlayerStats>(
      rankedPrimary.filter(canGrow).slice(0, growthSlots)
    );

    // Technical and Tactical only become development fallbacks when the main
    // pillars have reached their current growth caps. They do not displace
    // Attacking, Creativity or Defending in ordinary season reviews.
    if (growthKeys.size < growthSlots && avgRating >= 7.5) {
      const supportingKeys: Array<keyof PlayerStats> = ['technical', 'tactical', 'stamina'];
      supportingKeys
        .sort((a, b) => scoreByAttribute[b] - scoreByAttribute[a])
        .forEach((key) => {
          if (growthKeys.size < growthSlots && canGrow(key)) growthKeys.add(key);
        });
    }

    for (const key of Object.keys(scoreByAttribute) as Array<keyof PlayerStats>) {
      const score = scoreByAttribute[key];
      let delta = growthKeys.has(key) ? 1 : 0;

      // Exceptional seasons can deepen one standout attribute, but regular 7.0-7.5
      // seasons should still produce measured progress rather than requiring an 8.0+.
      if (delta > 0 && state.age <= 24 && avgRating >= 7.75 && score >= 82) delta = 2;
      if (delta === 0) {
        if (state.age <= 24 && avgRating < 6.25 && score <= 24) delta = -1;
        else if (state.age <= 29 && avgRating < 6.15 && score <= 20) delta = -1;
        else if (state.age <= 34 && avgRating < 6.4 && score <= 30) delta = -1;
        else if (state.age >= 37) delta = -2;
        else if (state.age >= 35 && avgRating < 7.2) delta = -1;
      }

      if (delta !== 0) {
        const before = nextStats[key];
        const maxCap = before >= 88 && avgRating < 8.2 ? before : 92;
        const after = clamp(before + delta, 30, maxCap);
        const actualDelta = after - before;
        if (actualDelta !== 0) {
          nextStats[key] = after;
          deltas[key] = actualDelta;
        }
      }
    }
  }

  const parts = (Object.entries(deltas) as Array<[keyof PlayerStats, number]>)
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => `${value > 0 ? `+${value}` : value} ${STAT_LABELS_PT[key]}`);
  const summary = !sufficientSample
    ? 'Amostra insuficiente para alterar atributos nesta temporada; os valores foram mantidos.'
    : parts.length > 0
      ? `Avaliação anual (${avgRating.toFixed(1)} de média): ${parts.join(', ')}. A média definiu o volume da evolução e as estatísticas escolheram os atributos. `
      : `Avaliação anual (${avgRating.toFixed(1)} de média): atributos mantidos. A idade, a amostra ou o desempenho não justificaram evolução nesta temporada.`;

  return { nextStats, summary };
}

/** Locally rewrites transfer news into a short, grounded sports-desk note. */
export function buildWorldTransferPressCopy(
  move: WorldTransferRecord,
  variant = 0,
  playerAge?: number
): Pick<CareerNews, 'title' | 'body'> {
  const fromClub = getClubById(move.fromClubId);
  const toClub = getClubById(move.toClubId);
  const hash = [...move.id].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, variant >>> 0);
  const pick = (values: string[]) => values[hash % values.length];
  const displayName = formatPlayerDisplayName(move.playerName);
  const prestigeDifference = toClub.prestige - fromClub.prestige;
  const originalReason = typeof move.reason === 'string' ? move.reason.trim() : '';
  const legacyTemplate = !originalReason || /caminho mais claro|voltar a ser protagonista|identificou espaço para ampliar|concluíram a negociação|novo clube identificou espaço/i.test(originalReason);

  let context = originalReason;
  if (legacyTemplate || !context) {
    if (prestigeDifference >= 9) {
      context = pick([
        `A transferência leva ${displayName} a um ambiente de maior exigência. O salto de patamar também aumenta a concorrência pela posição.`,
        `O destino representa uma subida no nível competitivo. ${displayName} terá de se adaptar a um elenco mais forte e a uma disputa interna mais exigente.`,
        `Com a mudança para um clube de maior prestígio, o próximo desafio será responder à cobrança e conquistar espaço em um cenário mais competitivo.`,
      ]);
    } else if (prestigeDifference <= -9) {
      context = pick([
        `A mudança altera o contexto da carreira: ${displayName} chega a um clube de patamar menor, onde a participação no elenco poderá ganhar outro desenho.`,
        `O novo destino representa um passo para um ambiente competitivo diferente. A expectativa agora é de adaptação ao projeto e à disputa por minutos no ${toClub.name}.`,
        `${displayName} troca um elenco de maior prestígio por um novo cenário. O rendimento em campo determinará o espaço que terá no ${toClub.name}.`,
      ]);
    } else if (playerAge !== undefined && playerAge <= 23) {
      context = pick([
        `Aos ${playerAge} anos, ${displayName} muda de ambiente em uma fase importante de desenvolvimento. O próximo passo será transformar a adaptação em participação dentro do elenco.`,
        `A transferência acontece no início da carreira de ${displayName}. O novo clube oferece outro contexto de treino, concorrência e experiência competitiva.`,
      ]);
    } else if (playerAge !== undefined && playerAge >= 32) {
      context = pick([
        `Aos ${playerAge} anos, ${displayName} leva experiência para um novo elenco. A adaptação ao papel que receber será decisiva nesta etapa.`,
        `A mudança abre uma nova etapa para ${displayName}, agora em um elenco que poderá aproveitar sua experiência e leitura de jogo.`,
      ]);
    } else {
      context = pick([
        `A negociação muda a concorrência no setor do ${toClub.name}. ${displayName} terá de disputar seu espaço e responder às oportunidades que receber.`,
        `${displayName} inicia um novo ciclo no ${toClub.name}. A transferência altera o ambiente de trabalho e a disputa interna pela posição.`,
        `O ${toClub.name} incorpora ${displayName} ao elenco e ganha mais uma alternativa para a temporada. A utilização será definida pelo rendimento e pelas necessidades da equipe.`,
      ]);
    }
  }

  const headline = pick([
    `${displayName} deixa o ${fromClub.shortName} e reforça o ${toClub.shortName}`,
    `${toClub.shortName} confirma a chegada de ${displayName}`,
    `${displayName} inicia novo ciclo após saída do ${fromClub.shortName}`,
  ]);
  const salaryText = pick([
    `O salário semanal estimado no novo vínculo é de R$ ${move.weeklySalaryBRL.toLocaleString('pt-BR')} por semana.`,
    `A remuneração prevista é de aproximadamente R$ ${move.weeklySalaryBRL.toLocaleString('pt-BR')} por semana.`,
    `O acordo foi projetado em R$ ${move.weeklySalaryBRL.toLocaleString('pt-BR')} semanais.`,
  ]);

  return { title: headline, body: `${context} ${salaryText}` };
}

export function buildSeasonCompetitionResults(
  state: CareerState,
  leaguePosition: number,
  trophySource: Trophy[] = state.trophies,
): import('./types').SeasonCompetitionResult[] {
  const played = (state.fixtures ?? []).filter((fixture) => fixture.played);
  const groups = new Map<string, { name: string; type: Fixture['competition']; matches: Fixture[] }>();
  for (const fixture of played) {
    const key = `${fixture.competition}:${fixture.competitionName}`;
    const group = groups.get(key) ?? { name: fixture.competitionName, type: fixture.competition, matches: [] };
    group.matches.push(fixture);
    groups.set(key, group);
  }
  const leagueName = getLeagueMeta(getClubById(state.clubId).leagueId).name;
  const leagueKey = `LIGA:${leagueName}`;
  if (!groups.has(leagueKey)) groups.set(leagueKey, { name: leagueName, type: 'LIGA', matches: [] });

  const results = [...groups.values()].map((group) => {
    const scoredFor = group.matches.reduce((total, fixture) => total + (fixture.homeClubId === state.clubId ? fixture.homeGoals : fixture.awayGoals), 0);
    const scoredAgainst = group.matches.reduce((total, fixture) => total + (fixture.homeClubId === state.clubId ? fixture.awayGoals : fixture.homeGoals), 0);
    const trophyWon = group.type === 'LIGA'
      ? leaguePosition === 1
      : trophySource.some((trophy) => trophy.season === state.season && trophy.competition === group.type && (
        trophy.name === group.name || trophy.name.includes(group.name)
      ));
    let finish = group.type === 'LIGA'
      ? (leaguePosition === 1 ? 'Campeão' : `${leaguePosition}º lugar`)
      : trophyWon ? 'Campeão' : 'Participação';
    if (group.type === 'COPA' && !trophyWon) {
      if (state.cupEliminated) {
        const last = group.matches[group.matches.length - 1];
        finish = /\bfinal\b/i.test(last?.stageLabel ?? '')
          ? 'Vice-campeão'
          : `Eliminado · ${last?.stageLabel ?? 'fase eliminatória'}`;
      } else if (state.cupStage > 1) finish = `Classificado · ${state.cupStage - 1} fase(s)`;
    }
    if (group.type === 'CONTINENTAL' && !trophyWon) {
      if (state.continentalEliminated) {
        const last = group.matches[group.matches.length - 1];
        finish = /\bfinal\b/i.test(last?.stageLabel ?? '')
          ? 'Vice-campeão'
          : `Eliminado · ${last?.stageLabel ?? 'fase continental'}`;
      } else if (state.continentalQualified && state.continentalStage > 1) finish = `Classificado · ${state.continentalStage - 1} fase(s)`;
    }
    return {
      name: group.name,
      type: group.type,
      finish,
      matches: group.matches.length,
      goalsFor: scoredFor,
      goalsAgainst: scoredAgainst,
      important: group.type !== 'LIGA',
    };
  });

  const rank = (type: Fixture['competition']) => type === 'CONTINENTAL' ? 0 : type === 'COPA' ? 1 : 2;
  return results.sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name));
}

export function advanceToNextSeason(
  state: CareerState,
  rng: () => number = cryptoRandom
): CareerState {
  if (state.contractDecisionRequired) return state;
  const currentClub = getClubById(state.clubId);
  const leagueMeta = getLeagueMeta(currentClub.leagueId);
  const sorted = sortStandings(state.standings);
  const leaguePosition = sorted.findIndex((r) => r.clubId === state.clubId) + 1;

  const trophies = [...state.trophies];
  const seasonTrophies: string[] = trophies
    .filter((t) => t.season === state.season)
    .map((t) => t.name);

  if (leaguePosition === 1) {
    const leagueTitleName = `Campeão — ${leagueMeta.name}`;
    trophies.push({
      id: `trophy-liga-s${state.season}`,
      name: leagueTitleName,
      season: state.season,
      clubName: currentClub.name,
      competition: 'LIGA',
      decidedInFinal: false,
    });
    seasonTrophies.push(leagueTitleName);
  }

  const avgRating =
    state.seasonMatches > 0
      ? Number((state.seasonRatingSum / state.seasonMatches).toFixed(1))
      : 6.5;

  const record: SeasonRecord = {
    season: state.season,
    age: state.age,
    clubId: currentClub.id,
    clubName: currentClub.name,
    division: currentClub.division,
    matches: state.seasonMatches,
    minutesPlayed: state.seasonMinutesPlayed ?? 0,
    goals: state.seasonGoals,
    assists: state.seasonAssists,
    cleanSheets: state.seasonCleanSheets,
    avgRating,
    leaguePosition: leaguePosition > 0 ? leaguePosition : 1,
    trophiesWon: seasonTrophies,
    attributes: { ...state.stats },
    competitionResults: buildSeasonCompetitionResults(state, leaguePosition, trophies),
  };

  const nextAge = state.age + 1;
  const baseStints = getChronologicalTrajectory(state);
  const stintsWithLeagueTrophy = baseStints.map((stint, idx) => {
    if (idx !== baseStints.length - 1) return { ...stint, isCurrent: false };
    const mergedTrophies = [...stint.trophies];
    for (const tName of seasonTrophies) {
      if (!mergedTrophies.includes(tName)) mergedTrophies.push(tName);
    }
    return {
      ...stint,
      endSeason: Math.max(stint.endSeason, state.season),
      endAge: Math.max(stint.endAge, state.age),
      trophies: mergedTrophies,
      isCurrent: nextAge < 39,
    };
  });

  if (nextAge >= 39) {
    return {
      ...state,
      age: nextAge,
      trophies,
      history: [record, ...state.history],
      clubStints: stintsWithLeagueTrophy,
      retired: true,
      retirementReason:
        'Após uma trajetória memorável nos gramados, você pendura as chuteiras como ídolo absoluto.',
    };
  }

  const { nextStats, summary: evolutionSummary } = applyOffseasonAgeEvolution(
    state,
    avgRating,
    rng
  );

  const wonCopaThisSeason = trophies.some(
    (t) => t.season === state.season && t.competition === 'COPA'
  );
  const nextContinentalCompetitionName = getContinentalCompetitionForPosition(
    currentClub.leagueId,
    currentClub.division,
    leaguePosition,
    wonCopaThisSeason,
  );
  const nextContinental = Boolean(nextContinentalCompetitionName);

  const nextSeason = state.season + 1;
  const worldPlayerDevelopment = simulateWorldPlayerOffseason(
    state.worldPlayerDevelopment ?? {},
    nextSeason
  );
  const worldTransfers = simulateWorldTransferWindow(state.worldTransfers ?? [], nextSeason, rng, worldPlayerDevelopment);
  const { fixtures, standings } = generateSeasonSchedule(
    currentClub.leagueId,
    currentClub.id,
    nextSeason,
    nextContinental,
    rng,
    nextContinentalCompetitionName,
  );

  const nextContractYears = Math.max(0, state.contractYearsLeft - 1);
  const evolvedStateForOffers: CareerState = {
    ...state,
    age: nextAge,
    season: nextSeason,
    round: 1,
    compactManualMatches: 0,
    stats: nextStats,
    contractYearsLeft: nextContractYears,
    worldTransfers: [...(state.worldTransfers ?? []), ...worldTransfers],
    worldPlayerDevelopment,
  };
  // Generate the new-season market after updating the remaining term so a player
  // entering the final contract year can receive a renewal immediately.
  const contractDecisionRequired = nextContractYears === 0;
  const offers = contractDecisionRequired
    ? generateTransferOffers(evolvedStateForOffers, rng, true)
    : generateTransferOffers(evolvedStateForOffers, rng);

  const nextClubStints = stintsWithLeagueTrophy.map((stint, idx) =>
    idx === stintsWithLeagueTrophy.length - 1
      ? {
          ...stint,
          endSeason: Math.max(stint.endSeason, nextSeason),
          endAge: Math.max(stint.endAge, nextAge),
          isCurrent: true,
        }
      : stint
  );

  return {
    ...state,
    age: nextAge,
    season: nextSeason,
    round: 1,
    compactManualMatches: 0,
    stats: nextStats,
    contractYearsLeft: nextContractYears,
    contractDecisionRequired,
    xp: 0,
    energy: 100,
    lastMatchDay: undefined,
    morale: clamp(state.morale + 8, 25, 100),
    teamChemistry: recoverTeamChemistryForNewSeason(state.teamChemistry),
    seasonMatches: 0,
    seasonMinutesPlayed: 0,
    seasonGoals: 0,
    seasonAssists: 0,
    seasonCleanSheets: 0,
    seasonRatingSum: 0,
    seasonAttacking: emptyAttackingMetrics(),
    seasonCreativity: emptyCreativityMetrics(),
    seasonDefending: emptyDefendingMetrics(),
    fixtures,
    standings,
    cupEliminated: false,
    cupStage: 1,
    continentalQualified: nextContinental,
    continentalCompetitionName: nextContinentalCompetitionName,
    continentalEliminated: !nextContinental,
    continentalStage: 1,
    trophies,
    history: [record, ...state.history],
    worldTransfers: [...(state.worldTransfers ?? []), ...worldTransfers],
    worldPlayerDevelopment,
    clubStints: nextClubStints,
    offers,
    lastProgressionNote: evolutionSummary,
    news: [
      ...worldTransfers.map((move, index) => ({
        id: `news-${move.id}`,
        season: nextSeason,
        round: 1,
        ...buildWorldTransferPressCopy(move, index, worldPlayerDevelopment?.[move.playerId]?.age),
        category: 'IMPRENSA' as const,
      })),
      {
        id: `news-newseason-${nextSeason}`,
        season: nextSeason,
        round: 1,
        title: `${nextAge} anos · Temporada ${nextSeason} no ${currentClub.name}`,
        body: `${evolutionSummary} ${
          nextContinental
            ? `Classificado para a ${nextContinentalCompetitionName}!`
            : `Foco total na ${leagueMeta.name} e na ${leagueMeta.cupName}.`
        }`,
        category: (nextContinental ? 'COPA' : 'LIGA') as CareerNews['category'],
      },
      ...state.news,
    ].slice(0, 14),
  };
}

export function acceptTransferOffer(
  state: CareerState,
  offerId: string,
  rng: () => number = cryptoRandom
): CareerState {
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer) return state;
  if ((offer.offerType ?? 'TRANSFER') === 'TRANSFER' && isTransferLockedByRecentMove(state)) {
    return state;
  }
  if (state.contractDecisionRequired && state.offers.length !== 3) return state;

  if (offer.offerType === 'RENEWAL') {
    const currentClub = getClubById(state.clubId);
    return {
      ...state,
      weeklySalary: offer.weeklySalary,
      contractYearsLeft: offer.contractYears,
      contractDecisionRequired: false,
      offers: [],
      lastProgressionNote: `Contrato renovado com o ${currentClub.name} por ${offer.contractYears} temporadas.`,
      news: [
        {
          id: `news-renewal-${state.season}-${state.round}-${currentClub.id}`,
          season: state.season,
          round: state.round,
          title: `Renovação oficial: ${formatPlayerDisplayName(state.playerName)} permanece no ${currentClub.name}`,
          body: `O clube acertou a renovação do ${getPositionLabel(state.position)} por ${offer.contractYears} temporadas. O novo salário semanal é de R$ ${offer.weeklySalary.toLocaleString('pt-BR')}.`,
          category: 'CONTRATO' as const,
        },
        ...state.news,
      ].slice(0, 14),
    };
  }

  const newClub = getClubById(offer.clubId);
  const newLeagueMeta = getLeagueMeta(newClub.leagueId);
  const playerLevel = getPlayerLevel(state.stats, state.position);
  const qualifiedCont = playerLevel >= 76;
  const transferContinentalCompetitionName = qualifiedCont ? newLeagueMeta.continentalName : undefined;

  // If the player already played >= 4 matches in the current season, advance to next age/season at the new club
  if (state.seasonMatches >= 4) {
    const oldClub = getClubById(state.clubId);
    const sorted = sortStandings(state.standings);
    const leaguePosition = sorted.findIndex((r) => r.clubId === state.clubId) + 1;
    const avgRating = Number((state.seasonRatingSum / state.seasonMatches).toFixed(1));
    const { nextStats, summary: evolutionSummary } = applyOffseasonAgeEvolution(
      state,
      avgRating,
      rng
    );
    const nextAge = state.age + 1;
    const nextSeason = state.season + 1;
    const record: SeasonRecord = {
      season: state.season,
      age: state.age,
      clubId: oldClub.id,
      clubName: oldClub.name,
      division: oldClub.division,
      matches: state.seasonMatches,
      minutesPlayed: state.seasonMinutesPlayed ?? 0,
      goals: state.seasonGoals,
      assists: state.seasonAssists,
      cleanSheets: state.seasonCleanSheets,
      avgRating,
      leaguePosition: leaguePosition > 0 ? leaguePosition : 1,
      trophiesWon: state.trophies
        .filter((t) => t.season === state.season)
        .map((t) => t.name),
      attributes: { ...state.stats },
      competitionResults: buildSeasonCompetitionResults(state, leaguePosition),
    };
    const { fixtures, standings } = generateSeasonSchedule(
      newClub.leagueId,
      newClub.id,
      nextSeason,
      qualifiedCont,
      rng,
      transferContinentalCompetitionName,
    );

    const closedStints = getChronologicalTrajectory(state).map((stint) => ({
      ...stint,
      isCurrent: false,
    }));
    const nextClubStints = [
      ...closedStints,
      buildInitialClubStint(newClub, nextSeason, nextAge, `${closedStints.length + 1}`),
    ];

    return {
      ...state,
      age: nextAge,
      season: nextSeason,
      round: 1,
      compactManualMatches: 0,
      clubId: newClub.id,
      stats: nextStats,
      weeklySalary: offer.weeklySalary,
      contractYearsLeft: offer.contractYears,
      contractDecisionRequired: false,
      xp: 0,
      energy: 100,
      lastMatchDay: undefined,
      teamChemistry: resetTeamChemistryForTransfer(state.teamChemistry),
      fanTrust: 58,
      coachTrust: offer.role === 'ESTRELA' ? 82 : 68,
      morale: clamp(state.morale + 10, 0, 100),
        seasonMatches: 0,
        seasonMinutesPlayed: 0,
      seasonGoals: 0,
      seasonAssists: 0,
      seasonCleanSheets: 0,
      seasonRatingSum: 0,
      seasonAttacking: emptyAttackingMetrics(),
      seasonCreativity: emptyCreativityMetrics(),
      seasonDefending: emptyDefendingMetrics(),
      fixtures,
      standings,
      history: [record, ...state.history],
      clubStints: nextClubStints,
      cupEliminated: false,
      cupStage: 1,
      continentalQualified: qualifiedCont,
      continentalCompetitionName: transferContinentalCompetitionName,
      continentalEliminated: !qualifiedCont,
      continentalStage: 1,
      offers: [],
      lastProgressionNote: `${evolutionSummary} Transferência para o ${newClub.name}.`,
      news: [
        {
          id: `news-transfer-${nextSeason}-${newClub.id}`,
          season: nextSeason,
          round: 1,
          title: `Contratação confirmada: ${formatPlayerDisplayName(state.playerName)} chega ao ${newClub.name} aos ${nextAge} anos`,
          body: `${buildPlayerTransferAnnouncement(state.playerName, state.position, oldClub, newClub, newLeagueMeta.name, offer, 'OFFSEASON')} ${evolutionSummary}`,
          category: 'CONTRATO' as const,
        },
        ...state.news,
      ].slice(0, 14),
    };
  }

  // Mid-season window: join from the current round forward (never rewind to round 1)
  const { fixtures: freshFixtures, standings } = generateSeasonSchedule(
    newClub.leagueId,
    newClub.id,
    state.season,
    qualifiedCont,
    rng,
    transferContinentalCompetitionName,
  );
  const adjustedFixtures = freshFixtures.map((f) =>
    f.round < state.round ? { ...f, played: true } : f
  );

  const previousClub = getClubById(state.clubId);
  const closedMidStints = getChronologicalTrajectory(state).map((stint) => ({
    ...stint,
    isCurrent: false,
  }));
  const nextMidClubStints = [
    ...closedMidStints,
    buildInitialClubStint(newClub, state.season, state.age, `mid-${closedMidStints.length + 1}`),
  ];

  return {
    ...state,
    clubId: newClub.id,
    weeklySalary: offer.weeklySalary,
    contractYearsLeft: offer.contractYears,
    contractDecisionRequired: false,
    teamChemistry: resetTeamChemistryForTransfer(state.teamChemistry),
    fanTrust: 58,
    coachTrust: offer.role === 'ESTRELA' ? 82 : 68,
    morale: clamp(state.morale + 10, 0, 100),
    fixtures: adjustedFixtures,
    standings,
    clubStints: nextMidClubStints,
    cupEliminated: false,
    cupStage: 1,
    continentalQualified: qualifiedCont,
    continentalCompetitionName: transferContinentalCompetitionName,
    continentalEliminated: !qualifiedCont,
    continentalStage: 1,
    offers: [],
    news: [
      {
        id: `news-transfer-${state.season}-${newClub.id}`,
        season: state.season,
        round: state.round,
        title: `Contratação confirmada: ${formatPlayerDisplayName(state.playerName)} chega ao ${newClub.name}`,
        body: buildPlayerTransferAnnouncement(state.playerName, state.position, previousClub, newClub, newLeagueMeta.name, offer, 'MIDSEASON'),
        category: 'CONTRATO' as const,
      },
      ...state.news,
    ].slice(0, 14),
  };
}

export function simulateNextFixture(
  state: CareerState,
  rng: () => number = cryptoRandom
): {
  nextState: CareerState;
  match: LiveMatchState | null;
  unlockedTrophy?: Trophy;
  seasonEnded: boolean;
} {
  if (state.contractDecisionRequired) {
    return { nextState: state, match: null, seasonEnded: false };
  }
  const fixture = getNextPlayableFixture(state);
  if (!fixture) {
    return { nextState: state, match: null, seasonEnded: false };
  }
  const session = createMatchSession(state, fixture, rng);
  const finalMatch = simulateRemainderOfMatch(session, state, rng);
  const result = commitMatchResult(state, finalMatch, rng);
  return {
    nextState: result.nextState,
    match: finalMatch,
    unlockedTrophy: result.unlockedTrophy,
    seasonEnded: result.seasonEnded,
  };
}

export function simulateCurrentSeason(
  state: CareerState,
  rng: () => number = cryptoRandom
): {
  nextState: CareerState;
  matchesPlayed: number;
  trophiesWon: Trophy[];
  matchStories: Array<{
    previousCareer: CareerState;
    careerSnapshot: CareerState;
    match: LiveMatchState;
    trophyName?: string;
  }>;
} {
  const startSeason = state.season;
  let current = state;
  let matchesPlayed = 0;
  const trophiesWon: Trophy[] = [];
  const matchStories: Array<{ previousCareer: CareerState; careerSnapshot: CareerState; match: LiveMatchState; trophyName?: string }> = [];
  let guard = 0;

  while (!current.retired && current.season === startSeason && guard < 70) {
    guard += 1;
    const previousCareer = current;
    const res = simulateNextFixture(current, rng);
    if (!res.match) break;
    current = res.nextState;
    matchesPlayed += 1;
    if (res.unlockedTrophy) trophiesWon.push(res.unlockedTrophy);
    matchStories.push({
      previousCareer,
      careerSnapshot: res.nextState,
      match: res.match,
      ...(res.unlockedTrophy ? { trophyName: res.unlockedTrophy.name } : {}),
    });
    if (res.seasonEnded) break;
  }

  return { nextState: current, matchesPlayed, trophiesWon, matchStories };
}

export function refreshTransferMarket(
  state: CareerState,
  rng: () => number = cryptoRandom
): CareerState {
  if (state.contractDecisionRequired) return state;
  const offers = generateTransferOffers(state, rng);
  return { ...state, offers };
}

function formatPlayerDisplayName(name: string): string {
  return name.trim().toLocaleLowerCase('pt-BR').replace(/(^|[\s-])([\p{L}])/gu, (_match, separator: string, letter: string) => `${separator}${letter.toLocaleUpperCase('pt-BR')}`);
}

function buildPlayerTransferAnnouncement(
  playerName: string,
  position: Position,
  oldClub: Club,
  newClub: Club,
  leagueName: string,
  offer: TransferOffer,
  timing: 'MIDSEASON' | 'OFFSEASON'
): string {
  const displayName = formatPlayerDisplayName(playerName);
  const positionLabel = getPositionLabel(position).toLowerCase();
  const roleText = offer.role === 'ESTRELA'
    ? 'assumir um papel de protagonismo'
    : offer.role === 'TITULAR'
      ? 'disputar a temporada com projeção de titularidade'
      : offer.role === 'ROTAÇÃO'
        ? 'ampliar as opções de rotação do elenco'
        : 'buscar espaço gradualmente no elenco';
  const opening = timing === 'OFFSEASON'
    ? `Depois de encerrar sua etapa no ${oldClub.name}, ${displayName} inicia um novo ciclo no ${newClub.name}.`
    : `Com a temporada em andamento, ${displayName} deixa o ${oldClub.name} e passa a defender o ${newClub.name}.`;
  const divisionContext = newClub.prestige > oldClub.prestige + 5
    ? `A mudança leva o ${positionLabel} a um clube de maior prestígio e aumenta a exigência por desempenho.`
    : newClub.prestige < oldClub.prestige - 5
      ? `O novo cenário oferece a oportunidade de assumir mais responsabilidades na disputa da ${leagueName}.`
      : `O próximo desafio será se adaptar ao projeto esportivo do novo clube na ${leagueName}.`;
  return `${opening} O vínculo foi firmado por ${offer.contractYears} temporadas, com a expectativa de ${roleText}. ${divisionContext}`;
}

export function retireCareer(state: CareerState): CareerState {
  return {
    ...state,
    retired: true,
    retirementReason:
      'Você decidiu encerrar a carreira no auge da sua história e entra para o Hall da Fama do clube.',
  };
}

export function saveCareerToStorage(state: CareerState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function migrateCareerState(raw: unknown): CareerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const rawStats = (candidate.stats ?? {}) as Record<string, number>;

  const safeStat = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, 1, 100) : fallback;
  let stats: PlayerStats;
  if (typeof rawStats.shooting === 'number' && typeof rawStats.intensity === 'number') {
    stats = {
      attacking: safeStat(rawStats.shooting, 60),
      creativity: safeStat(rawStats.passing, 60),
      defending: safeStat(rawStats.defending, 55),
      technical: safeStat(rawStats.dribbling, 62),
      tactical: safeStat(rawStats.intensity, 62),
      stamina: safeStat(rawStats.stamina ?? rawStats.resistance, 60),
    };
  } else if (typeof rawStats.attacking === 'number') {
    stats = {
      attacking: safeStat(rawStats.attacking, 60),
      creativity: safeStat(rawStats.creativity, 60),
      defending: safeStat(rawStats.defending, 55),
      technical: safeStat(rawStats.technical, 62),
      tactical: safeStat(rawStats.tactical, 62),
      stamina: safeStat(rawStats.stamina ?? rawStats.resistance ?? rawStats.resistencia ?? rawStats.endurance, 60),
    };
  } else {
    // Older prototype saves used shooting/passing/dribbling/clutch/physical.
    const oldPhysical = safeStat(rawStats.physical, 62);
    stats = {
      attacking: Math.round((safeStat(rawStats.shooting, 60) * 0.7 + safeStat(rawStats.dribbling, 60) * 0.3)),
      creativity: safeStat(rawStats.passing, 60),
      defending: safeStat(rawStats.defending, 55),
      technical: safeStat(rawStats.dribbling, 62),
      tactical: Math.round((safeStat(rawStats.clutch, 62) * 0.6 + oldPhysical * 0.4)),
      stamina: safeStat(rawStats.stamina ?? rawStats.resistance ?? rawStats.resistencia ?? rawStats.endurance ?? rawStats.physical, 60),
    };
  }

  const { overall: _removedLegacyOvr, ...cleanCandidate } = candidate as Record<
    string,
    unknown
  >;

  const rawClubId = typeof cleanCandidate.clubId === 'string' ? cleanCandidate.clubId : 'flamengo';
  const clubExists = CLUBS.some((c) => c.id === rawClubId);
  const resolvedClub = clubExists ? getClubById(rawClubId) : getClubById('flamengo');

  let fixtures = Array.isArray(cleanCandidate.fixtures) ? (cleanCandidate.fixtures as Fixture[]) : [];
  let standings = Array.isArray(cleanCandidate.standings) ? (cleanCandidate.standings as LeagueRow[]) : [];
  const latestPlayedFixture = fixtures
    .filter((fixture) => fixture.played && (fixture.homeClubId === resolvedClub.id || fixture.awayClubId === resolvedClub.id))
    .sort((a, b) => getFixtureCalendarDay(b) - getFixtureCalendarDay(a))[0];
  const migratedLastMatchDay = typeof cleanCandidate.lastMatchDay === 'number' && Number.isFinite(cleanCandidate.lastMatchDay)
    ? Math.max(0, cleanCandidate.lastMatchDay)
    : latestPlayedFixture
      ? getFixtureCalendarDay(latestPlayedFixture)
      : undefined;

  // Saves created before the midweek date fix stored cup dates one full week late.
  // Completed fixtures remain untouched; only upcoming dates are normalized.
  fixtures = normalizeUpcomingFixtureCalendar(fixtures, resolvedClub.id, migratedLastMatchDay);

  if (!clubExists && standings.length > 0) {
    const regenerated = generateSeasonSchedule(
      resolvedClub.leagueId,
      resolvedClub.id,
      typeof cleanCandidate.season === 'number' ? cleanCandidate.season : 1,
      Boolean(cleanCandidate.continentalQualified)
    );
    fixtures = regenerated.fixtures;
    standings = regenerated.standings;
  }

  const rawWorldDevelopment = cleanCandidate.worldPlayerDevelopment && typeof cleanCandidate.worldPlayerDevelopment === 'object'
    ? cleanCandidate.worldPlayerDevelopment as Record<string, unknown>
    : {};
  const worldPlayerDevelopment = Object.fromEntries(Object.entries(rawWorldDevelopment).map(([playerId, rawEntry]) => {
    const entry = rawEntry && typeof rawEntry === 'object' ? { ...(rawEntry as Record<string, unknown>) } : {};
    const playerAttributes = normalizePlayerAttributes(entry.playerAttributes ?? entry.sofascoreAttributes);
    const basePlayerAttributes = normalizePlayerAttributes(entry.basePlayerAttributes ?? entry.sofascoreBaseAttributes);
    const attributesCreatedSeason = entry.attributesCreatedSeason ?? entry.sofascoreFetchedSeason;
    delete entry.sofascoreAttributes;
    delete entry.sofascoreBaseAttributes;
    delete entry.sofascoreFetchedAt;
    delete entry.sofascoreFetchedSeason;
    delete entry.sofascoreProfileUrl;
    delete entry.sofascorePositionAverage;
    return [playerId, {
      ...entry,
      ...(playerAttributes ? { playerAttributes } : {}),
      ...(basePlayerAttributes ? { basePlayerAttributes } : {}),
      ...(typeof attributesCreatedSeason === 'number' ? { attributesCreatedSeason } : {}),
    }];
  })) as CareerState['worldPlayerDevelopment'];

  const worldTransfers = Array.isArray(cleanCandidate.worldTransfers)
    ? (cleanCandidate.worldTransfers as WorldTransferRecord[])
    : [];
  const migratedNews = Array.isArray(cleanCandidate.news)
    ? (cleanCandidate.news as CareerNews[]).map((item, index) => {
        if (item.category === 'CONTRATO' && /contratação oficial/i.test(item.title)) {
          const destination = item.title.match(/é do (.+?)[!]?$/i)?.[1]?.trim();
          return {
            ...item,
            title: destination
              ? `Contratação confirmada: ${formatPlayerDisplayName(String(cleanCandidate.playerName ?? 'Jogador'))} chega ao ${destination}`
              : `Contratação confirmada: ${formatPlayerDisplayName(String(cleanCandidate.playerName ?? 'Jogador'))}`,
          };
        }
        if (item.category !== 'IMPRENSA') return item;
        const move = worldTransfers.find((candidateMove) => item.id === `news-${candidateMove.id}`);
        if (!move) return item;
        const copy = buildWorldTransferPressCopy(move, index, worldPlayerDevelopment?.[move.playerId]?.age);
        return { ...item, ...copy };
      })
    : [];

  const baseMigrated: CareerState = {
    ...(cleanCandidate as unknown as CareerState),
    worldPlayerDevelopment,
    worldTransfers,
    news: migratedNews,
    clubId: resolvedClub.id,
    fixtures,
    standings,
    stats,
    recentRatings: Array.isArray(cleanCandidate.recentRatings)
      ? (cleanCandidate.recentRatings as MatchRatingEntry[])
      : [],
    recentActionKeys: Array.isArray(cleanCandidate.recentActionKeys)
      ? cleanCandidate.recentActionKeys.filter((key): key is string => typeof key === 'string').slice(-18)
      : [],
    recentChoiceActionKeys: Array.isArray(cleanCandidate.recentChoiceActionKeys)
      ? cleanCandidate.recentChoiceActionKeys.filter((key): key is string => typeof key === 'string').slice(-36)
      : [],
    recentChoiceLabels: Array.isArray(cleanCandidate.recentChoiceLabels)
      ? cleanCandidate.recentChoiceLabels.filter((label): label is string => typeof label === 'string').slice(-36)
      : [],
    history: Array.isArray(cleanCandidate.history)
      ? (cleanCandidate.history as SeasonRecord[]).map((record) => ({
          ...record,
          minutesPlayed: typeof record.minutesPlayed === 'number' ? record.minutesPlayed : 0,
          ...(record.attributes ? {
            attributes: {
              attacking: safeStat(record.attributes.attacking, 60),
              creativity: safeStat(record.attributes.creativity, 60),
              defending: safeStat(record.attributes.defending, 55),
              technical: safeStat(record.attributes.technical, 62),
              tactical: safeStat(record.attributes.tactical, 62),
              stamina: safeStat((record.attributes as Partial<PlayerStats>).stamina, 60),
            },
          } : {}),
        }))
      : [],
    trophies: Array.isArray(cleanCandidate.trophies)
      ? (cleanCandidate.trophies as Trophy[])
      : [],
    season: typeof cleanCandidate.season === 'number' ? cleanCandidate.season : 1,
    age: typeof cleanCandidate.age === 'number' ? cleanCandidate.age : 17,
    teamChemistry: typeof cleanCandidate.teamChemistry === 'number'
      ? clamp(cleanCandidate.teamChemistry, 15, 100)
      : 52,
    lastMatchDay: migratedLastMatchDay,
    continentalCompetitionName: typeof cleanCandidate.continentalCompetitionName === 'string'
      ? cleanCandidate.continentalCompetitionName
      : cleanCandidate.continentalQualified ? getLeagueMeta(resolvedClub.leagueId).continentalName : undefined,
    seasonMode: cleanCandidate.seasonMode === 'COMPACT' ? 'COMPACT' : 'TRADITIONAL',
    compactManualMatches: typeof cleanCandidate.compactManualMatches === 'number'
      ? clamp(Math.floor(cleanCandidate.compactManualMatches), 0, 99)
      : 0,
    training: normalizeTrainingState(cleanCandidate.training),
    seasonMatches: typeof cleanCandidate.seasonMatches === 'number' ? cleanCandidate.seasonMatches : 0,
    seasonMinutesPlayed: typeof cleanCandidate.seasonMinutesPlayed === 'number' ? cleanCandidate.seasonMinutesPlayed : 0,
    seasonGoals: typeof cleanCandidate.seasonGoals === 'number' ? cleanCandidate.seasonGoals : 0,
    seasonAssists: typeof cleanCandidate.seasonAssists === 'number' ? cleanCandidate.seasonAssists : 0,
    seasonRatingSum: typeof cleanCandidate.seasonRatingSum === 'number' ? cleanCandidate.seasonRatingSum : 0,
    careerMinutesPlayed:
      typeof cleanCandidate.careerMinutesPlayed === 'number'
        ? cleanCandidate.careerMinutesPlayed
        : Array.isArray(cleanCandidate.history)
          ? (cleanCandidate.history as SeasonRecord[]).reduce(
              (total, record) => total + (typeof record.minutesPlayed === 'number' ? record.minutesPlayed : 0),
              0
            ) + (typeof cleanCandidate.seasonMinutesPlayed === 'number' ? cleanCandidate.seasonMinutesPlayed : 0)
          : 0,
    seasonAttacking: {
      ...emptyAttackingMetrics(),
      ...((candidate.seasonAttacking as Partial<AttackingMetrics>) ?? {}),
    },
    careerAttacking: {
      ...emptyAttackingMetrics(),
      ...((candidate.careerAttacking as Partial<AttackingMetrics>) ?? {}),
    },
    seasonCreativity: {
      ...emptyCreativityMetrics(),
      ...((candidate.seasonCreativity as Partial<CreativityMetrics>) ?? {}),
    },
    careerCreativity: {
      ...emptyCreativityMetrics(),
      ...((candidate.careerCreativity as Partial<CreativityMetrics>) ?? {}),
    },
    seasonDefending: {
      ...emptyDefendingMetrics(),
      ...((candidate.seasonDefending as Partial<DefendingMetrics>) ?? {}),
    },
    careerDefending: {
      ...emptyDefendingMetrics(),
      ...((candidate.careerDefending as Partial<DefendingMetrics>) ?? {}),
    },
  };

  const defaultKitByPos: Record<Position, number> = {
    ATA: 9,
    MEI: 10,
    VOL: 5,
    ZAG: 3,
    GOL: 1,
  };
  const defaultHeightByPos: Record<Position, number> = {
    ATA: 184,
    MEI: 178,
    VOL: 182,
    ZAG: 188,
    GOL: 192,
  };

  const pos = (baseMigrated.position as Position) || 'ATA';
  const normalizedSpecialSkills = normalizeSpecialSkillState(
    cleanCandidate.specialSkills,
    cleanCandidate.specialSkillPoints,
    pos,
    stats,
    typeof cleanCandidate.height === 'number' ? cleanCandidate.height : 180,
    normalizeTrainingState(cleanCandidate.training).completedCycles,
  );

  return {
    ...baseMigrated,
    specialSkills: normalizedSpecialSkills.specialSkills,
    specialSkillPoints: normalizedSpecialSkills.specialSkillPoints,
    kitNumber:
      typeof cleanCandidate.kitNumber === 'number' && cleanCandidate.kitNumber >= 1 && cleanCandidate.kitNumber <= 99
        ? Math.floor(cleanCandidate.kitNumber)
        : (defaultKitByPos[pos] ?? 10),
    preferredFoot: ((cleanCandidate.preferredFoot as PreferredFoot) || 'Destro'),
    naturalidade:
      typeof cleanCandidate.naturalidade === 'string' && cleanCandidate.naturalidade.trim()
        ? cleanCandidate.naturalidade.trim()
        : (typeof cleanCandidate.nationality === 'string' && cleanCandidate.nationality.trim()
            ? cleanCandidate.nationality.trim()
            : 'Brasil'),
    height:
      typeof cleanCandidate.height === 'number' && cleanCandidate.height >= 150 && cleanCandidate.height <= 215
        ? Math.floor(cleanCandidate.height)
        : (defaultHeightByPos[pos] ?? 182),
    birthDate:
      typeof cleanCandidate.birthDate === 'string' && cleanCandidate.birthDate.trim()
        ? cleanCandidate.birthDate.trim()
        : '07 SET 2007',
    agentName:
      typeof cleanCandidate.agentName === 'string' && cleanCandidate.agentName.trim()
        ? cleanCandidate.agentName.trim()
        : 'Desconhecido',
    contractDecisionRequired:
      cleanCandidate.contractDecisionRequired === true ||
      (Number(cleanCandidate.contractYearsLeft) <= 0 && Array.isArray(cleanCandidate.offers) && cleanCandidate.offers.length === 3),
    clubStints:
      Array.isArray(cleanCandidate.clubStints) && cleanCandidate.clubStints.length > 0
        ? (cleanCandidate.clubStints as ClubStint[]).map((stint) => ({
            ...stint,
            minutesPlayed: typeof stint.minutesPlayed === 'number' ? stint.minutesPlayed : 0,
          }))
        : getChronologicalTrajectory(baseMigrated),
  };
}

export function loadCareerFromStorage(): CareerState | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return migrateCareerState(JSON.parse(raw));
    }
    return null;
  } catch {
    return null;
  }
}

export function clearCareerStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}
