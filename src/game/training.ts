import type {
  CareerState,
  CareerTrainingState,
  LiveMatchState,
  PlayerStats,
  TrainingCycleResult,
  TrainingFocusId,
  TrainingReward,
  Position,
} from './types';

export const TRAINING_MATCHES_PER_CYCLE = 3;

export interface TrainingFocusDefinition {
  id: TrainingFocusId;
  name: string;
  /** Position group shown above the role in the training card. */
  role: string;
  position?: Position;
  description: string;
  matchObjective: string;
  trackedMetrics: string;
  primaryAttribute: keyof PlayerStats;
  secondaryAttribute: keyof PlayerStats;
  primaryLabel: string;
  secondaryLabel: string;
  /** Successful three-match cycles required to reach Role+. */
  rolePlusAt?: number;
  /** Successful three-match cycles required to reach the Role++ cap. */
  rolePlusPlusAt?: number;
}

const A = {
  attacking: 'Shooting',
  creativity: 'Passing',
  defending: 'Defending',
  technical: 'Dribbling',
  tactical: 'Intensity',
  stamina: 'Stamina',
} as const;

function defineRole(
  id: TrainingFocusId,
  name: string,
  position: Position,
  role: string,
  description: string,
  matchObjective: string,
  trackedMetrics: string,
  primaryAttribute: keyof PlayerStats,
  secondaryAttribute: keyof PlayerStats,
  rolePlusPlusAt: number,
): TrainingFocusDefinition {
  return {
    id,
    name,
    position,
    role,
    description,
    matchObjective,
    trackedMetrics,
    primaryAttribute,
    secondaryAttribute,
    primaryLabel: A[primaryAttribute],
    secondaryLabel: A[secondaryAttribute],
    rolePlusAt: rolePlusPlusAt - 2,
    rolePlusPlusAt,
  };
}

