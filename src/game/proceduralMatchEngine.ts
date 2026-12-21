import { getClubById, getDivisionName } from './clubs';
import { getCurrentSquadPlayers } from './worldFootball';
import { calculate2d6SuccessRate } from './matchMechanics';
import { cryptoRandom, pickRandom, randInt, shuffleWithRng } from './rng';
import { getMatchingSpecialSkillId } from './specialSkills';
import { getLateMatchStaminaModifier } from './classicFootball';
import { getControlledPlayerDistanceToBallMeters, getNearestOpponentDistanceFromPointMeters, getNearestOpponentDistanceMeters, getOpponentGoalDistanceMeters, getTeamTerritoryX } from './tacticalPositioning';
import type {
  CareerLore,
  CareerLoreChapter,
  BallControlState,
  CareerState,
  DecisionMoment,
  DecisionOption,
  LiveMatchState,
  PlayerStats,
  Position,
} from './types';

type FieldZone = 'DEFENSIVE' | 'MIDDLE' | 'ATTACKING';
type SituationKey =
  | 'FINAL_THIRD'
  | 'WIDE_ATTACK'
  | 'TRANSITION'
  | 'MIDFIELD_CONTROL'
  | 'PRESS_RESISTANCE'
  | 'DEFENSIVE_COVER'
  | 'AERIAL_CONTEST'
  | 'GOALKEEPER_DANGER'
  | 'GOALKEEPER_CONTROL';

type ScoreState = 'TRAILING' | 'TIED' | 'LEADING';
type FieldLane = 'LEFT' | 'CENTRE' | 'RIGHT';

interface MatchSignals {
  minute: number;
  ownGoals: number;
  opponentGoals: number;
  scoreState: ScoreState;
  scoreDifference: number;
  ownPossession: number;
  ownTerritory: number;
  ownMomentum: number;
  ownStrength: number;
  opponentStrength: number;
  strengthDifference: number;
  zone: FieldZone;
  lane: FieldLane;
  energy: number;
  conditionRollBonus: number;
  teamChemistry: number;
  recentEventType?: LiveMatchState['events'][number]['type'];
  recentEventTeam?: LiveMatchState['events'][number]['team'];
  recentEventAge?: number;
  recentSaveForOwnTeam: boolean;
  isClutch: boolean;
  isLate: boolean;
  isKnockout: boolean;
  recentGoalFor: boolean;
  recentGoalAgainst: boolean;
  recentSave: boolean;
  recentCard: boolean;
  ownClubName: string;
  opponentName: string;
  opponentPlayerName?: string;
  teammateName?: string;
  playerName: string;
  position: Position;
  scoreText: string;
  playerDistanceToBallMeters: number;
  nearestOpponentDistanceMeters: number;
  /** Distance from the ball to the opponent goal line, estimated on a 105m pitch. */
  opponentGoalDistanceMeters: number;
  /** Explicit actor controlling the ball, relative to the career player. */
  ballControlState: BallControlState;
}

interface ProceduralAction {
  key: string;
  positions: Position[];
  situations: SituationKey[];
  statKey: keyof PlayerStats;
  rewardType: DecisionOption['rewardType'];
  outcomeTag?: DecisionOption['outcomeTag'];
  riskLevel: NonNullable<DecisionOption['riskLevel']>;
  xp: number;
  difficultyShift: number;
  labels: string[];
  details: string[];
}

interface SituationBlueprint {
  key: SituationKey;
  positions: Position[];
  preferredZones: FieldZone[];
  baseWeight: number;
  labels: string[];
  headlines: string[];
  openings: string[];
  actionKeys: string[];
}

/**
 * These are action building blocks, not complete pre-written match events.
 * The procedural engine selects and contextualizes them from the live state.
 */
