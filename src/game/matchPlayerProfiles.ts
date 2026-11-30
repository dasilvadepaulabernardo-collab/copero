import { getClubById } from './clubs';
import {
  computeMatchRating,
  emptyAttackingMetrics,
  emptyCreativityMetrics,
  emptyDefendingMetrics,
  emptyGoalkeepingMetrics,
  emptyMatchRatingFactors,
} from './engine';
import type { CareerState, LiveMatchState, Position } from './types';
import {
  getCurrentSquadPlayers,
  type WorldPlayer,
} from './worldFootball';

export interface PostMatchPlayerEntry {
  id: string;
  name: string;
  clubId: string;
  position: Position;
  age?: number;
  nationality?: string;
  rating: number;
  minutesPlayed: number | null;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  isCareerPlayer: boolean;
  isGenerated: boolean;
  isStarter: boolean;
  worldPlayer?: WorldPlayer;
}

interface EventContribution {
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  cards: number;
  mentions: number;
  latestMinute: number;
}

const STARTING_SHAPE: Array<{ position: Position; count: number }> = [
  { position: 'GOL', count: 1 },
  { position: 'ZAG', count: 4 },
  { position: 'VOL', count: 2 },
  { position: 'MEI', count: 1 },
  { position: 'ATA', count: 3 },
];

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  state >>>= 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sample an event count from a Poisson process so equal-position players do not
 * receive nearly identical stat lines every match. Rates are per 90 minutes. */
function sampleCount(ratePer90: number, minutes: number, rng: () => number, modifier = 1): number {
  const lambda = Math.max(0, ratePer90 * (minutes / 90) * modifier);
  if (lambda < 0.01) return 0;

  // Knuth's exact Poisson sampler is efficient for low and medium football event rates.
  if (lambda <= 35) {
    const threshold = Math.exp(-lambda);
    let product = 1;
    let count = 0;
    do {
      count += 1;
      product *= Math.max(1e-12, rng());
    } while (product > threshold && count < 200);
    return count - 1;
  }

  // Normal approximation for high-volume actions such as completed passes.
  // The variance remains tied to the expected event count, as in a Poisson process.
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal));
}

function sampleBinomial(trials: number, probability: number, rng: () => number): number {
  const count = Math.max(0, Math.floor(trials));
  const chance = Math.max(0, Math.min(1, probability));
  let successes = 0;
  for (let index = 0; index < count; index += 1) {
    if (rng() < chance) successes += 1;
  }
  return successes;
}

function pickStartingXI(players: WorldPlayer[]): WorldPlayer[] {
  const selected: WorldPlayer[] = [];
  for (const group of STARTING_SHAPE) {
    const candidates = players
      .filter((player) => player.position === group.position)
      .sort((a, b) => b.overall - a.overall || a.name.localeCompare(b.name));
    selected.push(...candidates.slice(0, group.count));
  }
  return selected;
}

function collectContributions(
  playerName: string,
  events: LiveMatchState['events'],
  side: 'HOME' | 'AWAY'
): EventContribution {
  const normalizedPlayer = normalizeName(playerName);
  const contribution: EventContribution = {
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    cards: 0,
    mentions: 0,
    latestMinute: 0,
  };

  for (const event of events) {
    if (event.team !== side) continue;
    const text = normalizeName(event.text);
    if (!text.includes(normalizedPlayer)) continue;
    contribution.mentions += 1;
    contribution.latestMinute = Math.max(contribution.latestMinute, event.minute);
    if (event.type === 'GOAL' && text.includes(`gol de ${normalizedPlayer}`)) {
      contribution.goals += 1;
    }
    if (event.type === 'GOAL' && text.includes(`assistencia de ${normalizedPlayer}`)) {
      contribution.assists += 1;
    }
    if (event.type === 'SAVE' && text.includes(`defesa de ${normalizedPlayer}`)) {
      contribution.saves += 1;
    }
    if (event.type === 'CHANCE') contribution.shots += 1;
    if (event.type === 'CARD') contribution.cards += 1;
  }
  return contribution;
}

