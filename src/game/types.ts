export type Position = 'ATA' | 'MEI' | 'VOL' | 'ZAG' | 'GOL';

/** Special abilities adapted to Copero's supported positions. */
export type SpecialSkillId =
  | 'DRIBBLING'
  | 'TACTICAL_DRIBBLING'
  | 'POSITIONING'
  | 'REACTION'
  | 'PLAYMAKING'
  | 'PASSING'
  | 'SCORING'
  | 'ONE_ON_ONE_SCORING'
  | 'POST_PLAYER'
  | 'LINES'
  | 'MIDDLE_SHOOTING'
  | 'PENALTIES'
  | 'ONE_TOUCH_PASS'
  | 'OUTSIDE'
  | 'MARKING'
  | 'SLIDING'
  | 'COVERING'
  | 'D_LINE_CONTROL'
  | 'ONE_ON_ONE_STOPPER';

/** Ball ownership relative to the controlled career player during a live decision. */
export type BallControlState = 'PLAYER' | 'TEAMMATE' | 'OPPONENT' | 'LOOSE';

export type Archetype = 'COPEIRO' | 'ARTILHEIRO' | 'MAESTRO' | 'MURALHA';

export type CompetitionType = 'LIGA' | 'COPA' | 'CONTINENTAL';

export type LeagueId =
  | 'BRASILEIRAO_A'
  | 'PREMIER_LEAGUE'
  | 'SERIE_A'
  | 'LIGUE_1'
  | 'LALIGA'
  | 'BUNDESLIGA';

export interface PlayerStats {
  attacking: number; // 1. Ataque
  creativity: number; // 2. Criatividade
  defending: number; // 3. Defesa
  technical: number; // 4. Técnica
  tactical: number; // 5. Tática
  stamina: number; // 6. Resistência
}

/** Player profile attributes (0-100). Outfield players and goalkeepers use different labels. */
export interface OutfieldPlayerAttributes {
  kind: 'OUTFIELD';
  attacking: number;
  creativity: number;
  defending: number;
  technical: number;
  tactical: number;
  stamina: number;
}

export interface GoalkeeperPlayerAttributes {
  kind: 'GOALKEEPER';
  saves: number;
  anticipation: number;
  ballDistribution: number;
  aerial: number;
  tactical: number;
  stamina: number;
}

export type PlayerAttributeValues = OutfieldPlayerAttributes | GoalkeeperPlayerAttributes;

/** Attribute payload types used by the external SofaScore/profile adapter. */
export type SofaScoreOutfieldAttributes = OutfieldPlayerAttributes;
export type SofaScoreGoalkeeperAttributes = GoalkeeperPlayerAttributes;
export type SofaScoreAttributeValues = SofaScoreOutfieldAttributes | SofaScoreGoalkeeperAttributes;
export interface SofaScoreAttributeSnapshot {
  playerId: string;
  playerName: string;
  profileUrl: string;
  retrievedAt: string;
  attributes: SofaScoreAttributeValues;
  positionAverage?: SofaScoreAttributeValues;
}

export interface AttackingMetrics {
  goals: number;
  shotsTotal: number;
  shotsOnTarget: number;
  shotsOffTarget: number;
  expectedGoals: number;
  dribbleAttempts: number;
  dribblesCompleted: number;
  touchesInBox: number;
}

export interface CreativityMetrics {
  keyPasses: number;
  assists: number;
  expectedAssists: number;
  passesAttempted: number;
  passesCompleted: number;
  progressivePasses: number;
  crossesAndThroughBalls: number;
}

export interface DefendingMetrics {
  tacklesWon: number;
  interceptions: number;
  clearances: number;
  aerialDuelsWon: number;
  blocksAndRecoveries: number;
  duelsWon: number;
  duelsTotal: number;
}

export interface GoalkeepingMetrics {
  saves: number;
  shotsOnTargetFaced: number;
  expectedGoalsOnTarget: number;
  goalsConceded: number;
  highClaims: number;
  punches: number;
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  city: string;
  leagueId: LeagueId;
  country: string;
  primaryColor: string;
  secondaryColor: string;
  division: 1 | 2 | 3;
  prestige: number; // 1 to 100
  attack: number;
  defense: number;
}

export interface Fixture {
  id: string;
  round: number;
  competition: CompetitionType;
  competitionName: string;
  stageLabel: string;
  homeClubId: string;
  awayClubId: string;
  isKnockout: boolean;
  played: boolean;
  /** True only when the user controlled this fixture manually in Compact Season mode. */
  playedByUser?: boolean;
  /** Relative day in the season calendar, used to calculate recovery between fixtures. */
  scheduledDay?: number;
  homeGoals: number;
  awayGoals: number;
  penaltiesWinnerId?: string;
}

