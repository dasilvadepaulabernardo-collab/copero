import type { CareerState, PlayerStats, Position, SpecialSkillId } from './types';

export interface SpecialSkillDefinition {
  id: SpecialSkillId;
  name: string;
  pesName: string;
  positions: Position[];
  description: string;
  effect: string;
}

export const SPECIAL_SKILL_CATALOG: SpecialSkillDefinition[] = [
  { id: 'DRIBBLING', name: 'Drible', pesName: 'Dribbling', positions: ['ATA', 'MEI', 'VOL'], description: 'Mais controle ao tentar superar um adversário com a bola.', effect: 'Drible e condução sob pressão' },
  { id: 'TACTICAL_DRIBBLING', name: 'Drible tático', pesName: 'Tactical Dribbling', positions: ['ATA', 'MEI', 'VOL'], description: 'Protege a bola e escolhe melhor o momento de conduzir.', effect: 'Condução e proteção da posse' },
  { id: 'POSITIONING', name: 'Posicionamento', pesName: 'Positioning', positions: ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'], description: 'Encontra espaços úteis para oferecer apoio ou atacar uma zona livre.', effect: 'Movimentação sem bola e posicionamento' },
  { id: 'REACTION', name: 'Reação', pesName: 'Reaction', positions: ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'], description: 'Responde mais rápido a rebotes, bolas divididas e mudanças repentinas.', effect: 'Segunda bola, antecipação e bolas aéreas' },
  { id: 'PLAYMAKING', name: 'Organizador de jogo', pesName: 'Playmaking', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], description: 'Enxerga combinações e linhas de passe para acelerar a jogada.', effect: 'Enfiadas, tabelas e escoradas' },
  { id: 'PASSING', name: 'Passe', pesName: 'Passing', positions: ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'], description: 'Dá mais segurança a passes progressivos, inversões e saídas construídas.', effect: 'Passe, inversão e distribuição' },
  { id: 'SCORING', name: 'Faro de gol', pesName: 'Scoring', positions: ['ATA', 'MEI'], description: 'Aproveita melhor as oportunidades de finalização dentro da zona de ataque.', effect: 'Finalizações' },
  { id: 'ONE_ON_ONE_SCORING', name: 'Finalização 1x1', pesName: '1-1 Scoring', positions: ['ATA', 'MEI'], description: 'Mantém a calma quando recebe em condição de finalizar perto do gol.', effect: 'Finalização em curta distância' },
  { id: 'POST_PLAYER', name: 'Jogador-alvo', pesName: 'Post Player', positions: ['ATA'], description: 'Usa o corpo para segurar a bola e conectar quem chega de frente.', effect: 'Pivô, proteção e disputa aérea ofensiva' },
  { id: 'LINES', name: 'Ruptura nas costas', pesName: 'Lines', positions: ['ATA', 'MEI'], description: 'Ataca o espaço no limite da última linha defensiva.', effect: 'Desmarcação em profundidade' },
  { id: 'MIDDLE_SHOOTING', name: 'Chute de média distância', pesName: 'Middle Shooting', positions: ['ATA', 'MEI', 'VOL'], description: 'Especializa-se em finalizar de fora da área quando existe espaço.', effect: 'Chutes de média distância' },
  { id: 'PENALTIES', name: 'Especialista em pênaltis', pesName: 'Penalties', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], description: 'Demonstra maior precisão e controle nas cobranças decisivas.', effect: 'Cobranças de pênaltis' },
  { id: 'ONE_TOUCH_PASS', name: 'Passe de primeira', pesName: '1-Touch Pass', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], description: 'Executa escoradas e tabelas com menos tempo para a marcação reagir.', effect: 'Escoradas e tabelas de primeira' },
  { id: 'OUTSIDE', name: 'Parte externa do pé', pesName: 'Outside', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], description: 'Usa a parte externa do pé para dar efeito e direção à bola.', effect: 'Cruzamentos e ações técnicas pelos lados' },
  { id: 'MARKING', name: 'Marcação', pesName: 'Marking', positions: ['VOL', 'ZAG'], description: 'Acompanha melhor o adversário e fecha linhas de progressão.', effect: 'Pressão, desarme e interceptação' },
  { id: 'SLIDING', name: 'Carrinho', pesName: 'Sliding', positions: ['VOL', 'ZAG'], description: 'Tem melhor timing para disputar a bola em entradas no chão.', effect: 'Desarmes e bloqueios' },
  { id: 'COVERING', name: 'Cobertura', pesName: 'Covering', positions: ['GOL', 'VOL', 'ZAG'], description: 'Lê o espaço deixado por um companheiro e ajuda a proteger a estrutura.', effect: 'Cobertura, proteção e interceptação' },
  { id: 'D_LINE_CONTROL', name: 'Controle da linha defensiva', pesName: 'D-Line Control', positions: ['VOL', 'ZAG'], description: 'Ajuda a coordenar o avanço e a proteção da última linha.', effect: 'Ajuste de linha e proteção defensiva' },
  { id: 'ONE_ON_ONE_STOPPER', name: 'Goleiro no 1x1', pesName: '1-on-1 Stopper', positions: ['GOL'], description: 'Escolhe melhor o momento de sair e fechar o ângulo do atacante.', effect: 'Saídas e situações de um contra um' },
];

