import type { Position } from './types';

export interface TacticalPoint {
  x: number;
  y: number;
}

/** The same simplified formations rendered by the live tactical board. */
export const HOME_FORMATION: ReadonlyArray<readonly [number, number]> = [
  [5, 50],
  [19, 19], [19, 39], [19, 61], [19, 81],
  [39, 25], [39, 50], [39, 75],
  [58, 22], [62, 50], [58, 78],
];

export const AWAY_FORMATION: ReadonlyArray<readonly [number, number]> = [
  [95, 50],
  [81, 19], [81, 39], [81, 61], [81, 81],
  [61, 25], [61, 50], [61, 75],
  [42, 22], [38, 50], [42, 78],
];

interface RoleMovementProfile {
  /** Base distance from the player's own goal, in percent of pitch length. */
  baseX: number;
  /** How far the player shifts with the team's ball position. */
  followBall: number;
  /** How strongly the role shifts laterally toward the ball's channel. */
  followBallY: number;
  /** Which existing formation marker is replaced by the controlled player. */
  formationIndex: number;
}

const ROLE_MOVEMENT: Record<Position, RoleMovementProfile> = {
  GOL: { baseX: 5, followBall: 0.08, followBallY: 0.08, formationIndex: 0 },
  ZAG: { baseX: 19, followBall: 0.28, followBallY: 0.3, formationIndex: 2 },
  VOL: { baseX: 39, followBall: 0.42, followBallY: 0.55, formationIndex: 6 },
  MEI: { baseX: 54, followBall: 0.54, followBallY: 0.78, formationIndex: 5 },
  // A striker stays high at midfield but tracks the ball more closely in the
  // attacking third, including when the play moves into a wide channel.
  ATA: { baseX: 62, followBall: 0.65, followBallY: 0.9, formationIndex: 9 },
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * Teams change ends at halftime. Coordinates are always physical pitch
 * coordinates (0 = left touchline, 100 = right touchline), so the attack
 * direction must be derived from both the home/away side and match minute.
 * +1 means attacking right; -1 means attacking left.
 */
export function getTeamAttackingDirection(playerIsHome: boolean, minute = 0): 1 | -1 {
  const homeDirection: 1 | -1 = minute >= 46 ? -1 : 1;
  return playerIsHome ? homeDirection : homeDirection === 1 ? -1 : 1;
}

/** Progress from the team's own goal toward the opponent goal (0..100). */
export function getTeamTerritoryX(ballX: number, playerIsHome: boolean, minute = 0): number {
  const safeBallX = clamp(ballX, 0, 100);
  return getTeamAttackingDirection(playerIsHome, minute) === 1
    ? safeBallX
    : 100 - safeBallX;
}

/** Representative X coordinate for a shot in the attacking penalty area. */
export function getTeamAttackingThirdX(playerIsHome: boolean, minute = 0): number {
  return getTeamAttackingDirection(playerIsHome, minute) === 1 ? 88 : 12;
}

/** Distance from the ball to the opponent goal line on a 105m pitch. */
export function getOpponentGoalDistanceMeters(ballX: number, playerIsHome: boolean, minute = 0): number {
  return ((100 - getTeamTerritoryX(ballX, playerIsHome, minute)) / 100) * 105;
}

/**
 * Estimates the controlled player's tactical location from their career role,
 * team direction and current ball location. The same helper is used by the
 * pitch renderer and the live-decision engine, so both read the same picture.
 * Coordinates are normalized to the full pitch (0..100).
 */
export function getTacticalPlayerPosition(
  position: Position,
  playerIsHome: boolean,
  ballX: number,
  ballY: number,
  minute = 0,
): TacticalPoint {
  const profile = ROLE_MOVEMENT[position];
  const safeBallY = clamp(ballY, 0, 100);
  const teamTerritory = getTeamTerritoryX(ballX, playerIsHome, minute);
  const ownDirectionX = clamp(
    profile.baseX + (teamTerritory - 50) * profile.followBall,
    3,
    97,
  );
  const attackingDirection = getTeamAttackingDirection(playerIsHome, minute);

  return {
    x: attackingDirection === 1 ? ownDirectionX : 100 - ownDirectionX,
    // Players shift toward the ball's lane, but keep their positional role.
    y: clamp(50 + (safeBallY - 50) * profile.followBallY, 5, 95),
  };
}

/** The placeholder in the formation that is replaced by the controlled player. */
export function getTacticalFormationIndex(position: Position): number {
  return ROLE_MOVEMENT[position].formationIndex;
}

/**
 * Approximate player-to-ball distance in metres using a 105m x 68m pitch.
 * This is a tactical estimate, not optical tracking or GPS data.
 */
export function getTacticalDistanceToBallMeters(
  player: TacticalPoint,
  ballX: number,
  ballY: number,
): number {
  const dxMeters = ((player.x - clamp(ballX, 0, 100)) / 100) * 105;
  const dyMeters = ((player.y - clamp(ballY, 0, 100)) / 100) * 68;
  return Math.hypot(dxMeters, dyMeters);
}


/**
 * Returns the rendered formation points after the same ball-following shifts
 * used by PitchCanvas. This keeps spatial checks tied to what the user sees.
 */
export function getTacticalFormationPositions(
  isHome: boolean,
  ballX: number,
  ballY: number,
  minute = 0,
): TacticalPoint[] {
  const safeBallX = clamp(ballX, 0, 100);
  const safeBallY = clamp(ballY, 0, 100);
  const formation = getTeamAttackingDirection(isHome, minute) === 1
    ? HOME_FORMATION
    : AWAY_FORMATION;
  const shiftX = (safeBallX - 50) * 0.18;
  const shiftY = (safeBallY - 50) * 0.11;

  return formation.map((base, index) => {
    const isGoalkeeper = index === 0;
    const lineWeight = index <= 4 ? 0.72 : index <= 7 ? 0.9 : 1.0;
    return {
      x: isGoalkeeper
        ? base[0] + (safeBallX - 50) * 0.025
        : clamp(base[0] + shiftX * lineWeight, 4, 96),
      y: isGoalkeeper
        ? base[1] + (safeBallY - 50) * 0.08
        : clamp(base[1] + shiftY * lineWeight, 5, 95),
    };
  });
}

/**
 * Estimates the closest opponent to the controlled player, excluding the
 * goalkeeper. The estimate uses the same formation positions as the tactical
 * board; it is a tactical model, not player-tracking data.
 */
export function getNearestOpponentDistanceFromPointMeters(
  point: TacticalPoint,
  playerIsHome: boolean,
  ballX: number,
  ballY: number,
  minute = 0,
): number {
  const opponents = getTacticalFormationPositions(!playerIsHome, ballX, ballY, minute).slice(1);
  return opponents.reduce((nearest, opponent) => {
    const distance = getTacticalDistanceToBallMeters(point, opponent.x, opponent.y);
    return Math.min(nearest, distance);
  }, Number.POSITIVE_INFINITY);
}

export function getNearestOpponentDistanceMeters(
  position: Position,
  playerIsHome: boolean,
  ballX: number,
  ballY: number,
  minute = 0,
): number {
  const controlled = getTacticalPlayerPosition(position, playerIsHome, ballX, ballY, minute);
  return getNearestOpponentDistanceFromPointMeters(controlled, playerIsHome, ballX, ballY, minute);
}

export function getControlledPlayerDistanceToBallMeters(
  position: Position,
  playerIsHome: boolean,
  ballX: number,
  ballY: number,
  minute = 0,
): number {
  return getTacticalDistanceToBallMeters(
    getTacticalPlayerPosition(position, playerIsHome, ballX, ballY, minute),
    ballX,
    ballY,
  );
}