export interface LeagueRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export interface Trophy {
  id: string;
  name: string;
  season: number;
  clubName: string;
  competition: CompetitionType;
  decidedInFinal: boolean;
}

export interface SeasonCompetitionResult {
  name: string;
  type: CompetitionType;
  finish: string;
  matches: number;
  goalsFor: number;
  goalsAgainst: number;
  important?: boolean;
}

export interface SeasonRecord {
  season: number;
  age: number;
  clubId: string;
  clubName: string;
  division: 1 | 2 | 3;
  matches: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  avgRating: number;
  leaguePosition: number;
  trophiesWon: string[];
  /** Attribute snapshot captured at the end of this season (optional for older saves). */
  attributes?: PlayerStats;
  /** League, domestic-cup and continental finishes for this season. */
  competitionResults?: SeasonCompetitionResult[];
}

export interface WorldTransferRecord {
  id: string;
  playerId: string;
  playerName: string;
  fromClubId: string;
  toClubId: string;
  season: number;
  weeklySalaryBRL: number;
  reason: string;
}

export interface TransferOffer {
  id: string;
  /** Transfer to another club or a contract extension with the current club. Optional for older saves. */
  offerType?: 'TRANSFER' | 'RENEWAL';
  clubId: string;
  weeklySalary: number;
  contractYears: number;
  role: 'TITULAR' | 'ROTAÇÃO' | 'POUCAS_CHANCES' | 'ESTRELA';
  reason: string;
}

export interface CareerNews {
  id: string;
  season: number;
  round: number;
  title: string;
  body: string;
  category: 'COPA' | 'LIGA' | 'CONTRATO' | 'SELECAO' | 'IMPRENSA';
}

export interface CareerLoreChapter {
  id: string;
  season: number;
  age: number;
  title: string;
  body: string;
  /** Structured editorial sections; older saves keep the original body text. */
  sections?: Array<{ heading: string; body: string }>;
  /** Provenance of this chapter; older saves may omit it. */
  source?: 'AI' | 'TACTICAL' | 'LOCAL';
}

export interface CareerLore {
  origin: string;
  personality: string;
  ambition: string;
  summary: string;
  chapters: CareerLoreChapter[];
  openThreads: string[];
  lastUpdatedMatch: number;
  generatedByAI: boolean;
  /** Version of the deterministic local profile writer used for origin/personality/ambition. */
  localProfileVersion?: number;
}

export interface DecisionOutcome {
  decisionId: string;
  minute: number;
  optionLabel: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILURE';
  headline: string;
  interpretation: string;
  eventText: string;
}

/** Immutable match-level record of each tactical choice, used to build career chapters from actual play. */
export interface TacticalMatchLogEntry {
  id: string;
  minute: number;
  scenarioLabel: string;
  title: string;
  context: string;
  actionLabel: string;
  /** Optional for compatibility with match saves created before procedural choice diversity. */
  actionKey?: string;
  outcomeStatus: DecisionOutcome['status'];
  outcomeHeadline: string;
  outcomeInterpretation: string;
  eventText: string;
  statKey: keyof PlayerStats;
  statValue: number;
  targetValue: number;
  dice: [number, number];
  diceSum: number;
  total: number;
}



/**
 * Net contribution of one performance to the match rating, grouped in the five
 * Sofascore rating categories. Positive values raised the mark, negative values
 * lowered it. Goalkeepers only use `goalkeeping`.
 */
export interface RatingImpactBreakdown {
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  goalkeeping: number;
}

export interface MatchRatingFactors {
  // Key positive factors
  goals: number;
  assists: number;
  bigChancesCreated: number;
  penaltySaves: number;
  clearancesOffLine: number;
  lastManTackles: number;
  penaltiesWon: number;
  divingSaves: number;
  // Additional match context
  yellowCards: number;
  errorsLeadingToShot: number;
  foulsCommitted: number;
  // Key negative factors
  redCards: number;
  ownGoals: number;
  penaltiesConceded: number;
  errorsLeadingToGoal: number;
  bigChancesMissed: number;
  penaltiesMissed: number;
  unsuccessfulDribbles: number;
  lostChallenges: number;
}

export interface RatingContribution {
  key: string;
  label: string;
  count: number;
  impact: number;
  positive: boolean;
}