function makeNpcPerformance(
  player: WorldPlayer,
  match: LiveMatchState,
  teamGoals: number,
  opponentGoals: number,
  side: 'HOME' | 'AWAY',
  minutesPlayed: number,
  contribution: EventContribution
) {
  const rng = seededRandom(`${match.fixtureId}:${player.id}:match-line-v2`);
  const position = player.position;
  const possession = side === 'HOME'
    ? (match.homePossession ?? 50) / 100
    : 1 - (match.homePossession ?? 50) / 100;
  const possessionFactor = Math.max(0.78, Math.min(1.2, 0.85 + possession * 0.3));
  const exposure = minutesPlayed / 90;
  const performanceVariation = 0.86 + rng() * 0.28;

  const passRates: Record<Position, number> = { ATA: 27, MEI: 43, VOL: 42, ZAG: 48, GOL: 22 };
  const passAccuracy: Record<Position, number> = { ATA: 0.75, MEI: 0.82, VOL: 0.86, ZAG: 0.88, GOL: 0.75 };
  const passesAttempted = sampleCount(passRates[position], minutesPlayed, rng, possessionFactor);
  const accuracy = Math.max(0.58, Math.min(0.97, passAccuracy[position] + (rng() - 0.5) * 0.11));
  const passesCompleted = sampleBinomial(passesAttempted, accuracy, rng);

  const shotRates: Record<Position, number> = { ATA: 2.9, MEI: 1.15, VOL: 0.55, ZAG: 0.38, GOL: 0.01 };
  const shotsTotal = Math.max(
    contribution.goals + contribution.shots,
    sampleCount(shotRates[position], minutesPlayed, rng, 0.85 + possession * 0.3)
  );
  const onTargetRate: Record<Position, number> = { ATA: 0.38, MEI: 0.34, VOL: 0.3, ZAG: 0.28, GOL: 0 };
  const shotsOnTarget = Math.min(
    shotsTotal,
    Math.max(contribution.goals, sampleCount(shotRates[position] * onTargetRate[position], minutesPlayed, rng) + contribution.goals)
  );
  const shotsOffTarget = Math.max(0, shotsTotal - shotsOnTarget);
  const xgPerShot: Record<Position, number> = { ATA: 0.16, MEI: 0.12, VOL: 0.1, ZAG: 0.09, GOL: 0 };
  const expectedGoals = Number(Math.max(
    contribution.goals * 0.68,
    shotsTotal * xgPerShot[position] * (0.78 + rng() * 0.42)
  ).toFixed(2));

  const dribbleRates: Record<Position, number> = { ATA: 2.1, MEI: 1.8, VOL: 0.9, ZAG: 0.35, GOL: 0.01 };
  const dribbleAttempts = sampleCount(dribbleRates[position], minutesPlayed, rng, possessionFactor);
  const dribblesCompleted = sampleBinomial(dribbleAttempts, 0.42 + rng() * 0.22, rng);
  const boxTouchRates: Record<Position, number> = { ATA: 4.4, MEI: 2.6, VOL: 0.85, ZAG: 0.25, GOL: 0.01 };

  const keyPassRates: Record<Position, number> = { ATA: 0.9, MEI: 1.65, VOL: 0.8, ZAG: 0.18, GOL: 0.03 };
  const keyPasses = sampleCount(keyPassRates[position], minutesPlayed, rng, performanceVariation) + contribution.assists;
  const progressiveRates: Record<Position, number> = { ATA: 2.1, MEI: 5.8, VOL: 4.4, ZAG: 3.1, GOL: 0.8 };
  const crossRates: Record<Position, number> = { ATA: 0.65, MEI: 1.0, VOL: 0.55, ZAG: 0.2, GOL: 0.03 };
  const creativity = {
    ...emptyCreativityMetrics(),
    assists: contribution.assists,
    passesAttempted,
    passesCompleted,
    keyPasses,
    expectedAssists: Number((keyPasses * (0.075 + rng() * 0.095) + contribution.assists * 0.26).toFixed(2)),
    progressivePasses: sampleCount(progressiveRates[position], minutesPlayed, rng, performanceVariation),
    crossesAndThroughBalls: sampleCount(crossRates[position], minutesPlayed, rng, performanceVariation),
  };

  const tackleRates: Record<Position, number> = { ATA: 0.8, MEI: 1.5, VOL: 2.4, ZAG: 1.5, GOL: 0.08 };
  const interceptionRates: Record<Position, number> = { ATA: 0.35, MEI: 0.75, VOL: 1.55, ZAG: 1.7, GOL: 0.04 };
  const clearanceRates: Record<Position, number> = { ATA: 0.2, MEI: 0.8, VOL: 1.6, ZAG: 4.0, GOL: 0.25 };
  const aerialRates: Record<Position, number> = { ATA: 0.45, MEI: 0.35, VOL: 0.75, ZAG: 1.9, GOL: 0.12 };
  const blockRates: Record<Position, number> = { ATA: 0.65, MEI: 1.1, VOL: 1.8, ZAG: 2.3, GOL: 0.15 };
  const duelRates: Record<Position, number> = { ATA: 5.5, MEI: 7.5, VOL: 9.0, ZAG: 8.5, GOL: 0.8 };
  const duelsTotal = sampleCount(duelRates[position], minutesPlayed, rng, 0.9 + (1 - possession) * 0.2);
  const duelSuccessRate: Record<Position, number> = { ATA: 0.43, MEI: 0.48, VOL: 0.52, ZAG: 0.55, GOL: 0.5 };
  const duelsWon = sampleBinomial(duelsTotal, duelSuccessRate[position] + (rng() - 0.5) * 0.1, rng);
  const defending = {
    ...emptyDefendingMetrics(),
    tacklesWon: sampleCount(tackleRates[position], minutesPlayed, rng, performanceVariation),
    interceptions: sampleCount(interceptionRates[position], minutesPlayed, rng, performanceVariation),
    clearances: sampleCount(clearanceRates[position], minutesPlayed, rng, 0.82 + (1 - possession) * 0.35),
    aerialDuelsWon: sampleCount(aerialRates[position], minutesPlayed, rng, performanceVariation),
    blocksAndRecoveries: sampleCount(blockRates[position], minutesPlayed, rng, performanceVariation),
    duelsTotal,
    duelsWon: Math.max(0, Math.min(duelsTotal, duelsWon)),
  };

  const attacking = {
    ...emptyAttackingMetrics(),
    goals: contribution.goals,
    shotsTotal,
    shotsOnTarget,
    shotsOffTarget,
    expectedGoals,
    dribbleAttempts,
    dribblesCompleted,
    touchesInBox: sampleCount(boxTouchRates[position], minutesPlayed, rng, possessionFactor),
  };

  const goalkeeping = {
    ...emptyGoalkeepingMetrics(),
  };
  const savesAllowed = position === 'GOL'
    ? Math.max(0, Math.round((side === 'HOME' ? match.awayShots : match.homeShots) * 0.43) - opponentGoals)
    : 0;
  if (position === 'GOL') {
    goalkeeping.saves = Math.max(savesAllowed, contribution.saves);
    goalkeeping.shotsOnTargetFaced = goalkeeping.saves + opponentGoals;
    goalkeeping.goalsConceded = opponentGoals;
    goalkeeping.expectedGoalsOnTarget = Number((goalkeeping.shotsOnTargetFaced * (0.18 + rng() * 0.11)).toFixed(2));
  }

  const foulRates: Record<Position, number> = { ATA: 0.7, MEI: 1.0, VOL: 1.25, ZAG: 0.9, GOL: 0.08 };
  const likelyBigChanceMiss = expectedGoals >= 0.55 && shotsOffTarget > 0 && rng() < 0.28 ? 1 : 0;
  const factors = {
    ...emptyMatchRatingFactors(),
    goals: contribution.goals,
    assists: contribution.assists,
    yellowCards: contribution.cards,
    divingSaves: goalkeeping.saves,
    unsuccessfulDribbles: Math.max(0, dribbleAttempts - dribblesCompleted),
    // Total duels lost are not all failed defensive challenges: some are routine
    // attacking/contested duels. Only a portion is classified as a consequential
    // lost challenge, avoiding a blanket penalty for every unsuccessful duel.
    lostChallenges: Math.round(Math.max(0, duelsTotal - duelsWon) * 0.28),
    foulsCommitted: sampleCount(foulRates[position], minutesPlayed, rng),
    bigChancesMissed: likelyBigChanceMiss,
    errorsLeadingToShot: rng() < 0.025 ? 1 : 0,
  };
  const playerWon = teamGoals > opponentGoals;
  const cleanSheet = opponentGoals === 0;
  const computed = computeMatchRating({
    minute: 90,
    finished: true,
    position,
    playerWon,
    cleanSheet,
    attacking,
    creativity,
    defending,
    factors,
    minutesPlayed,
    goalkeeping,
    goalsConceded: opponentGoals,
  });

  return {
    rating: computed.rating,
    attacking,
    creativity,
    defending,
    goalkeeping,
    contribution,
  };
}