/** FC-style tactical roles, limited to the five positions currently supported by Copero. */
export const TRAINING_FOCI: TrainingFocusDefinition[] = [
  // GOALKEEPERS
  defineRole('GOL_GOLEIRO', 'Goleiro', 'GOL', 'GOLEIRO',
    'Priorize a segurança da meta, o posicionamento e a defesa das finalizações.',
    'Defender chutes, controlar a pequena área e reduzir o perigo das chances adversárias.',
    'Defesas · xGOT evitado · bolas aéreas · nota', 'defending', 'tactical', 4),
  defineRole('GOL_LIBERO', 'Goleiro-líbero', 'GOL', 'GOLEIRO',
    'Atue adiantado, leia bolas nas costas da defesa e participe da saída de bola.',
    'Combinar ações defensivas fora da área com uma distribuição segura e progressiva.',
    'Defesas · ações aéreas · passes progressivos · precisão de passe', 'tactical', 'technical', 6),
  defineRole('GOL_LINHA', 'Goleiro-linha', 'GOL', 'GOLEIRO',
    'Participe da construção como opção de passe e ajude a equipe a manter a posse.',
    'Circular a bola com precisão e encontrar passes que avancem a construção.',
    'Passes completos · precisão de passe · passes progressivos · passes decisivos', 'technical', 'creativity', 5),

  // CENTRE-BACKS
  defineRole('ZAG_DEFESA', 'Defesa', 'ZAG', 'ZAGUEIRO',
    'Mantenha a linha defensiva organizada e proteja a zona central da área.',
    'Ganhar ações defensivas, cortar cruzamentos e impedir finalizações perigosas.',
    'Cortes · bloqueios · duelos aéreos · desarmes e interceptações', 'defending', 'stamina', 4),
  defineRole('ZAG_MARCADOR', 'Marcador', 'ZAG', 'ZAGUEIRO',
    'Acompanhe o atacante de perto e seja forte nos duelos individuais.',
    'Vencer disputas, antecipar movimentos e impedir que o adversário gire ou progrida.',
    'Desarmes ganhos · duelos vencidos · interceptações · decisões defensivas', 'defending', 'stamina', 5),
  defineRole('ZAG_SAI_JOGANDO', 'Sai jogando', 'ZAG', 'ZAGUEIRO',
    'Ajude a iniciar as jogadas com passes limpos e condução responsável.',
    'Quebrar a primeira linha de pressão sem perder a posse.',
    'Precisão de passe · passes progressivos · passes completos · passes decisivos', 'technical', 'creativity', 6),
  defineRole('ZAG_ABERTO', 'Zagueiro Aberto', 'ZAG', 'ZAGUEIRO',
    'Defenda os espaços laterais e ofereça apoio quando a equipe construir por fora.',
    'Proteger o corredor, vencer duelos e ajudar a equipe a progredir pelos lados.',
    'Desarmes · interceptações · dribles · passes progressivos · cruzamentos', 'defending', 'stamina', 5),

  // DEFENSIVE MIDFIELDERS
  defineRole('VOL_CONTENCAO', 'Contenção', 'VOL', 'VOLANTE',
    'Proteja a região à frente da defesa e feche as linhas de passe centrais.',
    'Recuperar a bola, bloquear progressões e manter a proteção central.',
    'Desarmes · interceptações · duelos · bloqueios e recuperações', 'defending', 'tactical', 4),
  defineRole('VOL_ZAGA', 'Zaga', 'VOL', 'VOLANTE',
    'Reforce a linha defensiva quando necessário e proteja a área em situações de pressão.',
    'Cobrir os zagueiros, afastar o perigo e vencer disputas próximas à área.',
    'Cortes · duelos aéreos · bloqueios · interceptações · desarmes', 'defending', 'stamina', 5),
  defineRole('VOL_ARMADOR_RECUADO', 'Armador recuado', 'VOL', 'VOLANTE',
    'Organize a saída de trás e dite o ritmo com passes que encontrem os setores avançados.',
    'Distribuir com precisão, superar linhas e criar progressão desde a base da jogada.',
    'Passes progressivos · precisão de passe · passes decisivos · xA', 'creativity', 'tactical', 6),
  defineRole('VOL_OPORTUNISTA', 'Volante Oportunista', 'VOL', 'VOLANTE',
    'Aproveite espaços à frente da área e apareça como elemento surpresa no ataque.',
    'Chegar à zona de finalização e transformar espaços livres em chances de gol.',
    'xG · finalizações no alvo · gols · toques na área', 'attacking', 'tactical', 5),

  // ATTACKING MIDFIELDERS
  defineRole('MEI_ARMADOR', 'Armador', 'MEI', 'MEIA OFENSIVO',
    'Encontre os companheiros entre as linhas e dê ritmo às jogadas ofensivas.',
    'Criar oportunidades com passes decisivos, assistências e bolas que avancem o ataque.',
    'Passes decisivos · xA · assistências · passes progressivos', 'creativity', 'tactical', 6),
  defineRole('MEI_PELAS_PONTAS', 'Meia pelas pontas', 'MEI', 'MEIA OFENSIVO',
    'Explore os espaços laterais para receber, combinar e servir a área.',
    'Progredir pelos lados, superar a marcação e criar perigo com passes e cruzamentos.',
    'Dribles completos · cruzamentos · passes decisivos · progressão', 'technical', 'stamina', 5),
  defineRole('MEI_ATACANTE_SOMBRA', 'Atacante sombra', 'MEI', 'MEIA OFENSIVO',
    'Ataque os espaços próximos ao centroavante e entre na área no momento certo.',
    'Chegar de surpresa à área, finalizar e aproveitar as segundas bolas.',
    'Gols · xG · finalizações no alvo · toques na área', 'attacking', 'technical', 5),
  defineRole('MEI_CAMISA_10', 'Camisa 10 clássico', 'MEI', 'MEIA OFENSIVO',
    'Assuma a criação por dentro, encontre espaços curtos e produza o último passe.',
    'Desbloquear defesas com criatividade, passes decisivos e decisões técnicas bem-sucedidas.',
    'Passes decisivos · xA · passes progressivos · decisões técnicas', 'creativity', 'technical', 6),

  // STRIKERS
  defineRole('ATA_CENTROAVANTE', 'Centroavante', 'ATA', 'ATACANTE',
    'Seja a referência ofensiva, ocupe a área e transforme cruzamentos e passes em finalizações.',
    'Finalizar com frequência, atacar a zona de gol e converter chances.',
    'Gols · xG · finalizações no alvo · toques na área · duelos aéreos', 'attacking', 'technical', 4),
  defineRole('ATA_OPORTUNISTA', 'Oportunista', 'ATA', 'ATACANTE',
    'Leia rebotes e espaços na área para chegar antes da defesa.',
    'Encontrar espaços de finalização e aproveitar chances de curta duração.',
    'Gols · xG · finalizações no alvo · toques na área', 'attacking', 'tactical', 5),
  defineRole('ATA_FALSO_9', 'Falso 9', 'ATA', 'ATACANTE',
    'Saia da última linha para conectar o meio-campo e abrir espaço para as infiltrações.',
    'Participar da construção, criar chances e aproximar os companheiros do gol.',
    'Passes decisivos · xA · assistências · passes progressivos · toques na área', 'creativity', 'tactical', 6),
  defineRole('ATA_PIVO', 'Pivô', 'ATA', 'ATACANTE',
    'Sirva de referência para a equipe, proteja a bola e dê sequência aos ataques.',
    'Segurar a posse sob pressão, vencer disputas e conectar os companheiros no ataque.',
    'Duelos vencidos · duelos aéreos · passes decisivos · assistências', 'technical', 'attacking', 5),
];