export interface ClubStint {
  id: string;
  clubId: string;
  clubName: string;
  leagueName: string;
  startSeason: number;
  endSeason: number;
  startAge: number;
  endAge: number;
  matches: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  ratingSum: number;
  trophies: string[];
  isCurrent: boolean;
}

export interface MatchRatingEntry {
  id: string;
  label: string;
  competitionName: string;
  rating: number;
  redCard: boolean;
  goals: number;
  assists: number;
}

export type PreferredFoot = 'Destro' | 'Canhoto' | 'Ambidestro';

/** Persisted player profile baseline and in-career development for NPCs. */
export interface WorldPlayerDevelopment {
  age: number;
  /** Internal squad-strength estimate used as the starting point for the player profile. */
  overall: number;
  /** Current in-world player attributes. */
  playerAttributes?: PlayerAttributeValues;
  /** Initial profile values, retained to track later seasonal development. */
  basePlayerAttributes?: PlayerAttributeValues;
  attributesCreatedSeason?: number;
  lastUpdatedSeason: number;
  /** Legacy EA FC fields from older saves are intentionally ignored. */
  attributes?: Record<string, number>;
  goalkeeping?: Record<string, number>;
}


export type TrainingFocusId =
  // FC-style roles used by the current training centre.
  | 'GOL_GOLEIRO'
  | 'GOL_LIBERO'
  | 'GOL_LINHA'
  | 'ZAG_DEFESA'
  | 'ZAG_MARCADOR'
  | 'ZAG_SAI_JOGANDO'
  | 'ZAG_ABERTO'
  | 'VOL_CONTENCAO'
  | 'VOL_ZAGA'
  | 'VOL_ARMADOR_RECUADO'
  | 'VOL_OPORTUNISTA'
  | 'MEI_ARMADOR'
  | 'MEI_PELAS_PONTAS'
  | 'MEI_ATACANTE_SOMBRA'
  | 'MEI_CAMISA_10'
  | 'ATA_CENTROAVANTE'
  | 'ATA_OPORTUNISTA'
  | 'ATA_FALSO_9'
  | 'ATA_PIVO'
  // Legacy ids remain readable for saves made with the earlier prototype.
  | 'FINISHER'
  | 'PLAYMAKER'
  | 'DRIBBLER'
  | 'BALL_WINNER'
  | 'TACTICIAN'
  | 'SHOT_STOPPER';

export interface TrainingReward {
  attributeKey: keyof PlayerStats;
  amount: number;
}

export interface TrainingCycleResult {
  id: string;
  focusId: TrainingFocusId;
  season: number;
  careerMatch: number;
  averageScore: number;
  grade: 'EXCELLENT' | 'PASSED' | 'REPEAT';
  completed: boolean;
  /** Skill points granted by this approved cycle (one per approved cycle). */
  specialSkillPointsEarned?: number;
  rewards: TrainingReward[];
}

export interface CareerTrainingState {
  activeFocusId: TrainingFocusId | null;
  matchesInCycle: number;
  totalScore: number;
  lastMatchScore: number | null;
  completedCycles: number;
  completionsByFocus: Partial<Record<TrainingFocusId, number>>;
  lastResult: TrainingCycleResult | null;
  history: TrainingCycleResult[];
}