const SKILL_IDS = new Set<SpecialSkillId>(SPECIAL_SKILL_CATALOG.map((skill) => skill.id));
const SKILL_BY_ID = new Map(SPECIAL_SKILL_CATALOG.map((skill) => [skill.id, skill]));

export function getSpecialSkillsForPosition(position: Position): SpecialSkillDefinition[] {
  return SPECIAL_SKILL_CATALOG.filter((skill) => skill.positions.includes(position));
}

export function getSpecialSkillDefinition(id: SpecialSkillId): SpecialSkillDefinition {
  return SKILL_BY_ID.get(id)!;
}

export function isSpecialSkillId(value: unknown): value is SpecialSkillId {
  return typeof value === 'string' && SKILL_IDS.has(value as SpecialSkillId);
}

function affinity(id: SpecialSkillId, stats: PlayerStats, height = 180): number {
  const weighted: Record<SpecialSkillId, number> = {
    DRIBBLING: stats.technical * 0.75 + stats.attacking * 0.25,
    TACTICAL_DRIBBLING: stats.technical * 0.52 + stats.tactical * 0.48,
    POSITIONING: stats.attacking * 0.35 + stats.tactical * 0.65,
    REACTION: stats.defending * 0.4 + stats.tactical * 0.6,
    PLAYMAKING: stats.creativity * 0.7 + stats.tactical * 0.3,
    PASSING: stats.creativity * 0.65 + stats.technical * 0.35,
    SCORING: stats.attacking * 0.8 + stats.tactical * 0.2,
    ONE_ON_ONE_SCORING: stats.attacking * 0.55 + stats.technical * 0.45,
    POST_PLAYER: stats.attacking * 0.4 + stats.technical * 0.3 + stats.defending * 0.3 + Math.max(0, height - 180) * 0.12,
    LINES: stats.attacking * 0.55 + stats.tactical * 0.45,
    MIDDLE_SHOOTING: stats.attacking * 0.55 + stats.technical * 0.45,
    PENALTIES: stats.attacking * 0.42 + stats.technical * 0.58,
    ONE_TOUCH_PASS: stats.creativity * 0.55 + stats.technical * 0.45,
    OUTSIDE: stats.technical * 0.65 + stats.creativity * 0.35,
    MARKING: stats.defending * 0.7 + stats.tactical * 0.3,
    SLIDING: stats.defending * 0.75 + stats.technical * 0.25,
    COVERING: stats.defending * 0.55 + stats.tactical * 0.45,
    D_LINE_CONTROL: stats.tactical * 0.6 + stats.defending * 0.4,
    ONE_ON_ONE_STOPPER: stats.defending * 0.55 + stats.tactical * 0.45,
  };
  return weighted[id];
}