/** Keep old focus identifiers readable so existing careers and training history are not lost. */
const LEGACY_TRAINING_FOCI: TrainingFocusDefinition[] = [
  { id: 'FINISHER', name: 'Finalizador', role: 'Ataque', description: 'Foco legado de finalização.', matchObjective: 'Gerar xG, acertar o alvo e transformar chances em gols.', trackedMetrics: 'Gols · xG · finalizações no alvo · toques na área', primaryAttribute: 'attacking', secondaryAttribute: 'technical', primaryLabel: A.attacking, secondaryLabel: A.technical },
  { id: 'PLAYMAKER', name: 'Armador', role: 'Criação', description: 'Foco legado de criação.', matchObjective: 'Criar chances com passes decisivos, progressivos e assistências.', trackedMetrics: 'Assistências · xA · passes decisivos · passes progressivos', primaryAttribute: 'creativity', secondaryAttribute: 'tactical', primaryLabel: A.creativity, secondaryLabel: A.tactical },
  { id: 'DRIBBLER', name: 'Condutor', role: 'Dribbling', description: 'Foco legado de condução.', matchObjective: 'Completar dribles e avançar com a bola sob pressão.', trackedMetrics: 'Dribles completos · tentativas · toques na área · decisões técnicas', primaryAttribute: 'technical', secondaryAttribute: 'creativity', primaryLabel: A.technical, secondaryLabel: A.creativity },
  { id: 'BALL_WINNER', name: 'Recuperador', role: 'Defesa', description: 'Foco legado de recuperação.', matchObjective: 'Somar desarmes, interceptações, duelos e recuperações.', trackedMetrics: 'Desarmes · interceptações · cortes · duelos · bloqueios e recuperações', primaryAttribute: 'defending', secondaryAttribute: 'tactical', primaryLabel: A.defending, secondaryLabel: A.tactical },
  { id: 'TACTICIAN', name: 'Organizador', role: 'Leitura de jogo', description: 'Foco legado de leitura de jogo.', matchObjective: 'Tomar boas decisões e manter a equipe conectada em campo.', trackedMetrics: 'Decisões táticas · precisão de passe · passes progressivos · nota', primaryAttribute: 'tactical', secondaryAttribute: 'creativity', primaryLabel: A.tactical, secondaryLabel: A.creativity },
  { id: 'SHOT_STOPPER', name: 'Guardião', role: 'Goleiro', description: 'Foco legado de defesa de finalizações.', matchObjective: 'Defender finalizações, controlar a área e evitar gols esperados.', trackedMetrics: 'Defesas · xGOT evitado · bolas aéreas · nota', primaryAttribute: 'defending', secondaryAttribute: 'tactical', primaryLabel: A.defending, secondaryLabel: A.tactical },
];