export interface CareerState {
  id: string;
  playerName: string;
  nationality: string;
  naturalidade: string;
  /** Random market-value variation for profiles created in Random mode. */
  marketValueModifier?: number;
  kitNumber: number;
  preferredFoot: PreferredFoot;
  height: number;
  birthDate: string;
  agentName?: string;
  position: Position;
  archetype: Archetype;
  age: number;
  season: number;
  round: number;
  /** Optional season pacing mode. Traditional remains the default for existing saves. */
  seasonMode?: 'TRADITIONAL' | 'COMPACT';
  /** Number of user-played matches in the current compact season (auto-simulated matches do not count). */
  compactManualMatches?: number;
  clubId: string;
  weeklySalary: number;
  contractYearsLeft: number;
  /** True when the previous contract expired and the player must choose one of three offers. */
  contractDecisionRequired?: boolean;
  balance: number;
  energy: number; // 0 - 100
  /** Relative day of the last user-played match; absent in saves created before calendar recovery. */
  lastMatchDay?: number;
  morale: number; // 0 - 100
  /** Club familiarity / collective teamwork. Optional for older saves. */
  teamChemistry?: number;
  fanTrust: number; // 0 - 100
  coachTrust: number; // 0 - 100
  selecaoCaps: number;
  selecaoGoals: number;
  stats: PlayerStats;
  xp: number;
  /** Match-based development program inspired by Player Career training objectives. */
  training?: CareerTrainingState;
  /** Learned special abilities; optional for backward-compatible saves. */
  specialSkills?: SpecialSkillId[];
  /** One point is awarded for every approved three-match training cycle. */
  specialSkillPoints?: number;
  seasonMatches: number;
  seasonMinutesPlayed: number;
  seasonGoals: number;
  seasonAssists: number;
  seasonCleanSheets: number;
  seasonRatingSum: number;
  seasonAttacking: AttackingMetrics;
  seasonCreativity: CreativityMetrics;
  seasonDefending: DefendingMetrics;
  careerMatches: number;
  careerMinutesPlayed: number;
  careerGoals: number;
  careerAssists: number;
  careerCleanSheets: number;
  careerRatingSum: number;
  careerAttacking: AttackingMetrics;
  careerCreativity: CreativityMetrics;
  careerDefending: DefendingMetrics;
  knockoutGoals: number;
  motmCount: number;
  recentForm: Array<'V' | 'E' | 'D'>;
  recentRatings?: MatchRatingEntry[];
  /** Recently displayed action types across matches, used to vary future choice menus. */
  recentActionKeys?: string[];
  recentChoiceActionKeys?: string[];
  recentChoiceLabels?: string[];
  fixtures: Fixture[];
  standings: LeagueRow[];
  cupEliminated: boolean;
  cupStage: number; // 1 = Oitavas, 2 = Quartas, 3 = Semifinal, 4 = Final
  continentalQualified: boolean;
  /** Specific European/South American competition earned for the current season. */
  continentalCompetitionName?: string;
  continentalEliminated: boolean;
  continentalStage: number; // 1 = Quartas, 2 = Semifinal, 3 = Final
  trophies: Trophy[];
  history: SeasonRecord[];
  clubStints?: ClubStint[];
  offers: TransferOffer[];
  /** NPC transfers between seasons; optional for legacy saves. */
  worldTransfers?: WorldTransferRecord[];
  /** Player profile attributes and season-by-season development. */
  worldPlayerDevelopment?: Record<string, WorldPlayerDevelopment>;
  news: CareerNews[];
  lore?: CareerLore;
  lastProgressionNote?: string;
  retired: boolean;
  retirementReason?: string;
}

export type MatchSpatialActionType =
  | 'TOUCH'
  | 'PASS'
  | 'DRIBBLE'
  | 'TACKLE'
  | 'INTERCEPTION'
  | 'CLEARANCE'
  | 'RECOVERY'
  | 'BLOCK'
  | 'AERIAL'
  | 'SHOT';

/** Match-engine generated coordinates on a normalized 0–100 pitch. */
export interface MatchSpatialAction {
  id: string;
  minute: number;
  playerId: string;
  playerName: string;
  team: 'HOME' | 'AWAY';
  type: MatchSpatialActionType;
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  successful?: boolean;
  onTarget?: boolean;
  goal?: boolean;
}

export interface MatchSubstitution {
  id: string;
  minute: number;
  team: 'HOME' | 'AWAY';
  outgoingPlayerId: string;
  outgoingPlayerName: string;
  incomingPlayerId: string;
  incomingPlayerName: string;
  position: Position;
  careerPlayer?: boolean;
}

export interface MatchEvent {
  id: string;
  minute: number;
  type: 'KICKOFF' | 'CHANCE' | 'GOAL' | 'SAVE' | 'CARD' | 'SUBSTITUTION' | 'FULLTIME' | 'PENALTIES';
  team: 'HOME' | 'AWAY' | 'NEUTRAL';
  text: string;
  playerInvolved?: boolean;
  /** Structured scorer identity avoids relying on broadcast-text parsing. */
  scorerId?: string;
  scorerName?: string;
  assisterId?: string;
  assisterName?: string;
  /** Own goals count for the conceding team, not as a goal for an opponent. */
  ownGoal?: boolean;
  ownGoalPlayerId?: string;
  ownGoalPlayerName?: string;
  substitutionId?: string;
}