function toNpcEntry(
  player: WorldPlayer,
  isStarter: boolean,
  match: LiveMatchState,
  teamGoals: number,
  opponentGoals: number,
  side: 'HOME' | 'AWAY'
): PostMatchPlayerEntry {
  const contribution = collectContributions(player.name, match.events, side);
  const minutesPlayed = isStarter ? 90 : Math.max(12, Math.min(35, contribution.latestMinute + 4));
  const performance = makeNpcPerformance(
    player,
    match,
    teamGoals,
    opponentGoals,
    side,
    minutesPlayed,
    contribution
  );
  return {
    id: player.id,
    name: player.name,
    clubId: player.clubId,
    position: player.position,
    age: player.age,
    nationality: player.nationality,
    rating: performance.rating,
    minutesPlayed,
    goals: contribution.goals,
    assists: contribution.assists,
    saves: performance.goalkeeping.saves,
    shots: performance.attacking.shotsTotal,
    isCareerPlayer: false,
    isGenerated: player.source === 'generated-reserve',
    isStarter,
    worldPlayer: player,
  };
}

/**
 * Both teams receive a complete simulated match line. The career player's exact
 * recorded line is preserved; other players are assigned deterministic match
 * statistics according to their position, team possession, match result and events.
 */
export function buildPostMatchPlayerRatings(
  match: LiveMatchState,
  career: CareerState
): PostMatchPlayerEntry[] {
  const teams = [
    {
      side: 'HOME' as const,
      clubId: match.homeClubId,
      goals: match.homeGoals,
      opponentGoals: match.awayGoals,
      isCareerTeam: match.playerIsHome,
    },
    {
      side: 'AWAY' as const,
      clubId: match.awayClubId,
      goals: match.awayGoals,
      opponentGoals: match.homeGoals,
      isCareerTeam: !match.playerIsHome,
    },
  ];

  const results: PostMatchPlayerEntry[] = [];
  for (const team of teams) {
    const clubPlayers = getCurrentSquadPlayers(
      team.clubId,
      career.worldTransfers ?? [],
      career.worldPlayerDevelopment ?? {}
    ).filter((player) => !team.isCareerTeam || normalizeName(player.name) !== normalizeName(career.playerName));
    const startingXI = pickStartingXI(clubPlayers);
    const used = new Set(startingXI.map((player) => player.id));

    if (team.isCareerTeam) {
      const careerEntry: PostMatchPlayerEntry = {
        id: `career:${career.id}`,
        name: career.playerName,
        clubId: career.clubId,
        position: career.position,
        age: career.age,
        nationality: career.nationality,
        rating: match.playerRating,
        minutesPlayed: Math.max(0, Math.round(match.minutesPlayed ?? 0)),
        goals: match.playerGoals,
        assists: match.playerAssists,
        saves: match.playerSaves,
        shots: Math.round(match.playerAttacking.shotsTotal ?? match.playerAttacking.shotsOnTarget ?? 0),
        isCareerPlayer: true,
        isGenerated: false,
        isStarter: true,
      };

      const samePosition = startingXI
        .filter((player) => player.position === career.position)
        .sort((a, b) => a.overall - b.overall);
      if (samePosition.length) {
        const replaced = samePosition[0];
        startingXI.splice(startingXI.findIndex((player) => player.id === replaced.id), 1);
        used.delete(replaced.id);
      } else if (startingXI.length >= 11) {
        const replaced = startingXI[startingXI.length - 1];
        startingXI.pop();
        used.delete(replaced.id);
      }
      results.push(careerEntry);
    }

    for (const player of startingXI) {
      results.push(toNpcEntry(player, true, match, team.goals, team.opponentGoals, team.side));
    }

    const eventText = normalizeName(match.events.filter((event) => event.team === team.side).map((event) => event.text).join(' '));
    for (const player of clubPlayers) {
      if (used.has(player.id) || !eventText.includes(normalizeName(player.name))) continue;
      results.push(toNpcEntry(player, false, match, team.goals, team.opponentGoals, team.side));
    }
  }

  return results.sort((a, b) => {
    if (a.clubId !== b.clubId) return a.clubId.localeCompare(b.clubId);
    if (a.rating !== b.rating) return b.rating - a.rating;
    return a.name.localeCompare(b.name);
  });
}

export function getPostMatchTeamNames(match: LiveMatchState): { home: string; away: string } {
  return {
    home: getClubById(match.homeClubId).name,
    away: getClubById(match.awayClubId).name,
  };
}