const ALL_TRAINING_FOCI = [...TRAINING_FOCI, ...LEGACY_TRAINING_FOCI];
const validFocusIds = new Set<TrainingFocusId>(ALL_TRAINING_FOCI.map((focus) => focus.id));

export function getTrainingFociForPosition(position: Position): TrainingFocusDefinition[] {
  return TRAINING_FOCI.filter((focus) => focus.position === position);
}

export type TrainingRoleLevel = 'BASE' | 'ROLE_PLUS' | 'ROLE_PLUS_PLUS';

export interface TrainingRoleProgress {
  level: TrainingRoleLevel;
  label: 'Base' | 'Role+' | 'Role++';
  completedCycles: number;
  maxCompletions: number | null;
  nextMilestone: 'Role+' | 'Role++' | null;
  cyclesToNextMilestone: number;
  progressPercent: number;
  isMaxed: boolean;
}

/**
 * Converts approved training cycles into Copero's Role Familiarity progression.
 * EA does not publish numeric Role+/Role++ thresholds; these are Copero balance values.
 */
export function getTrainingRoleProgress(
  focusId: TrainingFocusId,
  completedCycles: number,
): TrainingRoleProgress {
  const focus = ALL_TRAINING_FOCI.find((item) => item.id === focusId);
  const completed = Math.max(0, Math.floor(Number.isFinite(completedCycles) ? completedCycles : 0));
  const rolePlusAt = focus?.rolePlusAt;
  const rolePlusPlusAt = focus?.rolePlusPlusAt;

  // Legacy focuses remain readable for old saves but do not participate in the new mastery cap.
  if (!rolePlusAt || !rolePlusPlusAt) {
    return {
      level: 'BASE', label: 'Base', completedCycles: completed,
      maxCompletions: null, nextMilestone: null, cyclesToNextMilestone: 0,
      progressPercent: 0, isMaxed: false,
    };
  }

  const isMaxed = completed >= rolePlusPlusAt;
  const level: TrainingRoleLevel = isMaxed
    ? 'ROLE_PLUS_PLUS'
    : completed >= rolePlusAt ? 'ROLE_PLUS' : 'BASE';
  const nextMilestone = isMaxed ? null : level === 'BASE' ? 'Role+' : 'Role++';
  const nextThreshold = isMaxed ? rolePlusPlusAt : level === 'BASE' ? rolePlusAt : rolePlusPlusAt;

  return {
    level,
    label: level === 'ROLE_PLUS_PLUS' ? 'Role++' : level === 'ROLE_PLUS' ? 'Role+' : 'Base',
    completedCycles: completed,
    maxCompletions: rolePlusPlusAt,
    nextMilestone,
    cyclesToNextMilestone: isMaxed ? 0 : Math.max(0, nextThreshold - completed),
    progressPercent: Math.min(100, (Math.min(completed, rolePlusPlusAt) / rolePlusPlusAt) * 100),
    isMaxed,
  };
}

export function createInitialTrainingState(): CareerTrainingState {
  return {
    activeFocusId: null,
    matchesInCycle: 0,
    totalScore: 0,
    lastMatchScore: null,
    completedCycles: 0,
    completionsByFocus: {},
    lastResult: null,
    history: [],
  };
}