const ACTIONS: ProceduralAction[] = [
  {
    key: 'finish', positions: ['ATA', 'MEI', 'VOL'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION'],
    statKey: 'attacking', rewardType: 'GOAL', outcomeTag: 'GOAL', riskLevel: 'OUSADA', xp: 38, difficultyShift: 4,
    labels: ['Finalizar antes da cobertura', 'Bater colocado', 'Atacar a bola de primeira', 'Buscar o canto oposto'],
    details: ['Aproveite a pequena janela antes que o zagueiro bloqueie o chute.', 'Escolha o canto e finalize sem dar tempo para o goleiro ajustar a base.', 'Use seu posicionamento para chegar à bola antes da marcação.'],
  },
  {
    key: 'dribble', positions: ['ATA', 'MEI'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION'],
    statKey: 'technical', rewardType: 'GOAL', outcomeTag: 'GOAL', riskLevel: 'OUSADA', xp: 36, difficultyShift: 3,
    labels: ['Partir para o drible', 'Cortar para dentro', 'Atacar o espaço entre os defensores', 'Ganhar no um contra um'],
    details: ['Mude o ritmo no momento do bote e tente sair de frente para o gol.', 'Use o primeiro toque para tirar o marcador da linha da jogada.', 'O corredor está aberto, mas o defensor ainda pode fechar seu caminho.'],
  },
  {
    key: 'through-pass', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION', 'MIDFIELD_CONTROL'],
    statKey: 'creativity', rewardType: 'ASSIST', outcomeTag: 'ASSIST', riskLevel: 'EQUILIBRADA', xp: 34, difficultyShift: 0,
    labels: ['Enfiar um passe entre linhas', 'Acionar a ultrapassagem', 'Deixar o companheiro na cara do gol', 'Soltar no tempo certo'],
    details: ['Leia o movimento do companheiro e coloque a bola no espaço, não nos pés.', 'O passe precisa vencer a última linha sem entregar a jogada ao goleiro.', 'Uma assistência pode ser mais valiosa do que forçar a finalização.'],
  },
  {
    key: 'cross', positions: ['ATA', 'MEI', 'VOL'], situations: ['WIDE_ATTACK', 'FINAL_THIRD', 'TRANSITION'],
    statKey: 'creativity', rewardType: 'ASSIST', outcomeTag: 'ASSIST', riskLevel: 'EQUILIBRADA', xp: 31, difficultyShift: 0,
    labels: ['Cruzar na zona do pênalti', 'Pôr a bola no segundo pau', 'Tocar para trás na entrada da área'],
    details: ['Procure a região em que seus companheiros estão atacando o espaço.', 'Evite cruzar no primeiro defensor: espere a movimentação abrir a linha.', 'O passe para trás pode encontrar alguém chegando de frente.'],
  },
  {
    key: 'hold-up', positions: ['ATA', 'MEI', 'VOL'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 25, difficultyShift: -3,
    labels: ['Proteger a posse', 'Atrair a marcação e esperar apoio', 'Girar para manter a jogada viva'],
    details: ['Use o corpo para segurar o marcador até aparecer uma linha de passe.', 'Não force a jogada: a equipe está chegando para oferecer apoio.', 'Uma decisão simples pode manter o ataque em andamento.'],
  },
  {
    key: 'lay-off', positions: ['ATA', 'MEI', 'VOL'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION'],
    statKey: 'technical', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 26, difficultyShift: -2,
    labels: ['Escorar de primeira para quem chega de frente', 'Soltar a bola para o companheiro que vem de trás', 'Fazer o passe de apoio e girar para receber'],
    details: ['Use o primeiro toque para encontrar o jogador que chega de frente e manter a jogada rápida.', 'A escorada tira a bola da pressão e prepara a próxima ação do ataque.', 'Não tente resolver sozinho: conecte o apoio e se movimente para receber a devolução.'],
  },
  {
    key: 'wall-pass', positions: ['ATA', 'MEI'], situations: ['FINAL_THIRD', 'WIDE_ATTACK', 'TRANSITION'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 30, difficultyShift: 0,
    labels: ['Fazer a tabela curta para superar a linha', 'Tocar e atacar a devolução', 'Acionar o um-dois com o companheiro'],
    details: ['Solte a bola no tempo certo e ataque o espaço para receber a devolução.', 'A tabela curta pode tirar o zagueiro da jogada sem exigir um drible longo.', 'A velocidade da movimentação precisa acompanhar a precisão do passe de retorno.'],
  },
  {
    key: 'press', positions: ['ATA', 'MEI', 'VOL'], situations: ['TRANSITION', 'PRESS_RESISTANCE', 'MIDFIELD_CONTROL'],
    statKey: 'defending', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 27, difficultyShift: 0,
    labels: ['Fechar a linha de passe', 'Pressionar o primeiro toque', 'Forçar o adversário para a lateral'],
    details: ['Chegue com controle para impedir que o rival progrida por dentro.', 'O primeiro toque do adversário pode denunciar para onde ele pretende jogar.', 'Coordene a pressão com os companheiros em vez de correr sem cobertura.'],
  },
  {
    key: 'carry', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['MIDFIELD_CONTROL', 'TRANSITION', 'PRESS_RESISTANCE'],
    statKey: 'technical', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 29, difficultyShift: 0,
    labels: ['Conduzir para romper a primeira linha', 'Girar sobre a pressão', 'Carregar a bola até o espaço livre'],
    details: ['Avance até atrair a pressão e solte a bola antes que a cobertura feche o caminho.', 'Mantenha a posse em movimento para aproximar os apoios e oferecer uma linha de passe.', 'A condução serve para ganhar território e reorganizar a equipe, não para insistir no um contra um.'],
  },
  {
    key: 'switch-play', positions: ['MEI', 'VOL', 'ZAG', 'GOL'], situations: ['MIDFIELD_CONTROL', 'PRESS_RESISTANCE', 'DEFENSIVE_COVER', 'GOALKEEPER_CONTROL', 'TRANSITION'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 26, difficultyShift: -3,
    labels: ['Inverter o corredor', 'Encontrar o lado oposto', 'Mudar o ritmo da construção'],
    details: ['O adversário concentrou jogadores perto da bola; o lado oposto pode estar livre.', 'A inversão precisa chegar antes que o bloco rival deslize para a outra faixa.', 'Priorize a circulação e evite devolver a posse sob pressão.'],
  },
  {
    key: 'intercept', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['MIDFIELD_CONTROL', 'PRESS_RESISTANCE', 'DEFENSIVE_COVER', 'TRANSITION', 'AERIAL_CONTEST'],
    statKey: 'defending', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 30, difficultyShift: 0,
    labels: ['Antecipar a linha de passe', 'Atacar a trajetória da bola', 'Fechar o corredor central'],
    details: ['Leia o corpo do passador e chegue à linha antes que a bola atravesse.', 'Não abandone o setor: a interceptação só vale a pena se houver cobertura.', 'Uma antecipação limpa pode iniciar um contra-ataque.'],
  },
  {
    key: 'tackle', positions: ['VOL', 'ZAG'], situations: ['DEFENSIVE_COVER', 'AERIAL_CONTEST', 'MIDFIELD_CONTROL'],
    statKey: 'defending', rewardType: 'KEY_PLAY', outcomeTag: 'HIGH_RISK', riskLevel: 'OUSADA', xp: 32, difficultyShift: 3,
    labels: ['Dar o bote no momento certo', 'Desarmar por baixo', 'Atacar o domínio do adversário'],
    details: ['O tempo do bote é decisivo: chegue na bola sem abrir espaço nas costas.', 'Evite o contato por trás e tente direcionar o rival para uma zona menos perigosa.', 'Se errar o tempo, o adversário pode escapar da sua marcação.'],
  },
  {
    key: 'block', positions: ['VOL', 'ZAG'], situations: ['DEFENSIVE_COVER', 'AERIAL_CONTEST'],
    statKey: 'defending', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 28, difficultyShift: -3,
    labels: ['Fechar a linha do chute', 'Bloquear a finalização', 'Proteger o espaço à frente da área'],
    details: ['Mantenha o corpo entre a bola e o gol e não se jogue antes da batida.', 'O bloqueio pode ser mais seguro do que tentar o desarme.', 'Feche o ângulo e obrigue o rival a procurar uma alternativa.'],
  },
  {
    key: 'aerial-attack', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['AERIAL_CONTEST'],
    statKey: 'attacking', rewardType: 'KEY_PLAY', riskLevel: 'OUSADA', xp: 31, difficultyShift: 2,
    labels: ['Atacar a primeira bola e direcionar o cabeceio', 'Ganhar a frente do marcador para disputar o alto', 'Atacar o ponto de queda antes da defesa'],
    details: ['Use o movimento do corpo para chegar à bola antes do marcador e direcionar o primeiro contato.', 'O salto começa na leitura da trajetória: ataque o espaço antes que a marcação se ajuste.'],
  },
  {
    key: 'aerial', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['AERIAL_CONTEST', 'DEFENSIVE_COVER'],
    statKey: 'defending', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 29, difficultyShift: 0,
    labels: ['Atacar a primeira bola', 'Ganhar a disputa pelo alto', 'Proteger a zona de queda'],
    details: ['Antecipe o ponto de queda e use o corpo para ganhar posição.', 'O tempo do salto importa tanto quanto a impulsão.', 'Tente direcionar a bola para um companheiro depois do contato.'],
  },
  {
    key: 'clearance', positions: ['VOL', 'ZAG'], situations: ['DEFENSIVE_COVER', 'AERIAL_CONTEST'],
    statKey: 'defending', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 24, difficultyShift: -4,
    labels: ['Afastar para uma zona segura', 'Tirar a bola da área', 'Ganhar alguns metros para a defesa respirar'],
    details: ['Priorize a segurança e evite devolver a bola para a entrada da área.', 'Afaste para a lateral, longe da zona de finalização.', 'O momento pede controle do risco, não uma saída improvisada.'],
  },
  {
    key: 'build-from-back', positions: ['ZAG', 'VOL', 'GOL'], situations: ['DEFENSIVE_COVER', 'PRESS_RESISTANCE', 'GOALKEEPER_CONTROL', 'TRANSITION'],
    statKey: 'creativity', rewardType: 'ASSIST', outcomeTag: 'ASSIST', riskLevel: 'OUSADA', xp: 30, difficultyShift: 3,
    labels: ['Quebrar a pressão com passe vertical', 'Encontrar o meia entre linhas', 'Lançar nas costas do lateral'],
    details: ['A linha vertical está disponível por um instante; execute antes do encaixe.', 'Um passe que elimina dois adversários pode acelerar a transição.', 'A decisão oferece progressão, mas um erro pode entregar a posse em zona perigosa.'],
  },
  {
    key: 'attack-space', positions: ['ATA', 'MEI', 'VOL'], situations: ['TRANSITION', 'FINAL_THIRD', 'WIDE_ATTACK', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE'],
    statKey: 'attacking', rewardType: 'KEY_PLAY', riskLevel: 'OUSADA', xp: 30, difficultyShift: 2,
    labels: ['Atacar o espaço nas costas da defesa', 'Desmarcar-se no intervalo entre os zagueiros', 'Atacar o corredor livre sem a bola'],
    details: ['Acelere no momento em que o portador puder levantar a cabeça e atacar o espaço sem ficar impedido.', 'Faça uma corrida diagonal para oferecer profundidade sem ocupar o mesmo corredor do companheiro.', 'O movimento deve obrigar a última linha a recuar e criar espaço para a equipe avançar.'],
  },
  {
    key: 'offer-support', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['TRANSITION', 'FINAL_THIRD', 'WIDE_ATTACK', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE', 'DEFENSIVE_COVER'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 27, difficultyShift: 0,
    labels: ['Aproximar-se para oferecer uma linha de passe', 'Dar uma opção curta ao companheiro', 'Reposicionar-se para receber entre as linhas'],
    details: ['Aproxime-se o suficiente para ser opção, mas deixe livre o corredor usado pelo portador.', 'Ajuste o posicionamento para receber de frente e dar sequência à saída.', 'Ofereça uma linha de passe clara sem atrair outro marcador para perto da bola.'],
  },
  {
    key: 'create-lane', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['TRANSITION', 'FINAL_THIRD', 'WIDE_ATTACK', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE', 'DEFENSIVE_COVER'],
    statKey: 'tactical', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 25, difficultyShift: -2,
    labels: ['Abrir um corredor com a movimentação', 'Arrastar a marcação para liberar espaço', 'Ajustar o posicionamento para dar opção ao portador'],
    details: ['Mova-se para deslocar a marcação e liberar o caminho de progressão para um companheiro.', 'Use seu posicionamento para criar uma linha de passe sem exigir um toque imediato na bola.', 'Leia o espaço coletivo e evite aproximar mais um marcador da zona da recuperação.'],
  },
  {
    key: 'protect-shape', positions: ['MEI', 'VOL', 'ZAG'], situations: ['TRANSITION', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE', 'DEFENSIVE_COVER'],
    statKey: 'tactical', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 24, difficultyShift: -2,
    labels: ['Manter a cobertura atrás da jogada', 'Proteger o espaço central enquanto a equipe sai', 'Ajustar a linha para prevenir a perda'],
    details: ['Fique em posição para proteger o setor central caso a primeira saída seja interceptada.', 'Acompanhe o avanço sem abandonar a cobertura atrás da bola.', 'Mantenha distância suficiente dos companheiros para proteger o espaço entre as linhas.'],
  },
  {
    key: 'step-forward', positions: ['VOL', 'ZAG'], situations: ['TRANSITION', 'MIDFIELD_CONTROL', 'PRESS_RESISTANCE'],
    statKey: 'attacking', rewardType: 'KEY_PLAY', riskLevel: 'OUSADA', xp: 28, difficultyShift: 1,
    labels: ['Avançar para aproximar as linhas', 'Subir alguns metros para apoiar a saída', 'Conduzir o bloco para o campo adversário'],
    details: ['Avance no espaço que a recuperação abriu, mantendo a equipe compacta atrás de você.', 'Suba para encurtar a distância até o meio-campo e oferecer uma opção de progressão.', 'Acompanhe a saída sem ultrapassar o portador nem deixar o setor desprotegido.'],
  },
  {
    key: 'long-shot', positions: ['MEI', 'ATA'], situations: ['FINAL_THIRD'],
    statKey: 'attacking', rewardType: 'GOAL', outcomeTag: 'GOAL', riskLevel: 'OUSADA', xp: 33, difficultyShift: 3,
    labels: ['Arriscar de média distância', 'Bater antes da aproximação', 'Buscar o canto com um chute colocado'],
    details: ['A defesa ainda não conseguiu encurtar o espaço; o chute de média distância exige precisão.', 'O chute precisa passar pelo tráfego de jogadores e surpreender o goleiro.', 'A finalização é ousada: o goleiro terá tempo para reagir, então direção e força serão decisivas.'],
  },
  {
    key: 'second-ball', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], situations: ['MIDFIELD_CONTROL', 'AERIAL_CONTEST', 'TRANSITION'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xp: 27, difficultyShift: -2,
    labels: ['Dominar a sobra e dar sequência', 'Direcionar a segunda bola para um companheiro', 'Controlar o rebote e manter a posse'],
    details: ['Leia a queda depois do primeiro contato e escolha onde deixar a bola para a próxima ação.', 'O primeiro toque pode transformar uma disputa em uma posse organizada.', 'Em vez de apenas afastar, tente direcionar a sobra para uma opção próxima.'],
  },
  {
    key: 'keeper-rush', positions: ['GOL'], situations: ['GOALKEEPER_DANGER'],
    statKey: 'defending', rewardType: 'SAVE_GOAL', outcomeTag: 'SAVE_GOAL', riskLevel: 'OUSADA', xp: 36, difficultyShift: 4,
    labels: ['Sair para abafar o atacante', 'Reduzir o ângulo rapidamente', 'Atacar a bola antes da finalização'],
    details: ['Escolha o instante da saída; antecipar demais pode permitir a cavadinha.', 'Feche o espaço sem oferecer o corpo antes da hora.', 'Uma ação rápida pode transformar o mano a mano em uma finalização difícil.'],
  },
  {
    key: 'keeper-set', positions: ['GOL'], situations: ['GOALKEEPER_DANGER'],
    statKey: 'defending', rewardType: 'SAVE_GOAL', outcomeTag: 'SAVE_GOAL', riskLevel: 'EQUILIBRADA', xp: 33, difficultyShift: 0,
    labels: ['Esperar e fechar o canto', 'Ajustar a base para a batida', 'Atacar a trajetória do chute'],
    details: ['Mantenha o equilíbrio e reaja quando o atacante definir o movimento.', 'Proteja o canto mais provável sem abandonar o centro do gol.', 'A leitura da finalização será mais importante do que se antecipar.'],
  },
  {
    key: 'keeper-claim', positions: ['GOL'], situations: ['GOALKEEPER_DANGER'],
    statKey: 'defending', rewardType: 'SAVE_GOAL', outcomeTag: 'SAVE_GOAL', riskLevel: 'SEGURA', xp: 29, difficultyShift: -3,
    labels: ['Atacar o cruzamento', 'Sair para cortar a bola aérea', 'Controlar a pequena área'],
    details: ['Calcule a trajetória e evite sair se a bola estiver fora do seu alcance.', 'A comunicação com os defensores pode evitar uma finalização limpa.', 'Se não der para encaixar, tente afastar a bola para uma zona segura.'],
  },
  {
    key: 'keeper-distribution', positions: ['GOL'], situations: ['GOALKEEPER_CONTROL'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'EQUILIBRADA', xp: 28, difficultyShift: 0,
    labels: ['Repor rápido para o contra-ataque', 'Encontrar o lateral livre', 'Lançar no espaço atrás da defesa'],
    details: ['O adversário ainda está avançado; uma reposição precisa pode iniciar a transição.', 'Escolha o companheiro livre para evitar devolver a bola ao rival.', 'A velocidade da reposição pode pegar a defesa fora de posição.'],
  },
  {
    key: 'keeper-quick-launch', positions: ['GOL'], situations: ['GOALKEEPER_CONTROL'],
    statKey: 'creativity', rewardType: 'KEY_PLAY', riskLevel: 'OUSADA', xp: 31, difficultyShift: 3,
    labels: ['Lançar rapidamente nas costas da defesa', 'Acelerar a transição com um lançamento longo', 'Encontrar o atacante entre os zagueiros'],
    details: ['O rival ainda está avançado; o lançamento precisa encontrar o espaço antes da recomposição.', 'Uma bola longa pode eliminar a primeira pressão, mas exige precisão no tempo e na direção.', 'Observe a movimentação do atacante antes de soltar a bola.'],
  },
];

const SITUATIONS: SituationBlueprint[] = [
  {
    key: 'FINAL_THIRD', positions: ['ATA', 'MEI', 'VOL'], preferredZones: ['ATTACKING'], baseWeight: 1.25,
    labels: ['Ataque no último terço', 'Chegada à área', 'Pressão ofensiva'],
    headlines: ['A última linha começa a ceder!', 'Um espaço aparece entre os zagueiros!', 'A defesa recua e a jogada ganha velocidade!', 'A bola chega em zona de finalização!'],
    openings: ['A circulação encontra um corredor por dentro e a defesa adversária precisa decidir quem vai encurtar.', 'Um passe entre setores tira a jogada da marcação inicial e coloca o ataque perto da área.', 'O bloco rival recua alguns metros; a próxima ação pode transformar posse em chance clara.'],
    actionKeys: ['finish', 'dribble', 'through-pass', 'hold-up', 'lay-off', 'wall-pass', 'long-shot', 'cross', 'attack-space', 'offer-support', 'create-lane'],
  },
  {
    key: 'WIDE_ATTACK', positions: ['ATA', 'MEI', 'VOL'], preferredZones: ['ATTACKING', 'MIDDLE'], baseWeight: 1.0,
    labels: ['Corredor aberto', 'Sobrecarga pelo lado', 'Infiltração pela faixa'],
    headlines: ['O corredor lateral se abre!', 'O lateral rival fica entre dois jogadores!', 'A ultrapassagem cria uma linha de passe!'],
    openings: ['A equipe aproxima dois jogadores pelo lado e força o marcador a escolher quem acompanhar.', 'O lateral adversário sai para pressionar, deixando espaço nas costas da linha.', 'A bola chega ao corredor e há uma janela para atacar a área pelo lado.'],
    actionKeys: ['dribble', 'cross', 'through-pass', 'finish', 'hold-up', 'lay-off', 'wall-pass', 'attack-space', 'offer-support', 'create-lane'],
  },
  {
    key: 'TRANSITION', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], preferredZones: ['MIDDLE', 'ATTACKING', 'DEFENSIVE'], baseWeight: 1.0,
    labels: ['Transição rápida', 'Contra-ataque', 'Roubo e saída'],
    headlines: ['A recuperação pega o rival aberto!', 'Há espaço para acelerar!', 'O adversário ainda está voltando!'],
    openings: ['A posse muda de lado e o adversário ainda tem jogadores fora de posição.', 'Uma recuperação permite avançar antes que a última linha consiga se reorganizar.', 'O rival perde a bola com a equipe projetada; a transição está aberta por alguns segundos.'],
    actionKeys: ['finish', 'dribble', 'through-pass', 'hold-up', 'lay-off', 'wall-pass', 'press', 'carry', 'switch-play', 'intercept', 'build-from-back', 'second-ball', 'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward'],
  },
  {
    key: 'MIDFIELD_CONTROL', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], preferredZones: ['MIDDLE'], baseWeight: 1.0,
    labels: ['Disputa pelo meio', 'Construção por dentro', 'Controle da segunda bola'],
    headlines: ['O meio-campo fica congestionado!', 'Uma linha de passe aparece entre setores!', 'O próximo toque pode mudar o domínio!'],
    openings: ['As duas equipes encurtam o espaço central e a posse depende de uma leitura rápida.', 'O meio-campo fica congestionado, mas uma linha aparece entre o volante e a defesa.', 'A bola circula por dentro; um passe ou uma condução pode quebrar o equilíbrio.'],
    actionKeys: ['through-pass', 'hold-up', 'press', 'carry', 'switch-play', 'intercept', 'second-ball', 'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward'],
  },
  {
    key: 'PRESS_RESISTANCE', positions: ['MEI', 'VOL', 'ZAG'], preferredZones: ['DEFENSIVE', 'MIDDLE'], baseWeight: 0.9,
    labels: ['Saída sob pressão', 'Pressão na construção', 'Primeiro passe'],
    headlines: ['O adversário fecha as linhas de passe!', 'A saída precisa de uma decisão rápida!', 'A pressão rival chega em bloco!'],
    openings: ['O rival adianta a primeira linha e tenta impedir a saída curta.', 'Dois adversários fecham o portador da bola e a primeira linha de passe fica apertada.', 'A equipe recupera a bola, mas a pressão chega antes que o time consiga se espalhar.'],
    actionKeys: ['switch-play', 'intercept', 'press', 'carry', 'build-from-back', 'hold-up', 'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward'],
  },
  {
    key: 'DEFENSIVE_COVER', positions: ['VOL', 'ZAG', 'MEI'], preferredZones: ['DEFENSIVE'], baseWeight: 1.0,
    labels: ['Proteção da área', 'Cobertura defensiva', 'Última linha'],
    headlines: ['O ataque rival encontra um espaço perigoso!', 'A linha defensiva precisa se ajustar!', 'A cobertura está prestes a ser testada!'],
    openings: ['O adversário consegue avançar e a linha defensiva precisa proteger o espaço à frente da área.', 'Um movimento nas costas do lateral ameaça romper a linha; a cobertura precisa chegar.', 'A defesa foi atraída para um lado e o espaço central exige uma leitura rápida.'],
    actionKeys: ['intercept', 'tackle', 'block', 'clearance', 'aerial', 'switch-play', 'offer-support', 'create-lane', 'protect-shape', 'step-forward'],
  },
  {
    key: 'AERIAL_CONTEST', positions: ['ATA', 'MEI', 'VOL', 'ZAG'], preferredZones: ['DEFENSIVE', 'MIDDLE', 'ATTACKING'], baseWeight: 0.62,
    labels: ['Disputa aérea', 'Bola dividida', 'Segunda bola'],
    headlines: ['A bola sobe e todos atacam o ponto de queda!', 'O duelo pelo alto pode mudar a posse!', 'A rebatida deixa a bola viva!'],
    openings: ['Uma bola levantada atravessa o setor e dois jogadores disputam a melhor posição.', 'O primeiro contato não define a jogada; a segunda bola ainda está sem dono.', 'O cruzamento passa pela primeira marcação e a disputa aérea fica aberta.'],
    actionKeys: ['aerial-attack', 'aerial', 'second-ball', 'intercept', 'clearance'],
  },
  {
    key: 'GOALKEEPER_DANGER', positions: ['GOL'], preferredZones: ['DEFENSIVE'], baseWeight: 1.0,
    labels: ['Defesa sob ameaça', 'Um contra um', 'Proteção da pequena área'],
    headlines: ['O atacante aparece de frente para o gol!', 'A finalização vem em zona perigosa!', 'A defesa permite uma chance clara!'],
    openings: ['O adversário rompe a última linha e entra em zona de finalização.', 'Um passe atravessa a defesa e deixa o goleiro como última proteção.', 'A finalização sai de perto da área; o posicionamento e o tempo de reação serão decisivos.'],
    actionKeys: ['keeper-rush', 'keeper-set', 'keeper-claim'],
  },
  {
    key: 'GOALKEEPER_CONTROL', positions: ['GOL'], preferredZones: ['MIDDLE', 'ATTACKING'], baseWeight: 0.75,
    labels: ['Saída de jogo', 'Reposição rápida', 'Construção desde trás'],
    headlines: ['O goleiro tem tempo para iniciar a jogada!', 'A equipe pode acelerar desde a defesa!', 'Há uma opção livre para a reposição!'],
    openings: ['A defesa recupera o controle e o goleiro tem alguns segundos para escolher a saída.', 'O adversário ainda está subindo para pressionar e existe uma janela para reposição rápida.', 'A bola está sob controle; a primeira distribuição pode iniciar um ataque promissor.'],
    actionKeys: ['keeper-distribution', 'keeper-quick-launch', 'switch-play'],
  },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function scoreState(ownGoals: number, opponentGoals: number): ScoreState {
  return ownGoals > opponentGoals ? 'LEADING' : ownGoals < opponentGoals ? 'TRAILING' : 'TIED';
}

function scoreDescription(ownGoals: number, opponentGoals: number, state: ScoreState): string {
  if (state === 'LEADING') return `Placar ${ownGoals}–${opponentGoals}, sua equipe está na frente`;
  if (state === 'TRAILING') return `Placar ${ownGoals}–${opponentGoals}, sua equipe busca o empate`;
  return `Placar ${ownGoals}–${opponentGoals}`;
}

function pickNamedSquadPlayer(
  clubId: string,
  preferredPositions: Position[],
  career: CareerState,
  rng: () => number,
  excludedName?: string
): string | undefined {
  const realSquad = getCurrentSquadPlayers(clubId, career.worldTransfers ?? [])
    .filter((player) => player.source !== 'generated-reserve' &&
      player.name.toLocaleLowerCase('pt-BR') !== excludedName?.toLocaleLowerCase('pt-BR'));
  const positionalCandidates = realSquad.filter((player) => preferredPositions.includes(player.position));
  // Prefer a positionally suitable real player; if this curated club roster is
  // sparse, use another real squad member and keep the narration position-neutral.
  const candidates = positionalCandidates.length > 0 ? positionalCandidates : realSquad;
  if (!candidates.length) return undefined;
  return candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))].name;
}

/**
 * Resolve the actor controlling the ball for the selected phase. Team possession
 * is not the same as individual possession: only the controlled player being
 * selected as the carrier unlocks dribble/pass/shot actions.
 *
 * This is a lightweight match-state model, not optical player tracking. When
 * the controlled player is the carrier, the tactical renderer places their
 * marker on the ball so the picture and the available actions agree.
 */
const PLAYER_BALL_CONTROL_RADIUS_METERS = 5.5;

export function resolveBallControlState(
  family: SituationBlueprint,
  signals: MatchSignals,
): BallControlState {
  if (family.key === 'AERIAL_CONTEST') return 'LOOSE';
  if (family.key === 'DEFENSIVE_COVER' || family.key === 'GOALKEEPER_DANGER') return 'OPPONENT';

  if (family.key === 'MIDFIELD_CONTROL') {
    if (signals.ownPossession < 48) return 'OPPONENT';
    if (signals.ownPossession < 52) return 'LOOSE';
  }

  // A goalkeeper-control scene does not automatically put the keeper on the
  // ball: the role marker must actually overlap the ball in the tactical view.
  if (family.key === 'GOALKEEPER_CONTROL') {
    return signals.position === 'GOL' &&
      signals.playerDistanceToBallMeters <= PLAYER_BALL_CONTROL_RADIUS_METERS
      ? 'PLAYER'
      : 'TEAMMATE';
  }

  // Team possession is collective. Only the controlled player's tactical
  // marker being at the ball means they can receive on-ball actions. Never
  // randomly promote a nearby off-ball player to carrier: that made the pitch
  // renderer move the player's marker onto the ball and contradicted the map.
  return signals.playerDistanceToBallMeters <= PLAYER_BALL_CONTROL_RADIUS_METERS
    ? 'PLAYER'
    : 'TEAMMATE';
}

function buildSignals(
  minute: number,
  career: CareerState,
  match: LiveMatchState,
  rng: () => number
): MatchSignals {
  const home = getClubById(match.homeClubId);
  const away = getClubById(match.awayClubId);
  const ownClub = match.playerIsHome ? home : away;
  const opponent = match.playerIsHome ? away : home;
  const ownGoals = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const opponentGoals = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const ownPossession = match.playerIsHome ? match.homePossession : 100 - match.homePossession;
  const ownTerritory = getTeamTerritoryX(match.ballX, match.playerIsHome, minute);
  const sign = match.playerIsHome ? 1 : -1;
  const ownMomentum = average((match.momentumByMinute ?? []).slice(-7).map((value) => value * sign));
  const ownStrength = (ownClub.attack + ownClub.defense + ownClub.prestige) / 3;
  const opponentStrength = (opponent.attack + opponent.defense + opponent.prestige) / 3;
  const zone: FieldZone = ownTerritory >= 64 || (ownPossession >= 58 && ownTerritory >= 53)
    ? 'ATTACKING'
    : ownTerritory <= 36 || (ownPossession <= 42 && ownTerritory <= 47)
      ? 'DEFENSIVE'
      : 'MIDDLE';
  const opponentPlayerPositions: Position[] = career.position === 'GOL' || zone === 'DEFENSIVE'
    ? ['ATA', 'MEI']
    : zone === 'ATTACKING' ? ['ZAG', 'VOL'] : ['VOL', 'MEI', 'ATA'];
  const teammatePositions: Position[] = zone === 'ATTACKING'
    ? ['ATA', 'MEI']
    : zone === 'DEFENSIVE' ? ['ZAG', 'VOL'] : ['VOL', 'MEI'];
  const opponentPlayerName = pickNamedSquadPlayer(opponent.id, opponentPlayerPositions, career, rng);
  const teammateName = pickNamedSquadPlayer(ownClub.id, teammatePositions, career, rng, career.playerName);
  const currentMinute = Math.floor(minute);
  // Only the latest event from the last five minutes may color the scene.
  // This prevents a save or goal from an earlier phase becoming a false rebound story.
  const latestRecentEvent = [...match.events]
    .filter((event) => event.minute <= currentMinute && currentMinute - event.minute <= 5)
    .sort((a, b) => a.minute - b.minute)
    .at(-1);
  const ownTeam = match.playerIsHome ? 'HOME' : 'AWAY';
  const recentGoalFor = latestRecentEvent?.type === 'GOAL' && latestRecentEvent.team === ownTeam;
  const recentGoalAgainst = latestRecentEvent?.type === 'GOAL' && latestRecentEvent.team !== ownTeam && latestRecentEvent.team !== 'NEUTRAL';
  const recentSave = latestRecentEvent?.type === 'SAVE';
  const recentCard = latestRecentEvent?.type === 'CARD';
  const state = scoreState(ownGoals, opponentGoals);
  const lane: FieldLane = match.ballY < 34 ? 'LEFT' : match.ballY > 66 ? 'RIGHT' : 'CENTRE';

  return {
    minute: currentMinute,
    ownGoals,
    opponentGoals,
    scoreState: state,
    scoreDifference: ownGoals - opponentGoals,
    ownPossession,
    ownTerritory,
    ownMomentum,
    ownStrength,
    opponentStrength,
    strengthDifference: ownStrength - opponentStrength,
    zone,
    lane,
    energy: career.energy,
    conditionRollBonus: match.conditionRollBonus ?? 0,
    teamChemistry: match.teamChemistryAtKickoff ?? career.teamChemistry ?? 52,
    recentEventType: latestRecentEvent?.type,
    recentEventTeam: latestRecentEvent?.team,
    recentEventAge: latestRecentEvent ? currentMinute - latestRecentEvent.minute : undefined,
    recentSaveForOwnTeam: latestRecentEvent?.type === 'SAVE' && latestRecentEvent.team === ownTeam,
    isClutch: match.isKnockout || currentMinute >= 72,
    isLate: currentMinute >= 75,
    isKnockout: match.isKnockout,
    recentGoalFor,
    recentGoalAgainst,
    recentSave,
    recentCard,
    ownClubName: ownClub.shortName,
    opponentName: opponent.shortName,
    opponentPlayerName,
    teammateName,
    playerName: career.playerName,
    position: career.position,
    scoreText: scoreDescription(ownGoals, opponentGoals, state),
    playerDistanceToBallMeters: getControlledPlayerDistanceToBallMeters(
      career.position, match.playerIsHome, match.ballX, match.ballY, minute
    ),
    nearestOpponentDistanceMeters: getNearestOpponentDistanceMeters(
      career.position, match.playerIsHome, match.ballX, match.ballY, minute
    ),
    opponentGoalDistanceMeters: getOpponentGoalDistanceMeters(match.ballX, match.playerIsHome, minute),
    ballControlState: 'TEAMMATE',
  };
}

function familyWeight(family: SituationBlueprint, signals: MatchSignals, recentLabels: string[]): number {
  if (!family.positions.includes(signals.position)) return 0;
  // A situation must fit the actual field sector, not merely the player's role.
  if (family.key === 'FINAL_THIRD' && signals.zone !== 'ATTACKING') return 0;
  if (family.key === 'WIDE_ATTACK' && (signals.zone === 'DEFENSIVE' || signals.lane === 'CENTRE')) return 0;
  if (family.key === 'MIDFIELD_CONTROL' && signals.zone !== 'MIDDLE') return 0;
  if (family.key === 'PRESS_RESISTANCE' && signals.zone === 'ATTACKING') return 0;
  if (family.key === 'DEFENSIVE_COVER' && signals.zone !== 'DEFENSIVE') return 0;
  // Goalkeeper moments must follow field state: when the opponent reaches our
  // defensive third, generate a save/claim/rush situation instead of a build-up scene.
  if (signals.position === 'GOL' && signals.zone === 'DEFENSIVE' && family.key === 'GOALKEEPER_CONTROL') return 0;
  if (signals.position === 'GOL' && signals.zone !== 'DEFENSIVE' && family.key === 'GOALKEEPER_DANGER') return 0;
  let weight = family.baseWeight;
  if (family.preferredZones.includes(signals.zone)) weight *= 2.25;
  else weight *= 0.62;

  if (family.key === 'TRANSITION') {
    if (signals.teamChemistry >= 78) weight *= 1.06;
    if (signals.teamChemistry <= 28) weight *= 0.94;
    if (signals.ownPossession < 48) weight *= 1.55;
    if (signals.ownMomentum > 18) weight *= 1.25;
    if (signals.scoreState === 'TRAILING' && signals.isLate) weight *= 1.45;
    if (signals.strengthDifference < -8) weight *= 1.18;
  }
  if (family.key === 'FINAL_THIRD' || family.key === 'WIDE_ATTACK') {
    if (signals.teamChemistry >= 78) weight *= 1.05;
    if (signals.teamChemistry <= 28) weight *= 0.95;
    if (signals.ownPossession > 55) weight *= 1.4;
    if (signals.ownMomentum > 20) weight *= 1.3;
    if (signals.scoreState === 'TRAILING' && signals.isLate) weight *= 1.35;
  }
  if (family.key === 'DEFENSIVE_COVER' || family.key === 'PRESS_RESISTANCE' || family.key === 'GOALKEEPER_DANGER') {
    if (signals.ownPossession < 46) weight *= 1.5;
    if (signals.ownMomentum < -18) weight *= 1.4;
    if (signals.strengthDifference < -8) weight *= 1.2;
    if (signals.scoreState === 'LEADING' && signals.isLate) weight *= 1.25;
  }
  if (family.key === 'AERIAL_CONTEST') {
    // Aerial contests are only offered when the controlled player is close
    // enough to take part in the immediate duel. Farther away, the engine
    // must generate a different phase rather than a fictional direct contest.
    if (signals.playerDistanceToBallMeters > 13) return 0;
    weight *= signals.playerDistanceToBallMeters <= 9 ? 1.18 : 0.82;
    if (signals.recentSave) weight *= 1.2;
  }
  if (family.key === 'GOALKEEPER_CONTROL' && signals.ownPossession > 50) weight *= 1.2;
  if (recentLabels.slice(-2).some((label) => family.labels.includes(label))) weight *= 0.12;
  return Math.max(0, weight);
}

function weightedPick<T>(items: Array<{ item: T; weight: number }>, rng: () => number): T {
  const total = items.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return items[0].item;
  let cursor = rng() * total;
  for (const entry of items) {
    cursor -= entry.weight;
    if (cursor <= 0) return entry.item;
  }
  return items[items.length - 1].item;
}

function getMatchFlowLine(family: SituationBlueprint, signals: MatchSignals): string {
  if (signals.recentGoalAgainst) {
    const age = signals.recentEventAge ?? 0;
    const timing = age <= 0 ? 'há instantes' : age === 1 ? 'há um minuto' : `há ${age} minutos`;
    return `O gol sofrido ${timing} obriga sua equipe a reorganizar a resposta sem se expor novamente.`;
  }
  if (signals.recentGoalFor) {
    return 'Depois do gol, o adversário adianta a marcação e tenta recuperar a bola antes da reorganização.';
  }

  if (family.key === 'TRANSITION') {
    if (signals.ballControlState !== 'PLAYER') {
      if (signals.zone === 'DEFENSIVE') {
        return 'A recuperação aconteceu longe da área rival; você está sem a bola e precisa oferecer apoio ou atacar o espaço para ajudar a saída.';
      }
      if (signals.zone === 'MIDDLE') {
        return 'O rival ainda está recompondo o meio; sem a bola nos pés, seu movimento pode abrir a linha de passe ou dar profundidade à transição.';
      }
      return 'A defesa adversária está voltando; como a bola está com um companheiro, sua movimentação precisa abrir um caminho para avançar.';
    }
    if (signals.zone === 'DEFENSIVE') {
      return 'A recuperação aconteceu longe da área rival; o primeiro passe precisa tirar a equipe da pressão antes de acelerar.';
    }
    if (signals.zone === 'MIDDLE') {
      return 'O rival ainda está recompondo o meio; a vantagem é avançar antes que as linhas se aproximem.';
    }
    return signals.scoreState === 'TRAILING' && signals.minute >= 60
      ? 'A equipe precisa aproveitar a recuperação antes que a última linha rival se reorganize.'
      : 'A defesa adversária está voltando, e o espaço pode desaparecer se a jogada perder velocidade.';
  }
  if (family.key === 'AERIAL_CONTEST') {
    if (signals.recentSave && signals.recentSaveForOwnTeam) {
      return 'O goleiro afastou o perigo, mas a bola continua em disputa e a defesa ainda precisa ganhar a sobra.';
    }
    if (signals.zone === 'ATTACKING') return 'A disputa acontece perto da área rival; o primeiro contato pode preparar uma finalização ou manter o ataque vivo.';
    if (signals.zone === 'DEFENSIVE') return 'A bola caiu perto da área; ganhar o primeiro contato é importante para afastar o perigo.';
    return 'O primeiro contato pode não resolver: quem dominar a sobra terá a próxima ação de frente.';
  }
  if (family.key === 'WIDE_ATTACK') {
    const side = signals.lane === 'LEFT' ? 'esquerdo' : 'direito';
    if (signals.ballControlState !== 'PLAYER') {
      return `A bola está no corredor ${side} com um companheiro; seu posicionamento deve oferecer apoio ou abrir espaço para a jogada avançar.`;
    }
    if (signals.ownPossession >= 55 && signals.ownMomentum > 12) {
      return `Depois de atrair a marcação por dentro, sua equipe desloca a bola para o corredor ${side} e mantém o rival perto da área; agora pode cruzar ou conservar a posse pelo lado.`;
    }
    if (signals.ownPossession < 45 && signals.ownMomentum < -12) {
      return `O rival avançava, mas a recuperação e o primeiro passe levaram a jogada ao corredor ${side}; a defesa ainda tenta ajustar a cobertura.`;
    }
    return `A circulação tira a bola do setor central e a leva ao corredor ${side}; o lateral rival precisa decidir se pressiona o portador ou protege o espaço às costas.`;
  }
  if (family.key === 'FINAL_THIRD') {
    if (signals.ballControlState !== 'PLAYER') {
      return 'A bola está com um companheiro no campo ofensivo; sua movimentação precisa criar uma linha de passe ou abrir espaço para a finalização.';
    }
    return signals.ownPossession >= 55
      ? 'Sua equipe mantém o adversário perto da própria área e procura o espaço para concluir.'
      : 'A defesa rival está compacta; o tempo do passe ou da finalização será decisivo.';
  }
  if (family.key === 'MIDFIELD_CONTROL') {
    if (signals.ballControlState === 'PLAYER') {
      return 'Você controla a bola no setor central; um passe, giro ou condução pode quebrar o equilíbrio.';
    }
    if (signals.ballControlState === 'TEAMMATE') {
      return 'Um companheiro conduz a bola pelo meio; seu movimento pode oferecer apoio ou abrir a linha seguinte.';
    }
    if (signals.ballControlState === 'OPPONENT') {
      return 'O adversário controla a bola no meio; fechar a linha interior pode forçar um passe previsível.';
    }
    return 'A bola está dividida no meio-campo; chegar ao próximo contato pode definir quem controla a jogada.';
  }
  if (family.key === 'PRESS_RESISTANCE') {
    if (signals.ballControlState === 'PLAYER') {
      return 'Você controla a bola sob pressão; proteger o primeiro toque ou encontrar o lado livre pode abrir a saída.';
    }
    if (signals.ballControlState === 'TEAMMATE') {
      return 'Um companheiro controla a bola sob pressão; seu movimento pode criar uma linha de apoio ou liberar o lado oposto.';
    }
    if (signals.ballControlState === 'OPPONENT') {
      return 'O adversário tenta sair da pressão; fechar a linha de passe pode impedir a progressão.';
    }
    return 'A bola está dividida sob pressão; chegar ao próximo contato pode definir a saída.';
  }
  if (family.key === 'DEFENSIVE_COVER' || family.key === 'GOALKEEPER_DANGER') {
    if (signals.recentSave && !signals.recentSaveForOwnTeam) {
      return 'A defesa do goleiro evitou o gol; agora é preciso controlar a sobra e reorganizar a área.';
    }
    return signals.ownPossession < 46
      ? 'O adversário mantém a bola no campo ofensivo; a prioridade é proteger o caminho para o gol.'
      : 'A equipe perdeu momentaneamente a organização e precisa fechar o espaço antes da próxima ação rival.';
  }
  if (family.key === 'GOALKEEPER_CONTROL') {
    return 'O adversário ainda ajusta a pressão; a primeira distribuição pode encontrar o lado menos protegido.';
  }

  if (signals.scoreState === 'TRAILING' && signals.minute >= 60) {
    return 'Atrás no placar, sua equipe procura acelerar a circulação e ocupar o campo de ataque.';
  }
  if (signals.scoreState === 'LEADING' && signals.minute >= 70) {
    return 'Com a vantagem, sua equipe tenta controlar o ritmo sem perder a possibilidade de sair em velocidade.';
  }
  if (signals.ownMomentum > 24 && signals.ownPossession > 50) {
    return 'Sua equipe chega com mais apoio e consegue aproximar os jogadores da bola.';
  }
  if (signals.ownMomentum < -24 && signals.ownPossession < 50) {
    return 'O adversário vinha ganhando terreno; recuperar a organização é o primeiro passo.';
  }
  if (signals.ownPossession >= 58) return 'Sua equipe circula a bola com mais controle e tenta atrair a marcação.';
  if (signals.ownPossession <= 42) return 'O rival tem mais posse, e sua equipe procura o momento certo para recuperar.';
  return 'A disputa pelo meio segue equilibrada, com pouco espaço entre as linhas.';
}

function getParticipantsLine(
  family: SituationBlueprint,
  signals: MatchSignals,
  rng: () => number
): string | undefined {
  const opponent = signals.opponentPlayerName;
  const teammate = signals.teammateName;
  if (!opponent && !teammate) return undefined;

  const opponentActions: Partial<Record<SituationKey, string[]>> = {
    AERIAL_CONTEST: [
      'ajusta o corpo para disputar o primeiro contato no alto',
      'ataca o ponto de queda e tenta ganhar a frente',
    ],
    TRANSITION: [
      'recompõe em velocidade para fechar o corredor de avanço',
      'tenta atrasar a saída e bloquear o passe vertical',
    ],
    WIDE_ATTACK: [
      'fecha o corredor para impedir a progressão pelo lado',
      'acompanha a ultrapassagem e protege o caminho até a área',
    ],
    FINAL_THIRD: [
      'acompanha a infiltração e tenta proteger a linha de finalização',
      'fecha o espaço entre o lateral e o zagueiro',
    ],
    MIDFIELD_CONTROL: [
      'encurta o espaço central para disputar o próximo toque',
      'tenta bloquear a ligação entre o meio e o ataque',
    ],
    PRESS_RESISTANCE: [
      'encurta para impedir que o portador consiga girar',
      'fecha a linha curta e força a saída para o lado',
    ],
    DEFENSIVE_COVER: [
      'acompanha a movimentação e protege a entrada da área',
      'ataca o espaço antes que a bola chegue ao atacante',
    ],
    GOALKEEPER_DANGER: [
      'se aproxima para reduzir o ângulo de finalização',
      'ataca o espaço entre a defesa e o goleiro',
    ],
    GOALKEEPER_CONTROL: [
      'se prepara para pressionar a primeira distribuição',
      'fecha a opção curta para dificultar a saída',
    ],
  };
  const teammateActions: Partial<Record<SituationKey, string[]>> = {
    AERIAL_CONTEST: [
      'se posiciona abaixo da trajetória para disputar a sobra',
      'fica atento ao desvio para recolher a segunda bola',
    ],
    TRANSITION: [
      'ataca o espaço à frente e oferece uma linha de passe',
      'abre no corredor livre para acompanhar a saída',
    ],
    WIDE_ATTACK: [
      'abre pelo lado para oferecer a ultrapassagem',
      'se aproxima da área como opção para o passe para trás',
    ],
    FINAL_THIRD: [
      'ataca o intervalo entre os zagueiros',
      'se movimenta na área para oferecer uma opção de finalização',
    ],
    MIDFIELD_CONTROL: [
      'se aproxima para oferecer um passe curto por dentro',
      'aparece entre as linhas como opção para continuar a jogada',
    ],
    PRESS_RESISTANCE: [
      'aparece atrás da primeira linha de pressão',
      'se oferece no lado livre para receber o primeiro passe',
    ],
    DEFENSIVE_COVER: [
      'faz a cobertura por dentro e protege o espaço central',
      'se reposiciona para fechar a linha de passe em direção à área',
    ],
    GOALKEEPER_DANGER: [
      'fecha a linha de passe para impedir que o atacante encontre um companheiro',
      'se posiciona no segundo poste para proteger a finalização cruzada',
    ],
    GOALKEEPER_CONTROL: [
      'se abre para receber a primeira distribuição',
      'oferece uma saída curta pelo lado menos pressionado',
    ],
  };

  const opponentAction = opponent
    ? pickRandom(opponentActions[family.key] ?? ['se aproxima para disputar a próxima ação'], rng)
    : undefined;
  const teammateAction = teammate
    ? pickRandom(teammateActions[family.key] ?? ['oferece uma opção próxima'], rng)
    : undefined;

  if (opponent && teammate && opponentAction && teammateAction) {
    return `${opponent} ${opponentAction}, enquanto ${teammate} ${teammateAction}.`;
  }
  if (opponent && opponentAction) return `${opponent} ${opponentAction}.`;
  if (teammate && teammateAction) return `${teammate} ${teammateAction}.`;
  return undefined;
}

function getFatigueLine(signals: MatchSignals): string | undefined {
  if (signals.energy < 24) return 'O desgaste já limita a aceleração; escolher o momento da ação será importante.';
  if (signals.energy < 38) return 'O cansaço começa a pesar, então a execução precisa ser econômica.';
  return undefined;
}

function buildNarrative(
  family: SituationBlueprint,
  signals: MatchSignals,
  _stats: PlayerStats,
  rng: () => number
): { label: string; title: string; context: string } {
  const label = pickRandom(family.labels, rng);
  const headline = pickRandom(family.headlines, rng);
  const opening = pickRandom(family.openings, rng);
  const openingSentence = `Aos ${signals.minute}', ${opening.charAt(0).toLocaleLowerCase('pt-BR')}${opening.slice(1)}`;
  const flowLine = getMatchFlowLine(family, signals);
  const fieldLine = signals.zone === 'ATTACKING'
    ? 'a bola está no campo ofensivo'
    : signals.zone === 'DEFENSIVE'
      ? 'a bola está no campo de defesa'
      : 'a bola está no meio-campo';
  const scoreLine = `${signals.scoreText}; ${fieldLine}.`;
  const participantsLine = getParticipantsLine(family, signals, rng);
  const fatigueLine = getFatigueLine(signals);
  const contextParts = [openingSentence, scoreLine, flowLine];

  // Keep the scene compact: never stack player names and fatigue commentary
  // on top of one another. The situation itself remains the narrative focus.
  if (fatigueLine) contextParts.push(fatigueLine);
  else if (participantsLine) contextParts.push(participantsLine);
  if (signals.isKnockout && signals.minute >= 70 && signals.scoreState !== 'LEADING') {
    contextParts[2] = `${flowLine.replace(/[.!?]$/, '')}; em mata-mata, a equipe não pode perder a organização.`;
  }

  return {
    label,
    title: headline,
    context: contextParts.join(' '),
  };
}

interface ActionLanguage {
  templates: string[];
  targets: Record<FieldZone, string[]>;
}

/**
 * Action language is compositional: the match state selects a tactical target,
 * and the action grammar turns it into a fresh instruction for this moment.
 * These are not complete option sets; they are small pieces combined at runtime.
 */
const ACTION_LANGUAGE: Record<string, ActionLanguage> = {
  finish: {
    templates: ['Finalizar {target}', 'Bater {target}', 'Arriscar {target}', 'Tentar o chute {target}'],
    targets: {
      ATTACKING: ['de primeira antes da cobertura', 'cruzado no canto distante', 'no espaço entre zagueiro e goleiro', 'aproveitando a sobra na área'],
      MIDDLE: ['assim que surgir a linha de chute', 'de média distância se a defesa recuar', 'após conduzir até a entrada da área'],
      DEFENSIVE: ['depois de acelerar a transição', 'quando a equipe alcançar a entrada da área', 'no primeiro espaço aberto à frente'],
    },
  },
  dribble: {
    templates: ['Conduzir {target}', 'Atacar {target}', 'Explorar {target}', 'Buscar {target}'],
    targets: {
      ATTACKING: ['o marcador no um contra um', 'o espaço entre lateral e zagueiro', 'a linha de fundo pelo corredor', 'a diagonal para dentro da área'],
      MIDDLE: ['o espaço entre as linhas', 'o primeiro marcador no um contra um', 'o corredor central antes da cobertura'],
      DEFENSIVE: ['o espaço deixado pelo adversário na transição', 'a faixa livre para sair da pressão', 'o primeiro rival no um contra um'],
    },
  },
  'through-pass': {
    templates: ['Acionar {target}', 'Encontrar {target}', 'Buscar {target}', 'Procurar {target} com um passe vertical'],
    targets: {
      ATTACKING: ['o companheiro nas costas da última linha', 'o corredor entre lateral e zagueiro', 'a infiltração na zona do pênalti'],
      MIDDLE: ['o meia entre os setores', 'o atacante que ataca a profundidade', 'o espaço atrás do volante rival'],
      DEFENSIVE: ['o companheiro livre à frente', 'a saída pelo corredor oposto', 'o primeiro jogador disponível para a transição'],
    },
  },
  cross: {
    templates: ['Cruzar {target}', 'Direcionar {target}', 'Enviar {target}'],
    targets: {
      ATTACKING: ['a bola no segundo poste', 'o cruzamento na marca do pênalti', 'a bola na entrada da área', 'a bola rasteira entre goleiro e zaga'],
      MIDDLE: ['a bola no espaço às costas do lateral', 'o companheiro aberto', 'a bola na direção da área depois de ganhar o corredor'],
      DEFENSIVE: ['a bola no corredor livre', 'a primeira bola para iniciar a transição', 'o atacante mais adiantado'],
    },
  },
  'hold-up': {
    templates: ['Proteger a posse {target}', 'Segurar a jogada {target}', 'Atrair a marcação {target}', 'Girar sob pressão {target}'],
    targets: {
      ATTACKING: ['até o apoio chegar', 'e soltar no companheiro livre', 'sem forçar o passe final'],
      MIDDLE: ['até abrir uma linha de passe', 'e reorganizar a construção', 'sem entregar a posse pelo centro'],
      DEFENSIVE: ['até a equipe sair da pressão', 'e encontrar o primeiro passe seguro', 'sem rifar a primeira bola'],
    },
  },
  'lay-off': {
    templates: ['Escorar {target}', 'Soltar de primeira {target}', 'Fazer o passe de apoio {target}'],
    targets: {
      ATTACKING: ['para quem chega de frente', 'para o companheiro na entrada da área', 'e girar para receber a devolução'],
      MIDDLE: ['para o meia que vem apoiar', 'para sair da pressão e manter a posse', 'e se movimentar para receber novamente'],
      DEFENSIVE: ['para o companheiro livre por dentro', 'para tirar a bola da pressão imediata', 'e abrir uma linha de saída curta'],
    },
  },
  'wall-pass': {
    templates: ['Fazer a tabela curta {target}', 'Tocar e atacar {target}', 'Acionar o um-dois {target}'],
    targets: {
      ATTACKING: ['para romper a última linha', 'com o companheiro que se aproxima da área', 'para receber de volta em condição de finalizar'],
      MIDDLE: ['para superar o primeiro marcador', 'com o meia que aproxima por dentro', 'e avançar entre as linhas'],
      DEFENSIVE: ['com o apoio mais próximo', 'para escapar da primeira pressão', 'e encontrar uma saída pelo centro'],
    },
  },
  press: {
    templates: ['Encurtar {target}', 'Fechar {target}', 'Pressionar {target}', 'Bloquear {target}'],
    targets: {
      ATTACKING: ['a saída curta do rival', 'a linha de passe para o volante', 'o primeiro toque do zagueiro'],
      MIDDLE: ['o portador antes que ele gire', 'a linha interior e orientar para a lateral', 'o passe de segurança do adversário'],
      DEFENSIVE: ['o passe vertical à frente da área', 'o portador sem abandonar a cobertura', 'a progressão pelo corredor central'],
    },
  },
  carry: {
    templates: ['Progredir com a bola {target}', 'Avançar com segurança {target}', 'Conduzir para organizar a saída {target}', 'Levar a posse {target}'],
    targets: {
      ATTACKING: ['até a entrada da área para atrair a cobertura', 'para fixar o marcador e liberar um passe', 'até uma zona de passe mais favorável'],
      MIDDLE: ['até o espaço livre entre os setores', 'para aproximar o apoio sem forçar o drible', 'até atrair um rival e soltar no companheiro'],
      DEFENSIVE: ['até sair da primeira pressão', 'para aproximar a equipe e encontrar um passe curto', 'até uma faixa segura antes de acelerar'],
    },
  },
  'switch-play': {
    templates: ['Inverter o jogo {target}', 'Virar a jogada {target}', 'Acionar o lado oposto {target}'],
    targets: {
      ATTACKING: ['antes que a defesa deslize', 'para isolar o ponta no lado fraco', 'e explorar a segunda trave'],
      MIDDLE: ['com um passe diagonal', 'para acelerar a circulação', 'e tirar o bloco rival do centro'],
      DEFENSIVE: ['para o companheiro livre do outro lado', 'sem arriscar a saída por dentro', 'para aliviar a pressão sobre a defesa'],
    },
  },
  intercept: {
    templates: ['Antecipar {target}', 'Atacar {target}', 'Proteger {target} e cortar o passe', 'Saltar na linha para interceptar {target}'],
    targets: {
      ATTACKING: ['a ligação que inicia o contra-ataque rival', 'o passe de saída do adversário', 'a bola antes que ela chegue ao meia'],
      MIDDLE: ['a linha entre volante e atacante', 'o passe vertical pelo corredor central', 'a trajetória antes do domínio'],
      DEFENSIVE: ['o passe que ameaça a área', 'a bola nas costas da última linha', 'a ligação com o atacante adversário'],
    },
  },
  tackle: {
    templates: ['Dar o bote {target}', 'Desarmar {target}', 'Atacar a bola {target}', 'Disputar o domínio {target}'],
    targets: {
      ATTACKING: ['antes que o rival consiga girar', 'sem permitir a saída em velocidade', 'e iniciar a recuperação alta'],
      MIDDLE: ['no instante em que o adversário dominar', 'sem abrir o corredor central', 'e direcionar a jogada para a lateral'],
      DEFENSIVE: ['antes da entrada na área', 'sem cometer falta perto do gol', 'com cobertura para impedir a infiltração'],
    },
  },
  block: {
    templates: ['Fechar {target}', 'Bloquear {target}', 'Proteger {target}', 'Impedir {target}'],
    targets: {
      ATTACKING: ['a linha de passe para o contra-ataque', 'o cruzamento antes da área', 'a saída curta do adversário'],
      MIDDLE: ['o corredor central', 'a linha de chute de média distância', 'o passe que atravessa o setor'],
      DEFENSIVE: ['o ângulo da finalização', 'a trajetória entre a bola e o gol', 'o cruzamento na direção da pequena área'],
    },
  },
  'aerial-attack': {
    templates: ['Atacar {target}', 'Disputar {target}', 'Ganhar espaço para alcançar {target}'],
    targets: {
      ATTACKING: ['a bola no ponto de queda e cabecear para o gol', 'a primeira bola na pequena área', 'o espaço entre os zagueiros'],
      MIDDLE: ['a bola no ponto de queda e direcionar o primeiro contato', 'a primeira bola antes do volante rival', 'a bola antes que o adversário se posicione'],
      DEFENSIVE: ['a bola no ponto de queda e iniciar a saída', 'a primeira bola para afastar a pressão', 'a disputa antes do atacante'],
    },
  },
  aerial: {
    templates: ['Atacar {target}', 'Ganhar {target}', 'Disputar {target}', 'Proteger {target}'],
    targets: {
      ATTACKING: ['a bola no primeiro poste', 'a disputa no ponto de queda da pequena área', 'a primeira bola para finalizar'],
      MIDDLE: ['a bola no ponto de queda antes do marcador', 'a bola no ponto de queda no círculo central', 'a segunda bola após o desvio'],
      DEFENSIVE: ['a bola aérea antes do atacante', 'a bola no primeiro poste', 'a zona de queda dentro da área'],
    },
  },
  clearance: {
    templates: ['Afastar a bola {target}', 'Tirar o perigo {target}', 'Ganhar metros {target}', 'Priorizar a segurança e aliviar {target}'],
    targets: {
      ATTACKING: ['para manter o rival longe do contra-ataque', 'na direção da lateral', 'sem devolver a posse em zona central'],
      MIDDLE: ['para uma faixa sem adversários', 'longe da zona de pressão', 'e reorganizar a linha'],
      DEFENSIVE: ['para longe da área', 'pela lateral, sem rebater para o centro', 'para uma zona em que a equipe possa subir'],
    },
  },
  'build-from-back': {
    templates: ['Quebrar a primeira pressão {target}', 'Construir a saída {target}', 'Superar a pressão {target}', 'Sair jogando {target}'],
    targets: {
      ATTACKING: ['acionando o corredor oposto', 'com um passe vertical', 'nas costas da defesa'],
      MIDDLE: ['com um passe entre linhas', 'por uma tabela curta', 'usando o terceiro homem'],
      DEFENSIVE: ['com um passe curto para o volante livre', 'invertendo para o lado oposto', 'sem rifar a posse pelo centro'],
    },
  },
  'long-shot': {
    templates: ['Arriscar de fora {target}', 'Bater antes da aproximação {target}', 'Buscar o chute colocado {target}', 'Finalizar de média distância {target}'],
    targets: {
      // The tactical board does not track a goalkeeper leaving the goal line.
      // Never invent an advanced keeper as the reason a long shot is available.
      ATTACKING: ['no canto distante', 'por cima do bloqueio', 'antes que a defesa consiga fechar a linha'],
      MIDDLE: ['se a defesa continuar recuada', 'antes que o volante consiga bloquear', 'para surpreender o goleiro'],
      DEFENSIVE: ['depois de conduzir até a entrada da área', 'quando a transição alcançar a intermediária', 'se o corredor central ficar livre'],
    },
  },
  'second-ball': {
    templates: ['Chegar primeiro {target}', 'Atacar a sobra {target}', 'Recuperar a posse {target}', 'Ler a queda da bola e disputar {target}'],
    targets: {
      ATTACKING: ['na entrada da área', 'após o primeiro corte da defesa', 'para manter o ataque no campo rival'],
      MIDDLE: ['antes do volante adversário', 'no espaço deixado pelo primeiro duelo', 'e acelerar a segunda jogada'],
      DEFENSIVE: ['para afastar a pressão', 'antes que o rival prepare outra finalização', 'e proteger a frente da área'],
    },
  },
  'keeper-rush': {
    templates: ['Sair para abafar {target}', 'Reduzir o ângulo {target}', 'Atacar a bola {target}', 'Antecipar a finalização {target}'],
    targets: {
      ATTACKING: ['e iniciar a reposição rapidamente', 'antes que o atacante consiga girar', 'sem permitir o passe para trás'],
      MIDDLE: ['assim que o passe romper a linha', 'mantendo o corpo grande diante do atacante', 'sem oferecer o canto antes da hora'],
      DEFENSIVE: ['no mano a mano', 'antes que o atacante finalize de perto', 'e fechar o espaço entre você e a bola'],
    },
  },
  'keeper-set': {
    templates: ['Ajustar a base {target}', 'Esperar a definição {target}', 'Fechar o canto {target}', 'Ler o corpo do atacante {target}'],
    targets: {
      ATTACKING: ['para reiniciar o jogo com segurança', 'e preparar a reposição', 'sem se adiantar desnecessariamente'],
      MIDDLE: ['e proteger o chute de média distância', 'mantendo equilíbrio para reagir', 'sem abandonar o centro do gol'],
      DEFENSIVE: ['e reagir à batida', 'protegendo primeiro o canto mais provável', 'sem cair antes da finalização'],
    },
  },
  'keeper-claim': {
    templates: ['Atacar {target}', 'Encaixar {target}', 'Controlar {target}', 'Afastar {target}'],
    targets: {
      ATTACKING: ['a bola para acelerar a reposição', 'o cruzamento e iniciar a transição', 'a bola sem devolver a posse ao rival'],
      MIDDLE: ['a bola antes que o atacante alcance', 'o cruzamento com o tempo de saída correto', 'a bola e orientar a defesa na sequência'],
      DEFENSIVE: ['o cruzamento no ponto mais alto', 'a bola antes da chegada do centroavante', 'a bola se a trajetória estiver ao seu alcance'],
    },
  },
  'keeper-distribution': {
    templates: ['Encontrar {target}', 'Acionar {target}', 'Buscar {target}', 'Servir {target}'],
    targets: {
      ATTACKING: ['o atacante no espaço atrás da defesa', 'o companheiro que pode acelerar o ataque', 'o jogador que oferece profundidade'],
      MIDDLE: ['o lateral livre', 'o volante com um passe firme', 'o companheiro no corredor menos pressionado'],
      DEFENSIVE: ['o zagueiro livre para sair curto', 'o companheiro no lado oposto à pressão', 'a opção segura sem rifar a posse pelo centro'],
    },
  },
  'keeper-quick-launch': {
    templates: ['Lançar rapidamente {target}', 'Acelerar a transição {target}', 'Ativar o contra-ataque {target}', 'Buscar a profundidade {target}'],
    targets: {
      ATTACKING: ['nas costas da defesa', 'no atacante que ataca o espaço', 'antes da recomposição rival'],
      MIDDLE: ['com um lançamento diagonal', 'encontrando o ponta aberto', 'sobre a primeira linha de pressão'],
      DEFENSIVE: ['para o companheiro mais adiantado', 'no espaço deixado pelo lateral', 'sem permitir que o rival se reorganize'],
    },
  },
};

function getActionApproach(actionKey: string): string {
  const approach: Record<string, string> = {
    finish: 'FINALIZACAO', 'long-shot': 'FINALIZACAO', dribble: 'CONDUCAO', carry: 'CONDUCAO',
    'lay-off': 'PASSE_DE_APOIO', 'wall-pass': 'TABELA_CURTA',
    'through-pass': 'PASSE_VERTICAL', cross: 'CRUZAMENTO', 'build-from-back': 'SAIDA_PASSE',
    'keeper-distribution': 'DISTRIBUICAO', 'keeper-quick-launch': 'DISTRIBUICAO',
    'hold-up': 'POSSE', press: 'PRESSAO', intercept: 'ANTECIPACAO', tackle: 'DESARME',
    block: 'BLOQUEIO', aerial: 'AEREO', 'aerial-attack': 'AEREO_OFENSIVO',
    clearance: 'AFASTAMENTO', 'second-ball': 'REBOTE',
    'switch-play': 'INVERSAO', 'keeper-rush': 'SAIDA_GOL', 'keeper-set': 'POSICIONAMENTO_GOL',
    'keeper-claim': 'BOLA_AEREA_GOL', 'attack-space': 'DESMARCACAO', 'offer-support': 'APOIO',
    'create-lane': 'CRIACAO_DE_ESPACO', 'protect-shape': 'COBERTURA', 'step-forward': 'AVANCO_SEM_BOLA',
  };
  return approach[actionKey] ?? actionKey;
}

function selectDiverseActions(
  candidates: ProceduralAction[],
  match: LiveMatchState,
  career: CareerState,
  signals: MatchSignals,
  rng: () => number
): ProceduralAction[] {
  const recentLog = (match.tacticalLog ?? []).slice(-12);
  const matchRecentKeys = recentLog.map((entry) => entry.actionKey ||
    ACTIONS.find((action) => action.labels.includes(entry.actionLabel))?.key || '');
  const recentKeys = [
    ...(career.recentActionKeys ?? []),
    ...matchRecentKeys,
    ...(career.recentChoiceActionKeys ?? []),
    ...(match.recentChoiceActionKeys ?? []),
  ].slice(-36);
  const lastThree = new Set(recentKeys.slice(-3).filter(Boolean));
  const lastTwo = new Set(recentKeys.slice(-2).filter(Boolean));
  // First avoid the three action types shown in the most recent menu.
  // If the current position/situation has too few alternatives, relax to the last two,
  // then restore the full compatible pool so the player always gets three choices.
  let eligibleCandidates = candidates.filter((action) => !lastThree.has(action.key));
  if (eligibleCandidates.length < 3) eligibleCandidates = candidates.filter((action) => !lastTwo.has(action.key));
  if (eligibleCandidates.length < 3) eligibleCandidates = candidates;
  const selected: ProceduralAction[] = [];
  const remaining = [...eligibleCandidates];

  // Skill fit is deliberately nonlinear: a player's strongest attributes should
  // influence which actions appear, without making weaker attributes disappear.
  const chooseWeightedAction = (pool: ProceduralAction[]): ProceduralAction => {
    const weighted = pool.map((action) => {
      const lastIndex = recentKeys.lastIndexOf(action.key);
      const recencyPenalty = lastIndex === -1
        ? 1
        : recentKeys.length - 1 - lastIndex < 3
          ? 0.08
          : recentKeys.length - 1 - lastIndex < 6
            ? 0.32
            : 0.68;
      const frequency = recentKeys.filter((key) => key === action.key).length;
      const repetitionPenalty = 1 / (1 + frequency * 0.9);
      const normalizedAttribute = clamp(career.stats[action.statKey], 0, 100) / 100;
      const attributeFit = 0.7 + Math.pow(normalizedAttribute, 1.7) * 0.95;
      let contextFit = 1;
      // Give the player's learned PES-style specialties a visible opportunity
      // to appear when a compatible and context-valid action exists.
      if (getMatchingSpecialSkillId(career.specialSkills, action.key, {
        opponentGoalDistanceMeters: signals.opponentGoalDistanceMeters,
        lane: signals.lane,
      })) contextFit *= 2.25;
      if (signals.scoreState === 'TRAILING' && signals.isLate && ['finish', 'long-shot', 'dribble', 'through-pass', 'through-ball'].includes(action.key)) contextFit *= 1.32;
      if (signals.scoreState === 'LEADING' && signals.isLate && ['hold-up', 'clearance', 'block', 'intercept', 'switch-play'].includes(action.key)) contextFit *= 1.28;
      if (signals.energy < 35 && action.riskLevel === 'SEGURA') contextFit *= 1.22;
      if (signals.energy < 28 && action.riskLevel === 'OUSADA') contextFit *= 0.68;
      if (signals.ownMomentum > 24 && ['finish', 'dribble', 'through-pass', 'cross'].includes(action.key)) contextFit *= 1.12;
      if (signals.ownMomentum < -24 && ['intercept', 'tackle', 'block', 'clearance', 'press'].includes(action.key)) contextFit *= 1.18;
      return { item: action, weight: Math.max(0.015, recencyPenalty * repetitionPenalty * attributeFit * contextFit) };
    });
    return weightedPick(weighted, rng);
  };

  const removeSelected = (choice: ProceduralAction) => {
    selected.push(choice);
    const index = remaining.findIndex((candidate) => candidate.key === choice.key);
    if (index >= 0) remaining.splice(index, 1);
  };

  // Always try to include an action tied to the player's strongest available
  // primary pillar. Technical/Tactical can still appear when the football action
  // genuinely calls for them, but they do not define the identity of the menu.
  const primaryKeys: Array<keyof PlayerStats> = ['attacking', 'creativity', 'defending'];
  const primaryCandidates = eligibleCandidates.filter((action) => primaryKeys.includes(action.statKey));
  const signaturePool = primaryCandidates.length > 0 ? primaryCandidates : eligibleCandidates;
  const bestAvailableStat = Math.max(...signaturePool.map((action) => career.stats[action.statKey]));
  const signatureActions = signaturePool.filter(
    (action) => career.stats[action.statKey] >= bestAvailableStat - 1
  );
  if (signatureActions.length > 0) {
    const freshSignature = signatureActions.filter((candidate) =>
      !selected.some((chosen) => getActionApproach(chosen.key) === getActionApproach(candidate.key))
    );
    removeSelected(chooseWeightedAction(freshSignature.length > 0 ? freshSignature : signatureActions));
  }

  // Preserve a range of football decisions in the same menu whenever the
  // situation offers them: one bold, one balanced and one safe approach.
  const riskOrder: NonNullable<DecisionOption['riskLevel']>[] = ['OUSADA', 'EQUILIBRADA', 'SEGURA'];
  for (const riskLevel of riskOrder) {
    if (selected.length >= 3 || selected.some((action) => action.riskLevel === riskLevel)) continue;
    const matching = remaining.filter((action) => action.riskLevel === riskLevel);
    if (matching.length === 0) continue;
    const freshApproaches = matching.filter((candidate) =>
      !selected.some((chosen) => getActionApproach(chosen.key) === getActionApproach(candidate.key))
    );
    const unusedAttributes = freshApproaches.filter((candidate) =>
      !selected.some((chosen) => chosen.statKey === candidate.statKey)
    );
    removeSelected(chooseWeightedAction(
      unusedAttributes.length > 0 ? unusedAttributes : freshApproaches.length > 0 ? freshApproaches : matching
    ));
  }

  while (selected.length < 3 && remaining.length > 0) {
    const freshApproaches = remaining.filter((candidate) =>
      !selected.some((chosen) => getActionApproach(chosen.key) === getActionApproach(candidate.key))
    );
    const approachPool = freshApproaches.length > 0 ? freshApproaches : remaining;
    const unusedAttributes = approachPool.filter((candidate) =>
      !selected.some((chosen) => chosen.statKey === candidate.statKey)
    );
    removeSelected(chooseWeightedAction(unusedAttributes.length > 0 ? unusedAttributes : approachPool));
  }

  // If at least one currently eligible action matches a learned specialty,
  // guarantee one such option in the menu. Keep the risk mix whenever the
  // matching action shares a risk level with an existing option.
  // Prefer fresh actions so specialties do not defeat the match engine's
  // anti-repetition system. When at least one fresh action can use a learned
  // specialty, guarantee it in the menu.
  const compatibleSkillActions = eligibleCandidates.filter((action) => getMatchingSpecialSkillId(
    career.specialSkills,
    action.key,
    { opponentGoalDistanceMeters: signals.opponentGoalDistanceMeters, lane: signals.lane },
  ));
  const selectedHasSkill = selected.some((action) => getMatchingSpecialSkillId(
    career.specialSkills,
    action.key,
    { opponentGoalDistanceMeters: signals.opponentGoalDistanceMeters, lane: signals.lane },
  ));
  if (compatibleSkillActions.length > 0 && !selectedHasSkill) {
    const chosenSkillAction = chooseWeightedAction(compatibleSkillActions);
    const sameRiskIndex = selected.findIndex((action) => action.riskLevel === chosenSkillAction.riskLevel);
    const replacementIndex = sameRiskIndex >= 0 ? sameRiskIndex : selected.length - 1;
    selected[replacementIndex] = chosenSkillAction;
  }

  return selected;
}

function getDynamicActionCopy(
  action: ProceduralAction,
  family: SituationBlueprint,
  signals: MatchSignals,
  rng: () => number,
  reservedLabels: Set<string>
): { label: string; detail: string } {
  const language = ACTION_LANGUAGE[action.key];
  let label = '';
  if (family.key === 'AERIAL_CONTEST' && action.key === 'intercept') {
    const aerialInterceptionLabels = [
      'Atacar a trajetória da bola no ar',
      'Chegar primeiro à bola em voo',
      'Intervir antes do primeiro contato',
    ];
    label = shuffleWithRng(aerialInterceptionLabels, rng)
      .find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label && action.key === 'attack-space') {
    const choices = signals.zone === 'DEFENSIVE'
      ? ['Atacar a profundidade após a saída', 'Alongar o campo pelo corredor livre', 'Dar profundidade enquanto a equipe sai']
      : signals.zone === 'MIDDLE'
        ? ['Atacar o espaço entre meio e defesa', 'Correr no intervalo entre as linhas', 'Atacar o corredor nas costas do volante']
        : ['Desmarcar-se no intervalo entre os zagueiros', 'Atacar as costas da última linha', 'Atacar o espaço no lado cego do zagueiro'];
    label = shuffleWithRng(choices, rng).find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label && action.key === 'offer-support') {
    const choices = signals.playerDistanceToBallMeters > 22
      ? ['Deslocar-se em diagonal para ser opção intermediária', 'Aproximar-se pelo corredor livre para conectar a saída', 'Oferecer apoio por dentro, sem encurtar até a bola']
      : signals.playerDistanceToBallMeters <= 14
        ? ['Dar uma opção curta ao companheiro', 'Aproximar-se para receber de frente', 'Apoiar por dentro para uma tabela curta']
        : ['Oferecer apoio em diagonal', 'Aproximar-se para conectar a jogada', 'Dar uma linha de passe entre os setores'];
    label = shuffleWithRng(choices, rng).find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label && action.key === 'create-lane') {
    const choices = signals.nearestOpponentDistanceMeters <= 6
      ? ['Arrastar o marcador para abrir o corredor', 'Fixar o defensor e liberar o passe por dentro', 'Deslocar-se para tirar um marcador da linha']
      : signals.zone === 'DEFENSIVE'
        ? ['Abrir uma linha de saída pelo lado oposto', 'Afastar a marcação do corredor de construção', 'Manter a última linha ocupada e liberar a saída']
        : ['Abrir um corredor para a progressão', 'Deslocar-se para liberar o passe por dentro', 'Manter o defensor ocupado e abrir espaço ao lado'];
    label = shuffleWithRng(choices, rng).find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label && action.key === 'protect-shape') {
    const choices = ['Manter a cobertura atrás da jogada', 'Proteger o espaço central durante a saída', 'Ajustar a linha para prevenir a perda da posse'];
    label = shuffleWithRng(choices, rng).find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label && language) {
    const targets = language.targets[signals.zone].filter((target) => {
      // A low ball across the six-yard area is only a realistic target from
      // close to the box. From 25–35m, an early delivery should target space,
      // the penalty spot or the far post instead.
      if (action.key === 'cross' && /rasteira/i.test(target) && signals.opponentGoalDistanceMeters > 22) {
        return false;
      }
      return true;
    });
    // Crosses use different grammar for a low delivery and an aerial ball. This
    // prevents contradictions such as "levantar a bola rasteira".
    const generatedCandidates = shuffleWithRng(
      action.key === 'cross'
        ? targets.flatMap((target) => {
            const templates = /rasteira/i.test(target)
              ? ['Cruzar {target}', 'Colocar {target}', 'Enviar {target}']
              : ['Levantar {target}', 'Alçar {target}', 'Cruzar {target}', 'Direcionar {target}'];
            return templates.map((template) => template.replace('{target}', target));
          })
        : language.templates.flatMap((template) => targets.map((target) => template.replace('{target}', target))),
      rng
    );
    label = generatedCandidates.find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? '';
  }
  if (!label) {
    const candidates = shuffleWithRng(action.labels, rng);
    label = candidates.find((candidate) => !reservedLabels.has(candidate.toLocaleLowerCase('pt-BR'))) ?? candidates[0] ?? action.labels[0];
  }
  reservedLabels.add(label.toLocaleLowerCase('pt-BR'));

  // The scene paragraph already carries score, momentum and opponent behavior.
  // Choice details therefore explain the football action itself, not repeat the same cue.
  const offBallDetails: Partial<Record<string, string[]>> = {
    'attack-space': signals.zone === 'DEFENSIVE'
      ? [
          'Alongue o campo em uma corrida diagonal e permaneça como opção adiantada; espere o portador superar a primeira pressão antes de acelerar.',
          'Ataque o espaço à frente da equipe para oferecer uma saída vertical, sem correr para a mesma faixa do companheiro.',
        ]
      : signals.zone === 'MIDDLE'
        ? [
            'Entre no intervalo entre o meio e a defesa para receber depois que o portador avançar.',
            'Mude o ritmo no momento em que o companheiro puder levantar a cabeça e jogar à frente.',
          ]
        : [
            'Ataque o lado cego do zagueiro quando o portador estiver em condição de executar o passe.',
            'Faça a ruptura no intervalo entre os defensores, cuidando para não partir antes do passe.',
          ],
    'offer-support': signals.playerDistanceToBallMeters > 22
      ? [
          'A bola está longe para uma tabela curta: aproxime-se em diagonal até uma faixa intermediária e ofereça uma linha de progressão.',
          'Desloque-se alguns metros em direção ao corredor de saída, sem correr diretamente até o portador nem ocupar sua faixa.',
        ]
      : signals.playerDistanceToBallMeters <= 14
        ? [
            'Aproxime-se do portador em um ângulo que permita receber de frente ou devolver de primeira.',
            'Ofereça uma linha de passe curta, mantendo espaço suficiente para o companheiro continuar a jogada.',
          ]
        : [
            'Ajuste a posição em diagonal para encurtar a ligação entre a bola e o próximo setor.',
            'Ofereça apoio a uma distância que permita receber e progredir sem atrair a marcação para o portador.',
          ],
    'create-lane': signals.nearestOpponentDistanceMeters <= 6
      ? [
          'Afaste-se do corredor que o portador pretende usar; se o marcador acompanhar seu movimento, o espaço pode abrir para um companheiro.',
          'Mude de faixa para tentar deslocar o defensor e liberar a linha de progressão por dentro.',
        ]
      : signals.zone === 'DEFENSIVE'
        ? [
            'Mantenha-se em uma faixa diferente da saída curta para afastar a marcação e liberar o primeiro passe.',
            'Ocupe uma posição adiantada e preserve o corredor de construção para que o portador consiga sair da pressão.',
          ]
        : [
            'Mude de corredor para afastar um defensor da zona da bola e liberar a progressão de um companheiro.',
            'Ocupe uma faixa que mantenha a defesa preocupada sem aproximar outro marcador do portador.',
          ],
  };

  const aerialDetails: Partial<Record<string, string[]>> = {
    'aerial-attack': [
      'Leia a trajetória, ganhe a frente do marcador e direcione o primeiro contato para a zona de ataque.',
      'Use o movimento do corpo para chegar antes à bola e dar vantagem ao próximo lance.',
    ],
    aerial: [
      'Antecipe o ponto de queda e use o corpo para chegar à bola primeiro.',
      'O tempo do salto importa tanto quanto a impulsão; tente direcionar o contato.',
    ],
    intercept: [
      'Leia a trajetória da bola no ar e entre na disputa antes do adversário.',
      'Ajuste a posição pelo caminho da bola, não apenas pelo movimento do marcador.',
    ],
    'second-ball': [
      'Leia a queda depois do primeiro contato e direcione a sobra para um companheiro.',
      'Use o primeiro toque para transformar a disputa em uma posse organizada.',
    ],
    clearance: [
      'Se a bola cair perto da área, afaste-a para longe da zona de perigo.',
      'Priorize um contato seguro e evite devolver a bola para o centro.',
    ],
  };
  const contextualDetails = offBallDetails[action.key] ??
    (family.key === 'AERIAL_CONTEST' ? aerialDetails[action.key] : undefined);
  const detail = pickRandom(contextualDetails?.length ? contextualDetails : action.details, rng);
  return { label, detail };
}

function buildOption(
  action: ProceduralAction,
  family: SituationBlueprint,
  index: number,
  nonce: number,
  signals: MatchSignals,
  career: CareerState,
  rng: () => number,
  reservedLabels: Set<string>
): DecisionOption {
  const staminaAdjustment = getLateMatchStaminaModifier(career.stats.stamina, signals.minute);
  const statValue = clamp(career.stats[action.statKey] + staminaAdjustment, 1, 100);

  // 2D6 checks now account for both the action's risk and the player's actual
  // attribute. Previously, requiredRoll depended almost entirely on risk, so a
  // 75 ATT player could face a 28% shot while a 62 CRE player received 97% for
  // a routine pass. A 60-point attribute is the neutral reference: every 20
  // points above it lowers the required roll by one, and every 20 below raises it.
  // The narrower bands keep ordinary high-reward actions demanding without
  // making Attack/Technical checks systematically harsher than other pillars.
  const baseRollByRisk = {
    SEGURA: 4,
    EQUILIBRADA: 6,
    OUSADA: 7,
  } satisfies Record<NonNullable<DecisionOption['riskLevel']>, number>;
  const rollRangeByRisk = {
    SEGURA: [3, 5],
    EQUILIBRADA: [5, 7],
    OUSADA: [6, 8],
  } satisfies Record<NonNullable<DecisionOption['riskLevel']>, [number, number]>;

  const skillAdjustment = clamp(Math.round((60 - statValue) / 20), -2, 2);
  const actionAdjustment = action.difficultyShift >= 3 ? 1 : action.difficultyShift <= -3 ? -1 : 0;
  const opponentAdjustment = signals.strengthDifference <= -8 ? 1 : signals.strengthDifference >= 8 ? -1 : 0;
  const fatigueAdjustment = signals.energy < 40 ? 1 : signals.energy >= 82 ? -1 : 0;
  const momentumAdjustment = signals.ownMomentum > 28 ? -1 : signals.ownMomentum < -28 ? 1 : 0;
  const archetypeAdjustment = career.archetype === 'COPEIRO' && signals.isClutch ? -1 : 0;
  const contextAdjustment = clamp(
    opponentAdjustment + fatigueAdjustment + momentumAdjustment + archetypeAdjustment,
    -1,
    1
  );
  const positionalAdjustment = family.key === 'AERIAL_CONTEST' &&
    signals.playerDistanceToBallMeters > 11 ? 1 : 0;
  const offBallMovement = ['attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward'].includes(action.key);
  const longRunAdjustment = offBallMovement &&
    ['attack-space', 'offer-support'].includes(action.key) &&
    signals.playerDistanceToBallMeters > 22 ? 1 : 0;
  const markingPressureAdjustment = ['attack-space', 'offer-support', 'create-lane'].includes(action.key)
    ? signals.nearestOpponentDistanceMeters <= 6 ? 1 : 0
    : 0;
  const openSpaceAdjustment = action.key === 'attack-space' && signals.nearestOpponentDistanceMeters >= 11 ? -1 : 0;
  const spatialAdjustment = clamp(longRunAdjustment + markingPressureAdjustment + openSpaceAdjustment, -1, 2);
  // Classic PES-inspired matchday condition and collective familiarity are
  // deliberately small modifiers: they influence execution, never attributes.
  const conditionAdjustment = -signals.conditionRollBonus;
  const teamworkAction = [
    'through-pass', 'cross', 'lay-off', 'wall-pass', 'switch-play',
    'build-from-back', 'attack-space', 'offer-support', 'create-lane',
    'protect-shape', 'step-forward',
  ].includes(action.key);
  const chemistryAdjustment = teamworkAction
    ? signals.teamChemistry >= 82 ? -1 : signals.teamChemistry <= 28 ? 1 : 0
    : 0;
  const classicAdjustment = clamp(conditionAdjustment + chemistryAdjustment, -2, 2);
  const matchingSpecialSkillId = getMatchingSpecialSkillId(career.specialSkills, action.key, {
    opponentGoalDistanceMeters: signals.opponentGoalDistanceMeters,
    lane: signals.lane,
  });
  const liveVariance = randInt(-1, 1, rng);
  // Scoring actions do not receive a hidden probability discount. A shot may
  // produce a decisive reward, so it must respect the same risk band as any
  // other OUSADA action; the 2D6 roll, not a special-case modifier, decides it.
  const [minimumRoll, maximumRoll] = rollRangeByRisk[action.riskLevel];
  const requiredRollBeforeSpecialSkill = clamp(
    baseRollByRisk[action.riskLevel] + skillAdjustment + actionAdjustment + contextAdjustment + positionalAdjustment + spatialAdjustment + classicAdjustment + liveVariance,
    minimumRoll,
    maximumRoll
  );
  const requiredRoll = clamp(
    baseRollByRisk[action.riskLevel] + skillAdjustment + actionAdjustment + contextAdjustment + positionalAdjustment + spatialAdjustment + classicAdjustment + (matchingSpecialSkillId ? -1 : 0) + liveVariance,
    minimumRoll,
    maximumRoll
  );
  // Keep the matching specialty on the option even when the target is already
  // at the risk-band floor. The UI can then explain whether it changed the roll.
  const specialSkillTargetReduction = Math.max(0, requiredRollBeforeSpecialSkill - requiredRoll);
  const targetValue = statValue + requiredRoll;
  const xpVariation = randInt(-2, 4, rng);
  const copy = getDynamicActionCopy(action, family, signals, rng, reservedLabels);

  const successRate = calculate2d6SuccessRate(requiredRoll);
  const difficultyLabel = successRate >= 83
    ? 'Execução favorável'
    : successRate >= 72
      ? 'Execução acessível'
      : successRate >= 58
        ? 'Execução disputada'
        : successRate >= 42
          ? 'Execução difícil'
          : 'Execução muito difícil';

  return {
    id: `proc-${signals.minute}-${action.key}-${nonce}-${index}`,
    actionKey: action.key,
    label: copy.label,
    detail: copy.detail,
    statKey: action.statKey,
    statValue,
    targetValue,
    requiredRoll,
    successRate,
    difficultyLabel,
    rewardType: action.rewardType,
    outcomeTag: action.outcomeTag,
    riskLevel: action.riskLevel,
    xpGain: Math.max(12, Math.round(action.xp * 0.55) + xpVariation),
    ...(matchingSpecialSkillId ? { specialSkillId: matchingSpecialSkillId, specialSkillTargetReduction } : {}),
  };
}

/**
 * Filters choices against the football picture, not just the scenario label.
 * A turnover deep in the team's own half should create build-out choices, not a
 * speculative shot or a tackle against an opponent who has already lost the ball.
 */
const OFF_BALL_ACTION_KEYS = new Set([
  'attack-space', 'offer-support', 'create-lane', 'protect-shape', 'step-forward',
]);
const ON_BALL_ACTION_KEYS = new Set([
  'finish', 'dribble', 'through-pass', 'cross', 'hold-up', 'carry', 'switch-play',
  'build-from-back', 'long-shot', 'lay-off', 'wall-pass',
]);
const IMMEDIATE_CONTEST_ACTION_KEYS = new Set([
  'press', 'intercept', 'tackle', 'block', 'clearance',
]);
const LOOSE_BALL_ACTION_KEYS = new Set([
  'aerial-attack', 'aerial', 'second-ball', 'intercept', 'clearance', 'press', 'tackle',
]);
const IMMEDIATE_CONTEST_RADIUS_METERS = 13;
// Separate a close-range finish from a shot taken well outside the box.
// Distances are measured from the opponent goal line on a 105m pitch.
const CLOSE_FINISH_MAX_GOAL_DISTANCE_METERS = 24;
const LONG_SHOT_MIN_GOAL_DISTANCE_METERS = 24;
const LONG_SHOT_MAX_GOAL_DISTANCE_METERS = 34;

function isActionCompatibleWithLiveState(
  action: ProceduralAction,
  family: SituationBlueprint,
  signals: MatchSignals
): boolean {
  const playerHasBall = signals.ballControlState === 'PLAYER';
  const teammateHasBall = signals.ballControlState === 'TEAMMATE';
  const opponentHasBall = signals.ballControlState === 'OPPONENT';
  const ballIsLoose = signals.ballControlState === 'LOOSE';

  if (signals.position !== 'GOL') {
    // Proximity is not possession. Passing, carrying, dribbling and shooting
    // are only available when the controlled player is the explicit carrier.
    if (playerHasBall && !ON_BALL_ACTION_KEYS.has(action.key)) return false;
    if (teammateHasBall && !OFF_BALL_ACTION_KEYS.has(action.key)) return false;
    if (opponentHasBall && !(OFF_BALL_ACTION_KEYS.has(action.key) || IMMEDIATE_CONTEST_ACTION_KEYS.has(action.key))) return false;
    if (ballIsLoose) {
      if (signals.playerDistanceToBallMeters <= IMMEDIATE_CONTEST_RADIUS_METERS) {
        if (!LOOSE_BALL_ACTION_KEYS.has(action.key)) return false;
      } else if (!OFF_BALL_ACTION_KEYS.has(action.key)) {
        return false;
      }
    }
    if (teammateHasBall && IMMEDIATE_CONTEST_ACTION_KEYS.has(action.key)) return false;
    if (signals.playerDistanceToBallMeters > IMMEDIATE_CONTEST_RADIUS_METERS &&
        IMMEDIATE_CONTEST_ACTION_KEYS.has(action.key)) return false;
  }

  // Apply field-geometry checks before family-specific returns, so a transition
  // cannot bypass the same shot/cross rules used by final-third situations.
  if (action.key === 'finish' && !(
    signals.zone === 'ATTACKING' &&
    signals.opponentGoalDistanceMeters <= CLOSE_FINISH_MAX_GOAL_DISTANCE_METERS
  )) return false;
  if (action.key === 'long-shot' && !(
    signals.zone === 'ATTACKING' &&
    signals.opponentGoalDistanceMeters >= LONG_SHOT_MIN_GOAL_DISTANCE_METERS &&
    signals.opponentGoalDistanceMeters <= LONG_SHOT_MAX_GOAL_DISTANCE_METERS
  )) return false;
  if (action.key === 'cross' && !(
    signals.zone === 'ATTACKING' &&
    signals.lane !== 'CENTRE' &&
    signals.opponentGoalDistanceMeters <= LONG_SHOT_MAX_GOAL_DISTANCE_METERS
  )) return false;

  if (family.key === 'TRANSITION') {
    if (signals.position !== 'GOL' && signals.ballControlState !== 'PLAYER') {
      return OFF_BALL_ACTION_KEYS.has(action.key);
    }
    const allowedByZone: Record<FieldZone, Set<string>> = {
      DEFENSIVE: new Set(['dribble', 'through-pass', 'hold-up', 'lay-off', 'carry', 'switch-play', 'build-from-back']),
      MIDDLE: new Set(['dribble', 'through-pass', 'hold-up', 'lay-off', 'wall-pass', 'carry', 'switch-play', 'build-from-back']),
      ATTACKING: new Set(['finish', 'dribble', 'through-pass', 'cross', 'hold-up', 'lay-off', 'wall-pass', 'carry', 'switch-play']),
    };
    return allowedByZone[signals.zone].has(action.key);
  }

  if (family.key === 'AERIAL_CONTEST') {
    if (signals.playerDistanceToBallMeters > IMMEDIATE_CONTEST_RADIUS_METERS) return false;
    if (action.key === 'clearance' && signals.zone !== 'DEFENSIVE') return false;
    if (action.key === 'aerial-attack' && signals.zone === 'DEFENSIVE') return false;
    if (action.key === 'intercept' && signals.zone === 'ATTACKING') return false;
    return ['aerial-attack', 'aerial', 'second-ball', 'intercept', 'clearance'].includes(action.key);
  }

  // The broad "attacking third" starts too far from goal to justify every kind
  // of shot; geometry was checked above before any family-specific early returns.
  if (action.key === 'clearance' && signals.zone !== 'DEFENSIVE') return false;
  if (action.key === 'block' && signals.zone !== 'DEFENSIVE') return false;
  if (action.key === 'build-from-back' && signals.zone === 'ATTACKING') return false;

  // An opponent-controlled ball permits pressure/positioning, never a personal
  // shot or pass. The player may still stay available as an outlet for a regain.
  if (opponentHasBall && ON_BALL_ACTION_KEYS.has(action.key)) return false;
  return true;
}

/**
 * Creates a deterministic random stream for the text/options of one live decision.
 * It is intentionally derived from the visible match state rather than the match
 * simulator's RNG, so changing narrative wording never shifts later match events.
 */
export function createProceduralDecisionRng(
  career: CareerState,
  match: LiveMatchState,
  minute: number
): () => number {
  const seedSource = [
    match.fixtureId,
    career.season,
    career.careerMatches,
    minute,
    match.homeClubId,
    match.awayClubId,
    match.homeGoals,
    match.awayGoals,
    Math.round(match.ballX),
    Math.round(match.ballY),
    Math.round(match.homePossession),
    Math.round(career.energy),
    career.stats.stamina,
    career.position,
    career.archetype,
    career.stats.attacking,
    career.stats.creativity,
    career.stats.defending,
    career.stats.technical,
    career.stats.tactical,
    (match.recentScenarioLabels ?? []).slice(-3).join(','),
    (match.events ?? []).slice(-3).map((event) => `${event.minute}:${event.type}:${event.team}`).join(','),
  ].join('|');
  let state = 2166136261;
  for (let index = 0; index < seedSource.length; index += 1) {
    state ^= seedSource.charCodeAt(index);
    state = Math.imul(state, 16777619);
  }
  state >>>= 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Produces a match event synchronously from the current game state.
 * No network request, AI service, API key or server route is involved.
 */
export function buildProceduralDecisionMoment(
  minute: number,
  career: CareerState,
  match: LiveMatchState,
  rng: () => number = cryptoRandom
): DecisionMoment {
  const baseSignals = buildSignals(minute, career, match, rng);
  const recentLabels = match.recentScenarioLabels ?? [];
  const familyEntries = SITUATIONS
    .map((family) => ({ item: family, weight: familyWeight(family, baseSignals, recentLabels) }))
    .filter((entry) => entry.weight > 0);
  const chosenFamily = weightedPick(familyEntries, rng);
  const ballControlState = resolveBallControlState(chosenFamily, baseSignals);
  const signals: MatchSignals = {
    ...baseSignals,
    ballControlState,
    // Once the controlled player is selected as carrier, they are physically
    // at the ball; use that same geometry for pressure and execution checks.
    playerDistanceToBallMeters: ballControlState === 'PLAYER' ? 0 : baseSignals.playerDistanceToBallMeters,
    nearestOpponentDistanceMeters: ballControlState === 'PLAYER'
      ? getNearestOpponentDistanceFromPointMeters(
          { x: match.ballX, y: match.ballY }, match.playerIsHome, match.ballX, match.ballY, minute
        )
      : baseSignals.nearestOpponentDistanceMeters,
  };
  const narrative = buildNarrative(chosenFamily, signals, career.stats, rng);
  const actionPool = chosenFamily.actionKeys
    .map((key) => ACTIONS.find((action) => action.key === key))
    .filter((action): action is ProceduralAction => action !== undefined &&
      action.positions.includes(career.position) &&
      action.situations.includes(chosenFamily.key) &&
      isActionCompatibleWithLiveState(action, chosenFamily, signals));
  const uniqueActions = new Map<string, ProceduralAction>();
  actionPool.forEach((action) => uniqueActions.set(action.key, action));
  const selectedActions = selectDiverseActions(Array.from(uniqueActions.values()), match, career, signals, rng);
  const nonce = randInt(1000, 9999, rng);
  const recentOptionLabels = new Set([
    ...(career.recentChoiceLabels ?? []),
    ...(match.recentChoiceLabels ?? []),
    ...(match.tacticalLog ?? []).slice(-12).map((entry) => entry.actionLabel),
  ].slice(-36).map((label) => label.toLocaleLowerCase('pt-BR')));
  const options = selectedActions.map((action, index) => buildOption(action, chosenFamily, index, nonce, signals, career, rng, recentOptionLabels));

  return {
    id: `procedural-${signals.minute}-${nonce}`,
    ballControlState,
    minute: signals.minute,
    scenarioLabel: narrative.label,
    title: narrative.title,
    context: narrative.context,
    options,
  };
}


/**
 * Turns the actual match timeline and resolved tactical choices into a career chapter.
 * The chapter is a readable sports narrative; the underlying match log remains untouched.
 * This runs locally: it never calls Gemini, a server route or an external service.
 */
export function buildProceduralCareerChapter(
  career: CareerState,
  match: LiveMatchState,
  previousLore: CareerLore,
  milestoneName?: string,
  rng: () => number = cryptoRandom
): CareerLore {
  const ownClub = getClubById(career.clubId);
  const opponentId = match.playerIsHome ? match.awayClubId : match.homeClubId;
  const opponent = getClubById(opponentId);
  const ownGoals = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const opponentGoals = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const result = ownGoals > opponentGoals ? 'vitória' : ownGoals < opponentGoals ? 'derrota' : 'empate';
  const score = `${ownGoals} a ${opponentGoals}`;
  const decisions = [...(match.tacticalLog ?? [])].sort((a, b) => a.minute - b.minute);
  const contributions = [
    match.playerGoals > 0 ? `${match.playerGoals} gol${match.playerGoals > 1 ? 's' : ''}` : '',
    match.playerAssists > 0 ? `${match.playerAssists} assistência${match.playerAssists > 1 ? 's' : ''}` : '',
  ].filter(Boolean);

  const cleanSentence = (value: string): string => value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '');
  const lowerInitial = (value: string): string => value.length > 0
    ? value.charAt(0).toLocaleLowerCase('pt-BR') + value.slice(1)
    : value;
  const displayName = (value: string): string => {
    const trimmed = value.trim();
    if (!trimmed) return trimmed;
    if (trimmed === trimmed.toLocaleUpperCase('pt-BR')) {
      return trimmed.toLocaleLowerCase('pt-BR').replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase('pt-BR'));
    }
    return trimmed.charAt(0).toLocaleUpperCase('pt-BR') + trimmed.slice(1);
  };
  const playerName = displayName(career.playerName);
  const joinPortuguese = (items: string[]): string => {
    if (items.length < 2) return items[0] ?? '';
    if (items.length === 2) return `${items[0]} e ${items[1]}`;
    return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
  };
  const toPastTense = (value: string): string => value
    .replace(/\bvence\b/gi, 'venceu')
    .replace(/\bajuda\b/gi, 'ajudou')
    .replace(/\bmantém\b/gi, 'manteve')
    .replace(/\bganha\b/gi, 'ganhou')
    .replace(/\bconsegue\b/gi, 'conseguiu')
    .replace(/\brecupera\b/gi, 'recuperou')
    .replace(/\bafasta\b/gi, 'afastou')
    .replace(/\bintercepta\b/gi, 'interceptou')
    .replace(/\bdesarma\b/gi, 'desarmou')
    .replace(/\bbloqueia\b/gi, 'bloqueou')
    .replace(/\bfinaliza(?=\s|$|[,.!?;:])/gi, 'finalizou')
    .replace(/\bcruza\b/gi, 'cruzou')
    .replace(/\bacerta\b/gi, 'acertou')
    .replace(/\bcria\b/gi, 'criou')
    .replace(/\bimpede\b/gi, 'impediu')
    .replace(/\bfecha\b/gi, 'fechou')
    .replace(/\bencontra\b/gi, 'encontrou')
    .replace(/\bentra\b/gi, 'entrou')
    .replace(/\bdeixa\b/gi, 'deixou')
    .replace(/\bchega\b/gi, 'chegou')
    .replace(/\bdribla\b/gi, 'driblou')
    .replace(/\bsupera\b/gi, 'superou')
    .replace(/\bdefende\b/gi, 'defendeu')
    .replace(/\bespalma\b/gi, 'espalmou')
    .replace(/\bbate\b/gi, 'bateu')
    .replace(/\bperde\b/gi, 'perdeu')
    .replace(/\bmantem\b/gi, 'manteve')
    .replace(/\bfaz\b/gi, 'fez');
  const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const goalEvents = match.events.filter((event) => event.type === 'GOAL').sort((a, b) => a.minute - b.minute);
  const goalScorer = (value: string): string | undefined => {
    const found = value.match(/(?:GOL|GOLAÇO) DE ([^!\n.]+)/i);
    const name = found?.[1]?.replace(/\s+ aos? \d+'?$/i, '').trim();
    return name ? displayName(name) : undefined;
  };
  const clubForGoalEvent = (event: LiveMatchState['events'][number]): string => {
    const ownSide = match.playerIsHome ? 'HOME' : 'AWAY';
    return event.team === ownSide ? ownClub.name : opponent.name;
  };
  const getDecisionDetail = (entry: NonNullable<LiveMatchState['tacticalLog']>[number]): string => {
    // Live attribute-voice commentary is for the in-match moment. The career
    // chapter already describes the chosen action and should not repeat its inner monologue.
    if (/^(?:INSTINTO|VISÃO|LEITURA DEFENSIVA|TÉCNICA|LEITURA DE JOGO)\s+—\s*/i.test(entry.eventText || '')) return '';
    // The live prompt's context is deliberately excluded: it contains transient
    // tactical observations, duplicated clock text and broadcast-style filler.
    const eventDetail = (entry.eventText || '')
      .replace(/^AÇÃO BEM EXECUTADA!\s*/i, '')
      .replace(/^(?:INSTINTO|VISÃO|LEITURA DEFENSIVA|TÉCNICA|LEITURA DE JOGO)\s+—\s*/i, '')
      .replace(/^O relato confirma o sucesso da ação:\s*/i, '')
      .replace(/^O relato mostra que a tentativa não atingiu o objetivo:\s*/i, '')
      .replace(/^QUASE!\s*/i, '')
      .replace(/\s+Quase!.*$/i, '')
      .trim();
    const firstFact = eventDetail.split(/(?<=\.)\s+/)[0] || eventDetail;
    const withoutPlayer = firstFact.replace(new RegExp(`^${escapeRegExp(career.playerName)}\\s+`, 'i'), '');
    return cleanSentence(withoutPlayer);
  };
  const cleanActionLabel = (value: string): string => lowerInitial(cleanSentence(value
    .replace(/\bsem entregar a posse(?: pelo centro)?$/i, '')
    .replace(/\s+/g, ' ')));

  interface DecisionStoryMoment {
    entry: NonNullable<LiveMatchState['tacticalLog']>[number];
    scorer?: string;
    playerAssisted: boolean;
    goalEvent?: LiveMatchState['events'][number];
  }
  const getDecisionStoryMoment = (entry: NonNullable<LiveMatchState['tacticalLog']>[number]): DecisionStoryMoment | undefined => {
    if (entry.outcomeStatus !== 'SUCCESS') return undefined;
    const matchingGoal = goalEvents.find((event) => event.minute === entry.minute);
    const combinedText = [entry.eventText, matchingGoal?.text].filter(Boolean).join(' ');
    const containsGoal = Boolean(matchingGoal) || /\b(?:GOL|GOLAÇO|balançou as redes|marcou o gol)\b|a bola entrou no canto/i.test(combinedText);
    if (!containsGoal) return undefined;
    const assistPattern = new RegExp(`assist[eê]ncia\\s+(?:de|:)?\\s*${escapeRegExp(career.playerName)}\\b`, 'i');
    return {
      entry,
      scorer: goalScorer(combinedText),
      playerAssisted: assistPattern.test(combinedText),
      goalEvent: matchingGoal,
    };
  };

  const describeDecisiveMoment = (moment: DecisionStoryMoment): string => {
    const { entry, scorer, playerAssisted, goalEvent } = moment;
    const minute = `Aos ${entry.minute} minutos`;
    const teamName = goalEvent ? clubForGoalEvent(goalEvent) : ownClub.name;
    const ownSide = match.playerIsHome ? 'HOME' : 'AWAY';
    const onlyGoal = ownGoals + opponentGoals === 1 && (!goalEvent || goalEvent.team === ownSide);

    if (scorer && playerAssisted) {
      const scorerVerb = onlyGoal && result === 'vitória' ? 'marcou o único gol da partida' : `marcou para o ${teamName}`;
      return `${minute}, a movimentação de ${playerName} para ${cleanActionLabel(entry.actionLabel)} terminou em assistência para ${scorer}, que ${scorerVerb}.`;
    }
    if (playerAssisted) {
      return `${minute}, a participação de ${playerName} na jogada terminou em assistência para o gol do ${teamName}.`;
    }
    if (scorer) {
      return `${minute}, a jogada ligada à decisão de ${playerName} terminou com ${scorer} balançando as redes para o ${teamName}.`;
    }
    const detail = getDecisionDetail(entry);
    return `${minute}, a ação de ${playerName} para ${cleanActionLabel(entry.actionLabel)} terminou em gol para o ${teamName}${detail ? `. ${detail}.` : '.'}`;
  };

  const describeOtherDecision = (entry: NonNullable<LiveMatchState['tacticalLog']>[number]): string => {
    const minute = `aos ${entry.minute} minutos`;
    const action = cleanActionLabel(entry.actionLabel);
    const detail = getDecisionDetail(entry);
    const detailPast = detail ? lowerInitial(toPastTense(detail)) : '';

    if (entry.outcomeStatus === 'FAILURE') {
      return `${minute}, ${playerName} tentou ${action}, mas não conseguiu completar a ação${detailPast ? `; ${detailPast}` : ''}`;
    }
    if (entry.outcomeStatus === 'PARTIAL') {
      return `${minute}, ${playerName} avançou na tentativa de ${action}, mas o resultado ficou incompleto${detailPast ? `; ${detailPast}` : ''}`;
    }
    return `${minute}, ${playerName} conseguiu ${action}${detailPast ? `; ${detailPast}` : ''}`;
  };

  const competitionArticle = /^(?:Brasileirão|Campeonato|DFB-Pokal)/i.test(match.competitionName) ? 'do' : 'da';
  const competitionContext = match.stageLabel
    ? `${match.stageLabel.toLocaleLowerCase('pt-BR')} ${competitionArticle} ${match.competitionName}`
    : `${competitionArticle} ${match.competitionName}`;
  const resultVerb = result === 'vitória' ? 'venceu' : result === 'derrota' ? 'perdeu para' : 'empatou com';
  const resultPhrase = result === 'empate'
    ? `o ${ownClub.name} empatou com o ${opponent.name} em ${score}`
    : `o ${ownClub.name} ${resultVerb} o ${opponent.name} por ${score}`;
  const paragraphs: string[] = [
    `${match.stageLabel ? `Na ${competitionContext}` : `Em partida ${competitionContext}`}, ${resultPhrase}.`,
  ];
  if (match.competition === 'CONTINENTAL') {
    paragraphs.push(
      `A campanha na ${match.competitionName} tem peso próprio na temporada: cada resultado aproxima o ${ownClub.name} de uma conquista internacional e amplia a dimensão desta passagem de ${playerName} pelo clube.`,
    );
  } else if (match.competition === 'COPA') {
    paragraphs.push(
      `O mata-mata da ${match.competitionName} representa uma rota paralela de conquista, com cada fase aumentando a pressão por uma resposta decisiva.`,
    );
  }

  // Give goal-related decisions narrative priority: they are the match's key
  // turning points, while routine choices are grouped into a compact passage.
  const decisionMoments = decisions
    .map(getDecisionStoryMoment)
    .filter((moment): moment is DecisionStoryMoment => Boolean(moment));
  const pivotalMinutes = new Set(decisionMoments.map((moment) => moment.entry.minute));
  for (const moment of decisionMoments) {
    paragraphs.push(describeDecisiveMoment(moment));
  }

  const otherGoalDescriptions = goalEvents
    .filter((event) => !pivotalMinutes.has(event.minute))
    .map((event) => {
      const scorer = event.scorerName?.trim() || goalScorer(event.text);
      const teamName = clubForGoalEvent(event);
      return scorer
        ? `aos ${event.minute} minutos, ${scorer} marcou para o ${teamName}`
        : `aos ${event.minute} minutos, o ${teamName} marcou`;
    });
  if (otherGoalDescriptions.length === 1) {
    paragraphs.push(`O outro momento que alterou o placar veio ${otherGoalDescriptions[0]}.`);
  } else if (otherGoalDescriptions.length > 1) {
    paragraphs.push(`O placar também mudou em outros momentos: ${otherGoalDescriptions.join('; ')}.`);
  }

  const otherDecisions = decisions.filter((entry) => !pivotalMinutes.has(entry.minute));
  if (otherDecisions.length === 1) {
    const leadIn = decisionMoments.length > 0 ? 'Em outra intervenção' : 'Uma das intervenções da partida';
    paragraphs.push(`${leadIn}, ${describeOtherDecision(otherDecisions[0])}.`);
  } else if (otherDecisions.length > 1) {
    const decisionSegments = otherDecisions.map(describeOtherDecision);
    const leadIn = decisionMoments.length > 0
      ? `Além do lance de maior destaque, ${playerName} também participou de outras situações`
      : `Ao longo da partida, ${playerName} também participou de diferentes situações`;
    paragraphs.push(`${leadIn}: ${decisionSegments.join('; ')}.`);
  }

  const performanceStartIndex = paragraphs.length;
  if (match.minutesPlayed > 0) {
    const minutesDescription = match.playerSubstituted
      ? `${playerName} esteve em campo por ${match.minutesPlayed} minutos, até deixar o gramado na substituição.`
      : `${playerName} permaneceu em campo durante ${match.minutesPlayed} minutos.`;
    const performanceDetails = [
      ...contributions,
      Number.isFinite(match.playerRating) ? `nota ${match.playerRating.toFixed(1)}` : '',
    ].filter(Boolean);
    paragraphs.push(performanceDetails.length > 0
      ? `${minutesDescription} ${performanceDetails.length === 1 ? `Terminou a partida com ${performanceDetails[0]}.` : `Terminou com ${joinPortuguese(performanceDetails)}.`}`
      : minutesDescription);
  } else {
    paragraphs.push(`${playerName} não chegou a entrar em campo nesta partida.`);
  }

  if (match.playerSaves > 0) {
    paragraphs.push(`Debaixo das traves, também registrou ${match.playerSaves} defesa${match.playerSaves > 1 ? 's' : ''}.`);
  }
  if (match.isMotm) {
    paragraphs.push(`${playerName} ainda foi escolhido como melhor jogador em campo.`);
  }
  if (match.playerRedCard) {
    paragraphs.push(`A expulsão de ${playerName} encerrou sua participação antes do previsto e marcou o andamento da partida.`);
  }
  const careerImpactStartIndex = paragraphs.length;
  if (match.penaltiesResult) {
    const penaltyWinner = getClubById(match.penaltiesResult.winnerId);
    paragraphs.push(`A classificação foi definida nos pênaltis: ${match.penaltiesResult.homeScore} a ${match.penaltiesResult.awayScore}, com avanço do ${penaltyWinner.name}.`);
  }
  if (milestoneName) {
    paragraphs.push(`A partida também entrou na trajetória de ${playerName} por outro motivo: ${milestoneName}.`);
  }

  let titlePool: string[];
  if (milestoneName) {
    titlePool = [`${milestoneName}: um passo importante`, 'Um marco na trajetória', 'Uma partida para guardar'];
  } else if (match.playerGoals > 0) {
    titlePool = result === 'vitória'
      ? ['O gol que fez a diferença', 'A noite em que encontrou as redes', 'Uma vitória com sua assinatura']
      : ['Sua marca no placar', 'O gol em uma partida difícil', 'Uma participação que terminou em gol'];
  } else if (match.playerAssists > 0) {
    titlePool = result === 'vitória'
      ? ['A assistência que decidiu a noite', 'O passe que abriu caminho para a vitória', 'Participação direta no resultado']
      : ['O passe que mudou a partida', 'Uma assistência para registrar', 'A criação em meio ao resultado'];
  } else if (match.isMotm || match.playerRating >= 8.5) {
    titlePool = ['Uma atuação que ganhou destaque', 'Protagonismo em campo', 'Uma apresentação de referência'];
  } else if (result === 'vitória') {
    titlePool = ['Os três pontos construídos em campo', 'Uma vitória de equipe', 'Uma noite de resultado positivo'];
  } else if (result === 'derrota') {
    titlePool = ['Uma derrota para tirar lições', 'Uma resposta ainda por construir', 'Uma noite difícil na temporada'];
  } else {
    titlePool = ['Um ponto conquistado', 'O equilíbrio da partida', 'Uma partida sem definição'];
  }

  const previousTitle = previousLore.chapters[previousLore.chapters.length - 1]?.title;
  const uniqueTitlePool = titlePool.filter((title) => title !== previousTitle);
  const chapter: CareerLoreChapter = {
    id: `tactical-${career.id}-${career.careerMatches}-${match.fixtureId}`,
    season: career.season,
    age: career.age,
    title: pickRandom(uniqueTitlePool.length > 0 ? uniqueTitlePool : titlePool, rng),
    body: paragraphs.join('\n\n'),
    sections: [
      { heading: match.competition === 'CONTINENTAL' ? 'A campanha continental' : match.competition === 'COPA' ? 'A campanha na copa' : 'A partida', body: paragraphs.slice(0, match.competition === 'LIGA' ? 1 : 2).join('\n\n') },
      { heading: 'Momentos decisivos', body: paragraphs.slice(match.competition === 'LIGA' ? 1 : 2, performanceStartIndex).join('\n\n') },
      { heading: 'Desempenho individual', body: paragraphs.slice(performanceStartIndex, careerImpactStartIndex).join('\n\n') },
      { heading: 'Impacto na trajetória', body: paragraphs.slice(careerImpactStartIndex).join('\n\n') },
    ].filter((section) => Boolean(section.body.trim())),
    source: 'TACTICAL',
  };
  const summary = buildLocalCareerArcSummary(career);
  const newThread = result === 'vitória'
    ? `Manter o nível apresentado nesta vitória pelo ${ownClub.name}.`
    : result === 'derrota'
      ? `A reação do ${ownClub.name} após o resultado contra ${opponent.name}.`
      : `Transformar o equilíbrio desta partida em uma sequência positiva.`;

  return {
    ...previousLore,
    summary,
    chapters: [...previousLore.chapters, chapter].slice(-40),
    openThreads: [newThread, ...previousLore.openThreads.filter((thread) => thread !== newThread)].slice(0, 4),
    lastUpdatedMatch: career.careerMatches,
  };
}

/**
 * Builds the career overview from verified career totals and club spells.
 * It deliberately summarizes the arc instead of appending a fixture-by-fixture
 * ledger to the story card. No external model or network request is used.
 */
export function buildLocalCareerArcSummary(career: CareerState): string {
  const normalizedName = career.playerName.trim().toLocaleLowerCase('pt-BR');
  const playerName = normalizedName
    ? normalizedName.replace(/(^|[\s-])([\p{L}])/gu, (_match, separator: string, letter: string) => `${separator}${letter.toLocaleUpperCase('pt-BR')}`)
    : 'O jogador';
  const currentClub = getClubById(career.clubId);
  const stints = [...(career.clubStints ?? [])].sort((a, b) => a.startSeason - b.startSeason);
  const completedSeasons = [...(career.history ?? [])].sort((a, b) => a.season - b.season);
  const firstClub = stints.length > 0
    ? getClubById(stints[0].clubId)
    : completedSeasons.length > 0
      ? getClubById(completedSeasons[0].clubId)
      : currentClub;
  const clubNames = [...new Set(stints.map((stint) => stint.clubName).filter(Boolean))];
  if (clubNames.length === 0) clubNames.push(firstClub.name);
  if (clubNames[clubNames.length - 1] !== currentClub.name) clubNames.push(currentClub.name);

  const totalMatches = career.careerMatches;
  const totalGoals = career.careerGoals;
  const totalAssists = career.careerAssists;
  const totalContributions = totalGoals + totalAssists;
  const averageRating = totalMatches > 0
    ? Number((career.careerRatingSum / totalMatches).toFixed(1))
    : undefined;
  const statLine = [
    totalGoals > 0 ? `${totalGoals} gol${totalGoals === 1 ? '' : 's'}` : '',
    totalAssists > 0 ? `${totalAssists} assistência${totalAssists === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' e ');

  const openingVariants = firstClub.id === currentClub.id
    ? [
        `${playerName} começou a trajetória profissional no ${firstClub.name}, onde cada oportunidade ajudou a transformar uma promessa em presença real no elenco.`,
        `Foi no ${firstClub.name} que ${playerName} deu os primeiros passos no futebol profissional. A partir dali, a carreira passou a ser construída em campo, partida após partida.`,
        `A história profissional de ${playerName} começou no ${firstClub.name}. O primeiro desafio foi conquistar espaço; os seguintes vieram conforme a carreira ganhou corpo.`,
      ]
    : [
        `${playerName} iniciou a carreira no ${firstClub.name} e hoje defende o ${currentClub.name}, vivendo uma nova etapa em outro ambiente competitivo.`,
        `Do primeiro contrato no ${firstClub.name} à atual passagem pelo ${currentClub.name}, ${playerName} já conheceu mais de um contexto e precisou se adaptar a novas exigências.`,
        `A trajetória de ${playerName} já atravessou uma mudança importante: depois dos primeiros passos no ${firstClub.name}, o desafio agora é construir seu espaço no ${currentClub.name}.`,
      ];
  const deterministicSeed = totalMatches * 7 + totalGoals * 11 + totalAssists * 13 + completedSeasons.length * 17;
  const opening = openingVariants[deterministicSeed % openingVariants.length];

  const careerNumbers = totalMatches > 0
    ? `Os números dão dimensão ao caminho percorrido: ${totalMatches} partidas${statLine ? `, com ${statLine}` : ''}${averageRating !== undefined ? ` e média ${averageRating.toFixed(1)}` : ''}.`
    : `Como ${career.position === 'ATA' ? 'atacante' : career.position === 'MEI' ? 'meia' : career.position === 'VOL' ? 'volante' : career.position === 'ZAG' ? 'zagueiro' : 'goleiro'}, ${playerName} ainda está transformando as primeiras oportunidades em uma identidade dentro do futebol profissional.`;

  const bestSeason = completedSeasons
    .filter((season) => season.matches > 0)
    .sort((a, b) => {
      const contributionDifference = (b.goals + b.assists) - (a.goals + a.assists);
      if (contributionDifference !== 0) return contributionDifference;
      if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
      return b.matches - a.matches;
    })[0];
  const bestSeasonText = bestSeason
    ? (() => {
        const parts = [
          bestSeason.goals > 0 ? `${bestSeason.goals} gol${bestSeason.goals === 1 ? '' : 's'}` : '',
          bestSeason.assists > 0 ? `${bestSeason.assists} assistência${bestSeason.assists === 1 ? '' : 's'}` : '',
        ].filter(Boolean);
        const output = parts.length > 0 ? parts.join(' e ') : `${bestSeason.matches} partidas disputadas`;
        const placement = bestSeason.leaguePosition > 0
          ? ` e terminou a liga na ${bestSeason.leaguePosition}ª posição`
          : '';
        return `A temporada ${bestSeason.season} foi, até aqui, a campanha de maior participação direta: ${output} em ${bestSeason.matches} jogos, média ${bestSeason.avgRating.toFixed(1)}${placement}.`;
      })()
    : '';

  const currentSeasonContributions = [
    career.seasonGoals > 0 ? `${career.seasonGoals} gol${career.seasonGoals === 1 ? '' : 's'}` : '',
    career.seasonAssists > 0 ? `${career.seasonAssists} assistência${career.seasonAssists === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' e ');
  const currentSeasonAverage = career.seasonMatches > 0
    ? Number((career.seasonRatingSum / career.seasonMatches).toFixed(1))
    : undefined;
  const currentSeasonText = career.seasonMatches > 0
    ? `Na temporada ${career.season}, já são ${career.seasonMatches} partida${career.seasonMatches === 1 ? '' : 's'}${currentSeasonContributions ? ` e ${currentSeasonContributions}` : ''}${currentSeasonAverage !== undefined ? `, com média ${currentSeasonAverage.toFixed(1)}` : ''}.`
    : '';

  const identityVariants = totalAssists >= totalGoals + 2 && totalAssists >= 3
    ? [
        `A criação se tornou uma marca da carreira: seus passes para gol mostram um jogador que participa da construção e encontra companheiros em condição de decidir.`,
        `Mais do que aparecer na área, ${playerName} tem encontrado maneiras de colocar os companheiros em posição de finalizar. A assistência ganhou peso na sua trajetória.`,
      ]
    : totalGoals >= totalAssists + 2 && totalGoals >= 3
      ? [
          `O gol aparece como sua principal assinatura até aqui: ${playerName} tem convertido as chegadas à área em contribuição direta para o placar.`,
          `A carreira começa a ganhar a marca de um finalizador. Os gols representam a maior parte de sua contribuição ofensiva até o momento.`,
        ]
      : averageRating !== undefined && averageRating >= 7.5
        ? [
            `A média de ${averageRating.toFixed(1)} sugere regularidade, com influência que não depende de um único tipo de lance.`,
            `A consistência também faz parte do retrato: a média de ${averageRating.toFixed(1)} indica atuações que têm sustentado sua participação ao longo da carreira.`,
          ]
        : [
            `A trajetória ainda está em construção. O próximo passo é transformar as oportunidades recebidas em uma sequência que consolide seu lugar no elenco.`,
            `Ainda há espaço para definir melhor sua marca como profissional; cada temporada acrescenta uma nova medida do que pode se tornar.`,
          ];
  const identityText = identityVariants[deterministicSeed % identityVariants.length];

  const trajectoryText = clubNames.length > 1
    ? `O caminho profissional já passou por ${clubNames.slice(0, -1).join(', ')} e agora segue no ${currentClub.name}.`
    : '';
  const trophyNames = [...new Set((career.trophies ?? []).map((trophy) => trophy.name))];
  const trophyText = trophyNames.length > 0
    ? `Entre as conquistas, aparecem ${trophyNames.slice(0, 3).join(', ')}${trophyNames.length > 3 ? ` e mais ${trophyNames.length - 3} título${trophyNames.length - 3 === 1 ? '' : 's'}` : ''}.`
    : '';
  const seasonCount = completedSeasons.length;
  const experienceText = seasonCount >= 2
    ? `${seasonCount} temporadas concluídas já permitem observar uma evolução para além dos resultados isolados de cada rodada.`
    : '';

  return [opening, careerNumbers, bestSeasonText, currentSeasonText, trajectoryText, experienceText, trophyText, identityText]
    .filter(Boolean)
    .join(' ');
}