/** Two signature abilities are assigned from the player's positional strengths. */
export function getInitialSpecialSkills(position: Position, stats: PlayerStats, height = 180): SpecialSkillId[] {
  return getSpecialSkillsForPosition(position)
    // Penalty taking is a specialist trait, not something inferred from the five core attributes.
    .filter((skill) => skill.id !== 'PENALTIES')
    .map((skill) => ({ id: skill.id, score: affinity(skill.id, stats, height) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 2)
    .map((item) => item.id);
}

export interface NormalizedSpecialSkillState {
  specialSkills: SpecialSkillId[];
  specialSkillPoints: number;
}

export function normalizeSpecialSkillState(
  rawSkills: unknown,
  rawPoints: unknown,
  position: Position,
  stats: PlayerStats,
  height: number,
  completedTrainingCycles: number,
): NormalizedSpecialSkillState {
  const initialSkills = getInitialSpecialSkills(position, stats, height);
  const savedSkills = Array.isArray(rawSkills)
    ? [...new Set(rawSkills.filter(isSpecialSkillId).filter((id) => getSpecialSkillDefinition(id).positions.includes(position)))]
    : [];
  // Older saves may explicitly contain an empty specialSkills array. Treat it
  // like a pre-feature save, restore the two signature abilities, and preserve
  // any already learned abilities instead of leaving the player with none.
  const specialSkills = savedSkills.length > 0 ? savedSkills : initialSkills;
  // One approved three-match cycle grants one point. For existing saves, infer
  // unspent points from approved cycles minus skills learned beyond the two
  // signature abilities. This safely upgrades the former two-cycles-per-point rule.
  const learnedBeyondSignature = Math.max(0, specialSkills.length - 2);
  const pointsFromHistory = Math.max(0, Math.floor(Math.max(0, completedTrainingCycles)) - learnedBeyondSignature);
  const storedPoints = typeof rawPoints === 'number' && Number.isFinite(rawPoints)
    ? Math.max(0, Math.min(999, Math.floor(rawPoints)))
    : 0;
  const specialSkillPoints = Math.max(storedPoints, Math.min(999, pointsFromHistory));
  return { specialSkills, specialSkillPoints };
}

/** Each newly approved three-match training cycle grants one point. */
export function calculateSpecialSkillPointsEarned(previousApprovedCycles: number, nextApprovedCycles: number): number {
  return Math.max(0,
    Math.floor(Math.max(0, nextApprovedCycles)) - Math.floor(Math.max(0, previousApprovedCycles))
  );
}

/** Plain-language examples shown in the skill catalogue and match UI. */
export function getSpecialSkillTriggerDescription(id: SpecialSkillId): string {
  const triggers: Record<SpecialSkillId, string> = {
    DRIBBLING: 'dribles, conduções e arrancadas com a bola',
    TACTICAL_DRIBBLING: 'proteção da posse e ações de pivô',
    POSITIONING: 'corridas sem bola, apoio e ocupação de espaço',
    REACTION: 'rebotes, bolas aéreas e antecipações',
    PLAYMAKING: 'enfiadas, tabelas, escoradas e passes para assistência',
    PASSING: 'passes progressivos, cruzamentos, inversões e distribuição',
    SCORING: 'finalizações, chutes colocados e cavadinhas',
    ONE_ON_ONE_SCORING: 'finalizações próximas ao gol em situação de 1 contra 1',
    POST_PLAYER: 'proteção da bola, pivô, escoradas e disputas aéreas ofensivas',
    LINES: 'infiltrações e corridas nas costas da defesa',
    MIDDLE_SHOOTING: 'chutes de média distância e faltas de longa distância',
    PENALTIES: 'cobranças de pênalti',
    ONE_TOUCH_PASS: 'tabelas, escoradas e passes de primeira',
    OUTSIDE: 'cruzamentos, inversões e finalizações pelos corredores',
    MARKING: 'pressão, perseguição e interceptação',
    SLIDING: 'carrinhos, bloqueios e cortes de emergência',
    COVERING: 'cobertura, proteção da área e interceptações',
    D_LINE_CONTROL: 'ajuste da linha, proteção de espaço e bloqueios',
    ONE_ON_ONE_STOPPER: 'saídas do goleiro e defesas em situação de 1 contra 1',
  };
  return triggers[id];
}

export function learnCareerSpecialSkill(career: CareerState, skillId: SpecialSkillId): CareerState {
  const knownSkills = career.specialSkills ?? [];
  const definition = SKILL_BY_ID.get(skillId);
  if (!definition || !definition.positions.includes(career.position)) return career;
  if (knownSkills.includes(skillId) || (career.specialSkillPoints ?? 0) < 1) return career;
  return {
    ...career,
    specialSkills: [...knownSkills, skillId],
    specialSkillPoints: Math.max(0, (career.specialSkillPoints ?? 0) - 1),
  };
}

export function hasSpecialSkill(skills: SpecialSkillId[] | undefined, skillId: SpecialSkillId): boolean {
  return Boolean(skills?.includes(skillId));
}

interface SpecialSkillActionContext {
  opponentGoalDistanceMeters: number;
  lane: 'LEFT' | 'CENTRE' | 'RIGHT';
}

/** Returns the first learned ability that matches this action. Abilities never stack. */
export function getMatchingSpecialSkillId(
  skills: SpecialSkillId[] | undefined,
  actionKey: string,
  context: SpecialSkillActionContext,
): SpecialSkillId | null {
  if (!skills?.length) return null;
  const matches = (id: SpecialSkillId): boolean => {
    switch (id) {
      case 'DRIBBLING': return ['dribble', 'carry', 'solo-sprint', 'dribble-keeper'].includes(actionKey);
      case 'TACTICAL_DRIBBLING': return ['carry', 'hold-up', 'jockey-contain'].includes(actionKey);
      case 'POSITIONING': return ['attack-space', 'offer-support', 'create-lane', 'second-ball', 'setpiece-flick'].includes(actionKey);
      case 'REACTION': return ['second-ball', 'aerial', 'aerial-attack', 'intercept', 'keeper-claim', 'intercept-counter', 'gk-diving-save', 'gk-penalty-read', 'goal-line-clearance'].includes(actionKey);
      case 'PLAYMAKING': return ['through-pass', 'through-ball', 'wall-pass', 'lay-off', 'cutback-assist', 'create-lane'].includes(actionKey);
      case 'PASSING': return ['through-pass', 'through-ball', 'cross', 'cutback-assist', 'switch-play', 'build-from-back', 'keeper-distribution', 'keeper-quick-launch', 'lay-off', 'wall-pass'].includes(actionKey);
      case 'SCORING': return ['finish', 'placed-shot', 'chip-shot', 'free-kick-curler', 'long-shot', 'setpiece-flick'].includes(actionKey);
      case 'ONE_ON_ONE_SCORING': return ['finish', 'placed-shot', 'chip-shot', 'dribble-keeper'].includes(actionKey) && context.opponentGoalDistanceMeters <= 18;
      case 'POST_PLAYER': return ['hold-up', 'lay-off', 'aerial-attack', 'aerial', 'second-ball'].includes(actionKey);
      case 'LINES': return ['attack-space', 'solo-sprint'].includes(actionKey);
      case 'MIDDLE_SHOOTING': return ['long-shot', 'free-kick-curler'].includes(actionKey) && context.opponentGoalDistanceMeters > 18;
      case 'PENALTIES': return actionKey === 'penalty-kick';
      case 'ONE_TOUCH_PASS': return ['lay-off', 'wall-pass', 'through-pass', 'through-ball', 'cutback-assist'].includes(actionKey);
      case 'OUTSIDE': return ['cross', 'long-shot', 'switch-play', 'free-kick-curler'].includes(actionKey) && context.lane !== 'CENTRE';
      case 'MARKING': return ['press', 'intercept', 'tackle', 'jockey-contain', 'intercept-counter'].includes(actionKey);
      case 'SLIDING': return ['tackle', 'last-man-tackle', 'block', 'goal-line-clearance'].includes(actionKey);
      case 'COVERING': return ['protect-shape', 'intercept', 'block', 'clearance', 'block-screen', 'goal-line-clearance'].includes(actionKey);
      case 'D_LINE_CONTROL': return ['step-forward', 'protect-shape', 'block-screen', 'clearance'].includes(actionKey);
      case 'ONE_ON_ONE_STOPPER': return ['keeper-rush', 'keeper-set', 'gk-rush-box', 'gk-diving-save'].includes(actionKey);
      default: return false;
    }
  };
  return skills.find(matches) ?? null;
}

/** One special ability can lower a matching 2D6 target by one; abilities never stack. */
export function getSpecialSkillRollAdjustment(
  skills: SpecialSkillId[] | undefined,
  actionKey: string,
  context: SpecialSkillActionContext,
): number {
  return getMatchingSpecialSkillId(skills, actionKey, context) ? -1 : 0;
}