export function normalizeTrainingState(raw: unknown): CareerTrainingState {
  if (!raw || typeof raw !== 'object') return createInitialTrainingState();
  const value = raw as Partial<CareerTrainingState>;
  const activeFocusId = value.activeFocusId && validFocusIds.has(value.activeFocusId)
    ? value.activeFocusId
    : null;
  const completionsByFocus: CareerTrainingState['completionsByFocus'] = {};
  if (value.completionsByFocus && typeof value.completionsByFocus === 'object') {
    for (const focus of ALL_TRAINING_FOCI) {
      const count = value.completionsByFocus[focus.id];
      if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
        completionsByFocus[focus.id] = Math.floor(count);
      }
    }
  }
  const matchesInCycle = typeof value.matchesInCycle === 'number' && Number.isFinite(value.matchesInCycle)
    ? Math.max(0, Math.min(TRAINING_MATCHES_PER_CYCLE - 1, Math.floor(value.matchesInCycle)))
    : 0;
  const history = Array.isArray(value.history)
    ? value.history.filter((item): item is TrainingCycleResult => Boolean(
        item && typeof item === 'object' && validFocusIds.has((item as TrainingCycleResult).focusId)
      )).slice(-12)
    : [];
  const lastResult = value.lastResult && typeof value.lastResult === 'object'
    && validFocusIds.has(value.lastResult.focusId)
    ? value.lastResult
    : null;

  return {
    activeFocusId,
    matchesInCycle: activeFocusId ? matchesInCycle : 0,
    totalScore: activeFocusId && typeof value.totalScore === 'number' && Number.isFinite(value.totalScore)
      ? Math.max(0, value.totalScore)
      : 0,
    lastMatchScore: typeof value.lastMatchScore === 'number' && Number.isFinite(value.lastMatchScore)
      ? Math.max(0, Math.min(100, value.lastMatchScore))
      : null,
    completedCycles: typeof value.completedCycles === 'number' && Number.isFinite(value.completedCycles)
      ? Math.max(0, Math.floor(value.completedCycles))
      : 0,
    completionsByFocus,
    lastResult,
    history,
  };
}

function cappedProgress(value: number, target: number): number {
  if (target <= 0) return 0;
  return Math.max(0, Math.min(1, value / target));
}

function decisionQuality(match: LiveMatchState, statKey?: keyof PlayerStats): number {
  return (match.tacticalLog ?? [])
    .filter((entry) => !statKey || entry.statKey === statKey)
    .reduce((total, entry) => total + (entry.outcomeStatus === 'SUCCESS' ? 1 : entry.outcomeStatus === 'PARTIAL' ? 0.45 : 0), 0);
}

function scoreParts(parts: Array<[number, number, number]>): number {
  return Math.round(parts.reduce((total, [value, target, weight]) => total + cappedProgress(value, target) * weight, 0) * 100);
}

function getPassAccuracy(match: LiveMatchState): number {
  const creation = match.playerCreativity;
  return creation.passesAttempted > 0 ? creation.passesCompleted / creation.passesAttempted : 0;
}

function getExpectedGoalsPrevented(match: LiveMatchState): number {
  const goalsConceded = match.playerIsHome ? match.awayGoals : match.homeGoals;
  return Math.max(0, match.playerGoalkeeping.expectedGoalsOnTarget - goalsConceded);
}