export interface DecisionOption {
  id: string;
  /** Stable procedural action identity, used to avoid repeating the same approach during a match. */
  actionKey?: string;
  label: string;
  detail: string;
  statKey: keyof PlayerStats;
  statValue: number; // Base attribute (ATT, CRE, DEF, TEC, TAC, STA)
  targetValue: number; // Target threshold to beat (e.g. 80)
  requiredRoll: number; // Minimum 2d6 sum needed (targetValue - statValue)
  successRate: number; // Exact 2d6 probability % (0 - 100)
  /** Execution difficulty derived from the 2D6 success probability; separate from tactical risk. */
  difficultyLabel?: string;
  rewardType: 'GOAL' | 'ASSIST' | 'KEY_PLAY' | 'SAVE_GOAL';
  outcomeTag?: 'GOAL' | 'ASSIST' | 'SAVE_GOAL' | 'PENALTY_WIN' | 'PENALTY_SAVE' | 'HIGH_RISK';
  riskLevel?: 'SEGURA' | 'EQUILIBRADA' | 'OUSADA';
  xpGain: number;
  /** Ability whose modifier actually changed this option's 2D6 target. */
  specialSkillId?: SpecialSkillId;
  specialSkillTargetReduction?: number;
}

export interface DecisionRollOutcome {
  minute: number;
  optionLabel: string;
  statKey: keyof PlayerStats;
  statValue: number;
  dice: [number, number];
  diceSum: number;
  total: number;
  targetValue: number;
  success: boolean;
  /** Ability actually applied to this resolved 2D6 check, if any. */
  specialSkillId?: SpecialSkillId;
  specialSkillTargetReduction?: number;
}

export interface DecisionMoment {
  id: string;
  /** Who controls the ball in the tactical snapshot shown with this decision. */
  ballControlState?: BallControlState;
  minute: number;
  title: string;
  context: string;
  scenarioLabel?: string;
  options: DecisionOption[];
}

export interface LiveMatchState {
  fixtureId: string;
  homeClubId: string;
  awayClubId: string;
  playerIsHome: boolean;
  competition: CompetitionType;
  competitionName: string;
  stageLabel: string;
  isKnockout: boolean;
  minute: number;
  /** PES-inspired matchday arrow, fixed for this fixture. */
  preMatchCondition?: 'VERY_GOOD' | 'GOOD' | 'NORMAL' | 'POOR' | 'VERY_POOR';
  /** Temporary execution adjustment derived from the matchday arrow. */
  conditionRollBonus?: number;
  /** Team familiarity snapshot at kickoff, so it cannot change mid-match. */
  teamChemistryAtKickoff?: number;
  /** Energy after automatic recovery for the scheduled rest period. */
  energyAtKickoff?: number;
  restDaysBeforeMatch?: number;
  scheduledDay?: number;
  playerMinutesTarget: number; // Dynamic match projection based on club strength and player standing
  minutesPlayed: number; // Actual minutes accumulated while the player is on the pitch
  playerSubstituted: boolean;
  homeGoals: number;
  awayGoals: number;
  playerGoals: number;
  playerAssists: number;
  playerSaves: number;
  playerKeyPlays: number;
  playerRating: number;
  playerRatingReady: boolean;
  ratingUpdatesCount: number;
  playerRedCard: boolean;
  ratingFactors: MatchRatingFactors;
  playerAttacking: AttackingMetrics;
  playerCreativity: CreativityMetrics;
  playerDefending: DefendingMetrics;
  playerGoalkeeping: GoalkeepingMetrics;
  homeShots: number;
  awayShots: number;
  homePossession: number;
  ballX: number; // 0..100
  ballY: number; // 0..100
  momentumByMinute: number[]; // One signed pressure value per minute: negative = AWAY, positive = HOME, zero = neutral
  events: MatchEvent[];
  /** Engine-tracked positions of players currently on the pitch (normalized 0–100). */
  playerPositions?: Record<string, { x: number; y: number }>;
  /** Coordinates and substitutions generated by the match simulation (optional for legacy saves). */
  spatialActions?: MatchSpatialAction[];
  substitutionPlan?: MatchSubstitution[];
  substitutions?: MatchSubstitution[];
  /** Tactical decisions resolved during the match; optional for legacy saves. */
  tacticalLog?: TacticalMatchLogEntry[];
  pendingDecision: DecisionMoment | null;
  /** User must choose whether to take a penalty before the shootout is simulated. */
  pendingPenaltyShootout?: boolean;
  lastDecisionRoll?: DecisionRollOutcome | null;
  lastDecisionOutcome?: DecisionOutcome | null;
  decisionMinutesTriggered: number[];
  recentScenarioLabels?: string[];
  /** Action types and exact labels already shown to the player during this match. */
  recentChoiceActionKeys?: string[];
  recentChoiceLabels?: string[];
  finished: boolean;
  penaltiesResult?: {
    homeScore: number;
    awayScore: number;
    winnerId: string;
    playerScoredPenalty?: boolean;
  };
  isMotm: boolean;
  xpEarned: number;
}