/** Scores how well one match served the selected tactical role (0–100). */
export function calculateTrainingMatchScore(focusId: TrainingFocusId, match: LiveMatchState): number {
  const attack = match.playerAttacking;
  const creation = match.playerCreativity;
  const defense = match.playerDefending;
  const keeper = match.playerGoalkeeping;
  const passAccuracy = getPassAccuracy(match);
  const technicalDecisions = decisionQuality(match, 'technical');
  const tacticalDecisions = decisionQuality(match, 'tactical');
  const playerRating = Number.isFinite(match.playerRating) ? match.playerRating : 6.5;
  const defensiveActions = defense.tacklesWon + defense.interceptions;
  const aerialAndClearanceActions = defense.clearances + defense.aerialDuelsWon;
  const duelRate = defense.duelsTotal > 0 ? defense.duelsWon / defense.duelsTotal : 0;
  const wideDelivery = creation.crossesAndThroughBalls;

  switch (focusId) {
    // Goalkeeper roles
    case 'GOL_GOLEIRO':
      return scoreParts([
        [keeper.saves, 4, 0.40],
        [getExpectedGoalsPrevented(match), 1, 0.30],
        [keeper.highClaims + keeper.punches, 2, 0.15],
        [playerRating, 7.2, 0.15],
      ]);
    case 'GOL_LIBERO':
      return scoreParts([
        [keeper.saves + keeper.highClaims + keeper.punches, 3, 0.20],
        [passAccuracy, 0.88, 0.25],
        [creation.progressivePasses, 4, 0.25],
        [tacticalDecisions, 2, 0.15],
        [playerRating, 7.0, 0.15],
      ]);
    case 'GOL_LINHA':
      return scoreParts([
        [creation.passesCompleted, 35, 0.25],
        [passAccuracy, 0.90, 0.25],
        [creation.progressivePasses, 4, 0.20],
        [creation.keyPasses, 1, 0.15],
        [technicalDecisions, 2, 0.15],
      ]);

    // Centre-back roles
    case 'ZAG_DEFESA':
      return scoreParts([
        [aerialAndClearanceActions, 6, 0.35],
        [defensiveActions, 3, 0.25],
        [defense.blocksAndRecoveries, 3, 0.20],
        [playerRating, 7.2, 0.20],
      ]);
    case 'ZAG_MARCADOR':
      return scoreParts([
        [defense.tacklesWon, 3, 0.30],
        [defense.duelsWon, 6, 0.30],
        [defense.interceptions, 2, 0.20],
        [technicalDecisions, 2, 0.20],
      ]);
    case 'ZAG_SAI_JOGANDO':
      return scoreParts([
        [passAccuracy, 0.88, 0.25],
        [creation.progressivePasses, 5, 0.30],
        [creation.passesCompleted, 35, 0.20],
        [creation.keyPasses, 1, 0.10],
        [playerRating, 7.1, 0.15],
      ]);
    case 'ZAG_ABERTO':
      return scoreParts([
        [defensiveActions, 3, 0.25],
        [attack.dribblesCompleted, 2, 0.20],
        [creation.progressivePasses, 4, 0.20],
        [wideDelivery, 2, 0.20],
        [passAccuracy, 0.82, 0.15],
      ]);

    // Defensive-midfielder roles
    case 'VOL_CONTENCAO':
      return scoreParts([
        [defensiveActions, 4, 0.35],
        [defense.duelsWon, 6, 0.25],
        [defense.blocksAndRecoveries, 3, 0.20],
        [tacticalDecisions, 2, 0.20],
      ]);
    case 'VOL_ZAGA':
      return scoreParts([
        [aerialAndClearanceActions, 4, 0.30],
        [defensiveActions, 3, 0.30],
        [defense.blocksAndRecoveries, 3, 0.25],
        [duelRate, 0.65, 0.15],
      ]);
    case 'VOL_ARMADOR_RECUADO':
      return scoreParts([
        [creation.progressivePasses, 6, 0.30],
        [passAccuracy, 0.88, 0.25],
        [creation.keyPasses, 2, 0.20],
        [creation.expectedAssists, 0.20, 0.15],
        [wideDelivery, 2, 0.10],
      ]);
    case 'VOL_OPORTUNISTA':
      return scoreParts([
        [attack.expectedGoals, 0.80, 0.30],
        [attack.shotsOnTarget, 2, 0.20],
        [attack.goals, 1, 0.25],
        [attack.touchesInBox, 4, 0.15],
        [creation.progressivePasses, 2, 0.10],
      ]);

    // Attacking-midfielder roles
    case 'MEI_ARMADOR':
      return scoreParts([
        [creation.keyPasses, 3, 0.30],
        [creation.expectedAssists, 0.40, 0.25],
        [creation.assists, 1, 0.15],
        [creation.progressivePasses, 5, 0.20],
        [passAccuracy, 0.85, 0.10],
      ]);
    case 'MEI_PELAS_PONTAS':
      return scoreParts([
        [attack.dribblesCompleted, 3, 0.30],
        [wideDelivery, 3, 0.25],
        [creation.keyPasses, 2, 0.20],
        [creation.progressivePasses, 4, 0.15],
        [attack.touchesInBox, 4, 0.10],
      ]);
    case 'MEI_ATACANTE_SOMBRA':
      return scoreParts([
        [attack.expectedGoals, 0.75, 0.30],
        [attack.shotsOnTarget, 3, 0.20],
        [attack.goals, 1, 0.25],
        [attack.touchesInBox, 5, 0.15],
        [attack.dribblesCompleted, 2, 0.10],
      ]);
    case 'MEI_CAMISA_10':
      return scoreParts([
        [creation.keyPasses, 3, 0.30],
        [creation.expectedAssists, 0.40, 0.25],
        [creation.progressivePasses, 5, 0.20],
        [technicalDecisions, 2, 0.15],
        [passAccuracy, 0.85, 0.10],
      ]);

    // Striker roles
    case 'ATA_CENTROAVANTE':
      return scoreParts([
        [attack.expectedGoals, 0.80, 0.30],
        [attack.shotsOnTarget, 3, 0.20],
        [attack.goals, 1, 0.25],
        [attack.touchesInBox, 5, 0.15],
        [defense.aerialDuelsWon, 2, 0.10],
      ]);
    case 'ATA_OPORTUNISTA':
      return scoreParts([
        [attack.expectedGoals, 0.80, 0.35],
        [attack.shotsOnTarget, 3, 0.25],
        [attack.goals, 1, 0.25],
        [attack.touchesInBox, 5, 0.15],
      ]);
    case 'ATA_FALSO_9':
      return scoreParts([
        [creation.keyPasses, 2, 0.25],
        [creation.expectedAssists, 0.30, 0.20],
        [creation.assists, 1, 0.15],
        [creation.progressivePasses, 4, 0.20],
        [attack.touchesInBox, 4, 0.10],
        [passAccuracy, 0.85, 0.10],
      ]);
    case 'ATA_PIVO':
      return scoreParts([
        [defense.duelsWon, 5, 0.25],
        [defense.aerialDuelsWon, 3, 0.25],
        [creation.keyPasses, 2, 0.20],
        [attack.touchesInBox, 5, 0.15],
        [creation.assists, 1, 0.15],
      ]);

    // Legacy identifiers retained for older saves and the previous training tests.
    case 'FINISHER':
      return scoreParts([
        [attack.shotsOnTarget, 3, 0.25], [attack.goals, 1, 0.25],
        [attack.expectedGoals, 0.75, 0.30], [attack.touchesInBox, 5, 0.20],
      ]);
    case 'PLAYMAKER':
      return scoreParts([
        [creation.keyPasses, 2, 0.30], [creation.progressivePasses, 5, 0.25],
        [creation.expectedAssists, 0.30, 0.20], [creation.assists, 1, 0.25],
      ]);
    case 'DRIBBLER':
      return scoreParts([
        [attack.dribblesCompleted, 3, 0.45], [attack.dribbleAttempts, 4, 0.15],
        [attack.touchesInBox, 4, 0.15], [technicalDecisions, 2, 0.25],
      ]);
    case 'BALL_WINNER':
      return scoreParts([
        [defensiveActions, 4, 0.40], [defense.duelsWon, 5, 0.20],
        [aerialAndClearanceActions, 4, 0.20], [defense.blocksAndRecoveries, 2, 0.20],
      ]);
    case 'TACTICIAN':
      return scoreParts([
        [tacticalDecisions, 2, 0.35], [passAccuracy, 0.85, 0.25],
        [creation.progressivePasses, 4, 0.15], [playerRating, 7.2, 0.25],
      ]);
    case 'SHOT_STOPPER':
      return scoreParts([
        [keeper.saves, 3, 0.35], [keeper.highClaims + keeper.punches, 2, 0.15],
        [getExpectedGoalsPrevented(match), 1, 0.25], [playerRating, 7.2, 0.15],
        [passAccuracy, 0.85, 0.10],
      ]);
    default: {
      const exhaustive: never = focusId;
      return exhaustive;
    }
  }
}

export function startTrainingFocus(career: CareerState, focusId: TrainingFocusId): CareerState {
  const current = normalizeTrainingState(career.training);
  if (current.activeFocusId) return career;
  const selectedFocus = ALL_TRAINING_FOCI.find((focus) => focus.id === focusId);
  if (!selectedFocus || (selectedFocus.position && selectedFocus.position !== career.position)) return career;
  const mastery = getTrainingRoleProgress(focusId, current.completionsByFocus[focusId] ?? 0);
  if (mastery.isMaxed) return career;
  return {
    ...career,
    training: {
      ...current,
      activeFocusId: focusId,
      matchesInCycle: 0,
      totalScore: 0,
      lastMatchScore: null,
    },
  };
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildTrainingRewards(focusId: TrainingFocusId, averageScore: number): TrainingReward[] {
  const focus = ALL_TRAINING_FOCI.find((item) => item.id === focusId)!;
  if (averageScore < 60) return [];
  const primary = averageScore >= 82 ? 1 : 0.6;
  const secondary = averageScore >= 82 ? 0.3 : 0.1;
  return [
    { attributeKey: focus.primaryAttribute, amount: primary },
    { attributeKey: focus.secondaryAttribute, amount: secondary },
  ];
}

/** Applies one finished match to the active three-match training cycle. */
export function applyTrainingMatch(
  career: CareerState,
  match: LiveMatchState
): { training: CareerTrainingState; stats: PlayerStats; result: TrainingCycleResult | null; matchScore: number | null } {
  const current = normalizeTrainingState(career.training);
  if (!current.activeFocusId) {
    return { training: current, stats: career.stats, result: null, matchScore: null };
  }

  const focusId = current.activeFocusId;
  const matchScore = calculateTrainingMatchScore(focusId, match);
  const matchesInCycle = current.matchesInCycle + 1;
  const totalScore = current.totalScore + matchScore;
  if (matchesInCycle < TRAINING_MATCHES_PER_CYCLE) {
    return {
      training: { ...current, matchesInCycle, totalScore, lastMatchScore: matchScore },
      stats: career.stats,
      result: null,
      matchScore,
    };
  }

  const averageScore = Math.round(totalScore / TRAINING_MATCHES_PER_CYCLE);
  const completed = averageScore >= 60;
  const grade: TrainingCycleResult['grade'] = averageScore >= 82
    ? 'EXCELLENT'
    : completed ? 'PASSED' : 'REPEAT';
  const plannedRewards = buildTrainingRewards(focusId, averageScore);
  const nextStats = { ...career.stats };
  const rewards: TrainingReward[] = [];
  for (const reward of plannedRewards) {
    const before = nextStats[reward.attributeKey];
    const after = roundToTenth(Math.min(100, before + reward.amount));
    nextStats[reward.attributeKey] = after;
    const actualGain = roundToTenth(after - before);
    if (actualGain > 0) rewards.push({ ...reward, amount: actualGain });
  }
  const result: TrainingCycleResult = {
    id: `training-${career.id}-${career.season}-${career.careerMatches}-${focusId}`,
    focusId,
    season: career.season,
    careerMatch: career.careerMatches,
    averageScore,
    grade,
    completed,
    specialSkillPointsEarned: completed ? 1 : 0,
    rewards,
  };
  const completionsByFocus = { ...current.completionsByFocus };
  if (completed) completionsByFocus[focusId] = (completionsByFocus[focusId] ?? 0) + 1;
  const training: CareerTrainingState = {
    ...current,
    activeFocusId: null,
    matchesInCycle: 0,
    totalScore: 0,
    lastMatchScore: matchScore,
    completedCycles: current.completedCycles + (completed ? 1 : 0),
    completionsByFocus,
    lastResult: result,
    history: [...current.history, result].slice(-12),
  };

  return { training, stats: nextStats, result, matchScore };
}

export function getTrainingFocus(focusId: TrainingFocusId): TrainingFocusDefinition {
  return ALL_TRAINING_FOCI.find((focus) => focus.id === focusId)!;
}
