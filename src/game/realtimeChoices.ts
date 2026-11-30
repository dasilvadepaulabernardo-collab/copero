import { getClubById } from './clubs';
import { cryptoRandom, pickRandom, randInt, shuffleWithRng } from './rng';
import {
  Archetype,
  CareerState,
  DecisionMoment,
  DecisionOption,
  LiveMatchState,
  PlayerStats,
  Position,
} from './types';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function calculate2d6SuccessRate(requiredRoll: number): number {
  if (requiredRoll <= 2) return 100;
  if (requiredRoll > 12) return 0;
  let winningCombos = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      if (d1 + d2 >= requiredRoll) {
        winningCombos += 1;
      }
    }
  }
  return Math.round((winningCombos / 36) * 100);
}

export function roll2d6(rng: () => number = cryptoRandom): {
  dice: [number, number];
  sum: number;
} {
  const d1 = clamp(Math.floor(rng() * 6) + 1, 1, 6);
  const d2 = clamp(Math.floor(rng() * 6) + 1, 1, 6);
  return { dice: [d1, d2], sum: d1 + d2 };
}

export function calculateDynamicSuccessRate(
  statValue: number,
  primaryAttributeValue: number,
  energy: number,
  isKnockout: boolean,
  archetype: Archetype,
  minute: number,
  riskDelta: number,
  rng: () => number = cryptoRandom
): number {
  let rate = 32 + (statValue - 50) * 0.85 + riskDelta;
  if (energy < 40) rate -= 10;
  else if (energy >= 80) rate += 4;

  // Real-time unpredictable momentum/pressure variance (-9% to +9%)
  const liveVariance = (rng() - 0.5) * 18;
  rate += liveVariance;

  if (isKnockout || minute >= 75) {
    const clutchBonus = (primaryAttributeValue - 55) * 0.35 + (archetype === 'COPEIRO' ? 11 : 0);
    rate += clutchBonus;
  }

  return Math.round(clamp(rate, 14, 94));
}

export function shouldTriggerRealtimeDecision(
  match: LiveMatchState,
  nextMinute: number,
  stepMinutes: number = 1.5,
  rng: () => number = cryptoRandom
): boolean {
  if (match.playerRedCard) return false;
  if (nextMinute < 6 || nextMinute >= 89) return false;

  const triggered = match.decisionMinutesTriggered;
  if (triggered.length >= 4) return false;

  const lastMinute = triggered.length > 0 ? triggered[triggered.length - 1] : -12;
  const elapsedSinceLast = nextMinute - lastMinute;
  if (elapsedSinceLast < 12) return false;

  // Guarantee at least 1 real-time decision if late in the match without any yet
  if (triggered.length === 0 && nextMinute >= 78) {
    return true;
  }

  // Dynamic probability scales with match tension and stepMinutes
  const scoreDiff = Math.abs(match.homeGoals - match.awayGoals);
  const tensionBoost =
    (match.isKnockout ? 0.03 : 0) +
    (scoreDiff <= 1 && nextMinute >= 62 ? 0.04 : 0) +
    (triggered.length === 0 && nextMinute >= 28 ? 0.05 : 0) +
    (triggered.length < 2 && nextMinute >= 66 ? 0.06 : 0);

  const per15MinChance = clamp(0.065 + tensionBoost, 0.05, 0.25);
  const scaledChance = 1 - Math.pow(1 - per15MinChance, Math.max(0.5, stepMinutes / 1.5));
  return rng() < scaledChance;
}

interface ActionBlueprint {
  key: string;
  labelPool: string[];
  detailPool: string[];
  statKey: keyof PlayerStats;
  rewardType: DecisionOption['rewardType'];
  outcomeTag: NonNullable<DecisionOption['outcomeTag']>;
  riskLevel: NonNullable<DecisionOption['riskLevel']>;
  riskDelta: number;
  baseXp: number;
}

interface ScenarioTemplate {
  id: string;
  positions: Position[];
  scenarioLabel: string;
  titles: string[];
  contexts: (ctx: {
    oppName: string;
    ownName: string;
    minute: number;
    scoreState: 'TRAILING' | 'TIED' | 'LEADING';
    isClutch: boolean;
  }) => string[];
  actions: ActionBlueprint[];
}

const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  {
    id: 'box-chaos',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Jogada na Grande Área',
    titles: [
      'Sobra viva dentro da área!',
      'Infiltração limpa entre os zagueiros!',
      'Bola açucarada na marca do pênalti!',
      'Pressão total na pequena área!',
    ],
    contexts: ({ oppName, minute, scoreState, isClutch }) => [
      `Aos ${minute}', a defesa do ${oppName} rebate mal e você domina com ângulo aberto.`,
      scoreState === 'TRAILING'
        ? `Atrás no placar, cada ataque contra o ${oppName} vale ouro — o espaço abriu na área!`
        : isClutch
        ? `Clima elétrico aos ${minute}'! O estádio prende a respiração enquanto você encara o goleiro do ${oppName}.`
        : `Troca rápida de passes desmonta a linha do ${oppName} e a bola chega limpa nos seus pés.`,
    ],
    actions: [
      {
        key: 'placed-shot',
        labelPool: [
          'Bater colocado no cantinho',
          'Chapar de primeira no ângulo',
          'Finalizar rasteiro tirando do goleiro',
        ],
        detailPool: [
          'Finalização técnica buscando o ângulo oposto com alto xG.',
          'Define rápido antes da cobertura do zagueiro chegar.',
        ],
        statKey: 'attacking',
        rewardType: 'GOAL',
        outcomeTag: 'GOAL',
        riskLevel: 'EQUILIBRADA',
        riskDelta: 2,
        baseXp: 42,
      },
      {
        key: 'dribble-keeper',
        labelPool: [
          'Cortar o zagueiro no 1x1 e bater',
          'Dar um drible curto e invadir',
          'Ameaçar o chute e puxar para a perna boa',
        ],
        detailPool: [
          'Mais difícil, mas cria cara a cara limpo e pode render pênalti.',
          'Condução curta em alta velocidade para deixar o marcador no chão.',
        ],
        statKey: 'technical',
        rewardType: 'GOAL',
        outcomeTag: 'PENALTY_WIN',
        riskLevel: 'OUSADA',
        riskDelta: -8,
        baseXp: 54,
      },
      {
        key: 'cutback-assist',
        labelPool: [
          'Rolar para trás para o companheiro livre',
          'Tocar de lado tirando o goleiro da jogada',
          'Servir quem chega de frente na meia-lua',
        ],
        detailPool: [
          'Passe decisivo com altíssimo xA para deixar o colega sem goleiro.',
          'Leitura coletiva que quebra toda a marcação adversária.',
        ],
        statKey: 'creativity',
        rewardType: 'ASSIST',
        outcomeTag: 'ASSIST',
        riskLevel: 'SEGURA',
        riskDelta: 8,
        baseXp: 36,
      },
      {
        key: 'chip-shot',
        labelPool: [
          'Encobrir o goleiro com cavadinha fria',
          'Arriscar voleio acrobático sem deixar cair',
          'Soltar uma bomba no alto do gol',
        ],
        detailPool: [
          'Execução ousada e plástica — explosão no rating se entrar!',
          'Decisão improvável que tenta surpreender o goleiro antes da defesa fechar o bloqueio.',
        ],
        statKey: 'attacking',
        rewardType: 'GOAL',
        outcomeTag: 'GOAL',
        riskLevel: 'OUSADA',
        riskDelta: -11,
        baseXp: 58,
      },
    ],
  },
  {
    id: 'counter-break',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Contra-Ataque Fulminante',
    titles: [
      'Espaço aberto no contra-golpe!',
      'Transição 3 contra 2 em alta velocidade!',
      'Linha alta do rival exposta!',
      'Arrancada pela intermediária!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', o ${oppName} sobe inteiro e deixa um corredor gigante às costas dos laterais.`,
      isClutch
        ? `Contra-ataque mortal aos ${minute}'! Dois companheiros correm ao seu lado contra a zaga desarrumada do ${oppName}.`
        : `Recuperação rápida no meio-campo pega o ${oppName} desorganizado na transição defensiva.`,
    ],
    actions: [
      {
        key: 'through-ball',
        labelPool: [
          'Enfiar bola cirúrgica em profundidade',
          'Lançar de trivela nas costas do zagueiro',
          'Descolar passe vertical que rasga a defesa',
        ],
        detailPool: [
          'Passe progressivo perfeito no tempo exato da corrida do atacante.',
          'Visão de jogo pura para gerar uma grande chance imediata.',
        ],
        statKey: 'creativity',
        rewardType: 'ASSIST',
        outcomeTag: 'ASSIST',
        riskLevel: 'EQUILIBRADA',
        riskDelta: 5,
        baseXp: 40,
      },
      {
        key: 'solo-sprint',
        labelPool: [
          'Acelerar sozinho e bater da entrada da área',
          'Levar para dentro no drible em velocidade',
          'Partir para cima do último marcador',
        ],
        detailPool: [
          'Assume a responsabilidade no 1x1 para decidir o lance sozinho.',
          'Explosão ofensiva buscando o ângulo na corrida.',
        ],
        statKey: 'attacking',
        rewardType: 'GOAL',
        outcomeTag: 'GOAL',
        riskLevel: 'EQUILIBRADA',
        riskDelta: -2,
        baseXp: 46,
      },
      {
        key: 'draw-foul-pen',
        labelPool: [
          'Proteger o corpo e forçar contato na área',
          'Fintar o carrinho em velocidade na meia-lua',
          'Mudar de direção rápido para cavar infração',
        ],
        detailPool: [
          'Jogada malandra e tática: pode render pênalti ou gol na sequência.',
          'Usa inteligência de jogo contra zagueiro atrasado.',
        ],
        statKey: 'attacking',
        rewardType: 'GOAL',
        outcomeTag: 'PENALTY_WIN',
        riskLevel: 'OUSADA',
        riskDelta: -6,
        baseXp: 48,
      },
      {
        key: 'switch-play',
        labelPool: [
          'Inverter o jogo com cruzamento no segundo pau',
          'Abrir na ponta e atacar o espaço vazio',
          'Fazer tabela curta em velocidade para infiltrar',
        ],
        detailPool: [
          'Vira o centro do jogo onde a zaga rival não consegue cobrir.',
          'Jogada coletiva limpa com ótima taxa de acerto.',
        ],
        statKey: 'creativity',
        rewardType: 'ASSIST',
        outcomeTag: 'ASSIST',
        riskLevel: 'SEGURA',
        riskDelta: 7,
        baseXp: 35,
      },
    ],
  },
  {
    id: 'set-piece-attack',
    positions: ['ATA', 'MEI', 'VOL', 'ZAG'],
    scenarioLabel: 'Bola Parada Ofensiva',
    titles: [
      'Falta frontal na entrada da área!',
      'Escanteio perfeito na área rival!',
      'Falta lateral com área congestionada!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', o árbitro marca bola parada perigosa contra o ${oppName}. A barreira se posiciona.`,
      scoreState === 'TRAILING'
        ? `Bola parada decisiva para buscar o resultado diante do ${oppName} aos ${minute}'!`
        : `Jogada ensaiada preparada durante a semana pode ampliar a vantagem sobre o ${oppName}.`,
    ],
    actions: [
      {
        key: 'free-kick-curler',
        labelPool: [
          'Bater por cima da barreira com efeito',
          'Atacar o primeiro pau de cabeça no escanteio',
          'Finalizar forte no canto do goleiro',
        ],
        detailPool: [
          'Exige técnica refinada ou impulsão letal no tempo exato da bola.',
          'Busca direta pelo gol em lance de bola parada.',
        ],
        statKey: 'attacking',
        rewardType: 'GOAL',
        outcomeTag: 'GOAL',
        riskLevel: 'OUSADA',
        riskDelta: -7,
        baseXp: 52,
      },
      {
        key: 'setpiece-flick',
        labelPool: [
          'Desviar de casquinha para a segunda trave',
          'Levantar na medida na cabeça do zagueiro',
          'Cobrar curto e surpreender com passe enfiado',
        ],
        detailPool: [
          'Cria grande chance de gol com precisão no levantamento.',
          'Quebra a marcação por zona com jogada ensaiada.',
        ],
        statKey: 'creativity',
        rewardType: 'ASSIST',
        outcomeTag: 'ASSIST',
        riskLevel: 'EQUILIBRADA',
        riskDelta: 4,
        baseXp: 38,
      },
      {
        key: 'block-screen',
        labelPool: [
          'Fazer o bloqueio inteligente e atacar o rebote',
          'Disputar o duelo aéreo no miolo da área',
          'Antecipar o corte do zagueiro e empurrar',
        ],
        detailPool: [
          'Leitura tática para aproveitar a segunda bola na pequena área.',
          'Presença física na zona de maior perigo.',
        ],
        statKey: 'defending',
        rewardType: 'GOAL',
        outcomeTag: 'GOAL',
        riskLevel: 'EQUILIBRADA',
        riskDelta: 0,
        baseXp: 44,
      },
    ],
  },
  {
    id: 'last-line-defense',
    positions: ['ZAG', 'VOL', 'MEI'],
    scenarioLabel: 'Duelo Defensivo Crítico',
    titles: [
      'Último homem contra o camisa 9!',
      'Contra-ataque rival no mano a mano!',
      'Cruzamento venenoso na pequena área!',
      'Erro de saída deixa rival de frente!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', o atacante do ${oppName} escapa em velocidade e você é o último obstáculo antes do gol!`,
      scoreState === 'LEADING'
        ? `Segurar o placar contra o ${oppName} aos ${minute}' depende da sua leitura defensiva agora.`
        : `O ${oppName} acelera pela ponta e cruza rasante — a zaga precisa de um corte providencial.`,
    ],
    actions: [
      {
        key: 'last-man-tackle',
        labelPool: [
          'Dar o bote cirúrgico de último homem',
          'Aplicar carrinho limpo travando o chute',
          'Desarmar no tempo perfeito antes da batida',
        ],
        detailPool: [
          'Alto risco e recompensa máxima: desarme de último homem eleva muito seu Rating!',
          'Se errar o tempo, o rival fica livre para marcar.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'HIGH_RISK',
        riskLevel: 'OUSADA',
        riskDelta: -4,
        baseXp: 50,
      },
      {
        key: 'goal-line-clearance',
        labelPool: [
          'Correr para a linha e afastar o perigo',
          'Subir no terceiro andar e ganhar pelo alto',
          'Fechar o ângulo e bloquear a finalização',
        ],
        detailPool: [
          'Corte decisivo para aliviar a pressão e proteger a meta.',
          'Posicionamento e coragem para evitar o gol certo.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'SAVE_GOAL',
        riskLevel: 'SEGURA',
        riskDelta: 6,
        baseXp: 36,
      },
      {
        key: 'intercept-counter',
        labelPool: [
          'Antecipar o passe e já ligar o contra-ataque',
          'Interceptar no meio do caminho e lançar vertical',
          'Roubar a bola e acelerar a transição',
        ],
        detailPool: [
          'Transforma um lance de perigo contra em assistência imediata lá na frente!',
          'Leitura antecipada seguida de passe progressivo mortal.',
        ],
        statKey: 'creativity',
        rewardType: 'ASSIST',
        outcomeTag: 'ASSIST',
        riskLevel: 'OUSADA',
        riskDelta: -5,
        baseXp: 48,
      },
      {
        key: 'jockey-contain',
        labelPool: [
          'Cercar sem dar bote e forçar para a linha lateral',
          'Acompanhar a passada e tomar a frente do lance',
          'Temporizar até a recomposição da defesa',
        ],
        detailPool: [
          'Opção segura e técnica para neutralizar o drible sem cometer falta.',
          'Contenção inteligente com baixo risco de erro capital.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'SAVE_GOAL',
        riskLevel: 'SEGURA',
        riskDelta: 9,
        baseXp: 32,
      },
    ],
  },
  {
    id: 'goalkeeper-clutch',
    positions: ['GOL'],
    scenarioLabel: 'Duelo Sob as Traves',
    titles: [
      'Pênalti marcado contra sua equipe!',
      'Cara a cara na pequena área!',
      'Bomba desviada no contrapé!',
      'Falta no ângulo a 20 metros!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', o camisa 10 do ${oppName} prepara a batida decisiva. Todo o estádio olha para você!`,
      isClutch
        ? `Defesa milagrosa agora vale meio título contra o ${oppName} aos ${minute}'!`
        : `Finalização à queima-roupa do ataque do ${oppName} exige reflexo absoluto.`,
    ],
    actions: [
      {
        key: 'gk-penalty-read',
        labelPool: [
          'Ler o olhar do batedor e saltar no canto certo',
          'Esperar até o último milésimo e buscar no canto',
          'Usar jogo mental para induzir o canto da batida',
        ],
        detailPool: [
          'Pode render defesa épica (ou pênalti defendido) com salto gigante no Rating!',
          'Leitura tática pura frente a frente com o finalizador.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'PENALTY_SAVE',
        riskLevel: 'OUSADA',
        riskDelta: -5,
        baseXp: 54,
      },
      {
        key: 'gk-diving-save',
        labelPool: [
          'Saltar de mão trocada buscando a gaveta',
          'Voar na ponte para desviar com a ponta dos dedos',
          'Reagir no puro reflexo em cima da linha',
        ],
        detailPool: [
          'Defesa difícil espetacular que garante confiança à defesa.',
          'Elasticidade e tempo de reação no limite.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'SAVE_GOAL',
        riskLevel: 'EQUILIBRADA',
        riskDelta: 4,
        baseXp: 42,
      },
      {
        key: 'gk-rush-box',
        labelPool: [
          'Abafar na saída de gol fechando o ângulo',
          'Crescer em X nos pés do atacante',
          'Sair de soco firme e iniciar reposição rápida',
        ],
        detailPool: [
          'Reduz o espaço de chute com técnica e coragem.',
          'Saída agressiva e segura para matar a jogada.',
        ],
        statKey: 'defending',
        rewardType: 'SAVE_GOAL',
        outcomeTag: 'SAVE_GOAL',
        riskLevel: 'SEGURA',
        riskDelta: 6,
        baseXp: 36,
      },
    ],
  },
];

// Novas situações reutilizam conjuntos de ações testados, mas mudam o tipo de
// lance, o título e a narrativa. Isso amplia a variedade sem criar escolhas
// incompatíveis com a posição do jogador.
interface ScenarioVariation {
  id: string;
  baseId: string;
  positions: Position[];
  scenarioLabel: string;
  titles: string[];
  contexts: ScenarioTemplate['contexts'];
}

const EXTRA_SCENARIO_VARIATIONS: ScenarioVariation[] = [
  {
    id: 'wing-cutback',
    baseId: 'box-chaos',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Infiltração pela Ponta',
    titles: [
      'O cruzamento rasteiro atravessa a área!',
      'Você aparece livre no segundo pau!',
      'A defesa não acompanha a ultrapassagem!',
      'Passe para trás encontra você chegando de frente!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', a jogada chega pela direita e a defesa do ${oppName} está correndo de costas para o próprio gol.`,
      scoreState === 'TRAILING'
        ? `O ${oppName} recua para proteger a vantagem, mas deixa espaço nas costas do lateral. É a chance de acelerar!`
        : `O lateral do ${oppName} foi atraído para a bola e deixou o corredor livre para sua infiltração.`,
    ],
  },
  {
    id: 'loose-ball-scramble',
    baseId: 'box-chaos',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Rebote na Área',
    titles: [
      'A bola sobra viva na pequena área!',
      'Rebote perigoso depois da defesa!',
      'Ninguém consegue afastar a bola!',
      'Um desvio muda a trajetória da bola!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', uma finalização é bloqueada e a bola sobra entre você e os defensores do ${oppName}.`,
      isClutch
        ? `O rebote pode decidir a partida: o ${oppName} está desorganizado e você precisa reagir antes da cobertura. `
        : `A defesa do ${oppName} tenta se recompor, mas ninguém conseguiu dominar a segunda bola.`,
    ],
  },
  {
    id: 'long-range-window',
    baseId: 'box-chaos',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Espaço para Finalizar',
    titles: [
      'A intermediária está completamente aberta!',
      'O goleiro está um pouco adiantado!',
      'Você domina com espaço para bater!',
      'A marcação dá dois passos para trás!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', a linha defensiva do ${oppName} protege a área e oferece espaço na entrada da meia-lua.`,
      scoreState === 'TRAILING'
        ? `O relógio corre contra sua equipe. O ${oppName} fecha os espaços, mas você encontrou uma brecha para arriscar.`
        : `O ${oppName} não encurta a marcação a tempo e você recebe de frente para o gol.`,
    ],
  },
  {
    id: 'one-two-combination',
    baseId: 'counter-break',
    positions: ['ATA', 'MEI', 'VOL'],
    scenarioLabel: 'Tabela em Velocidade',
    titles: [
      'A tabela desmonta a primeira linha!',
      'Um toque deixa você nas costas do volante!',
      'O companheiro devolve de primeira!',
      'A defesa fica presa na troca de passes!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', você faz uma tabela rápida e recebe de volta perto da área do ${oppName}.`,
      isClutch
        ? `A marcação do ${oppName} está pressionada pelo resultado. Um passe no tempo certo pode definir tudo.`
        : `O ${oppName} tenta fechar o centro, mas a movimentação dos seus companheiros abriu uma linha de infiltração.`,
    ],
  },
  {
    id: 'midfield-steal',
    baseId: 'counter-break',
    positions: ['MEI', 'VOL', 'ZAG'],
    scenarioLabel: 'Roubo e Transição',
    titles: [
      'Você antecipa o passe no meio!',
      'O adversário perde a bola na saída!',
      'Um domínio errado oferece a recuperação!',
      'A pressão força um erro do rival!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', você recupera a bola no campo de ataque e pega o ${oppName} com poucos jogadores atrás da linha da bola.`,
      scoreState === 'LEADING'
        ? `O ${oppName} se lança ao ataque para buscar o empate e deixa espaços para uma transição rápida.`
        : `O passe errado do ${oppName} oferece uma oportunidade de acelerar antes da recomposição.`,
    ],
  },
  {
    id: 'isolated-one-on-one',
    baseId: 'counter-break',
    positions: ['ATA', 'MEI'],
    scenarioLabel: 'Duelo no Um contra Um',
    titles: [
      'Você fica isolado contra o último zagueiro!',
      'O marcador dá espaço e recua!',
      'Um corredor se abre para o mano a mano!',
      'O defensor está sem cobertura!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', você recebe em velocidade e encara o último defensor do ${oppName} sem cobertura próxima.`,
      isClutch
        ? `É um duelo enorme nos minutos decisivos. A defesa do ${oppName} depende do resultado desse mano a mano.`
        : `O zagueiro do ${oppName} tenta atrasar sua progressão, mas você tem espaço para escolher como atacar.`,
    ],
  },
  {
    id: 'direct-free-kick',
    baseId: 'set-piece-attack',
    positions: ['ATA', 'MEI', 'VOL', 'ZAG'],
    scenarioLabel: 'Falta Perigosa',
    titles: [
      'Falta frontal a poucos passos da área!',
      'A barreira se posiciona e o estádio silencia!',
      'Ângulo fechado para uma cobrança direta!',
      'O árbitro autoriza a cobrança!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', você se posiciona diante da bola parada. O goleiro do ${oppName} organiza a barreira.`,
      scoreState === 'TRAILING'
        ? `Sua equipe precisa reagir e essa falta contra o ${oppName} pode ser a oportunidade perfeita.`
        : `O ${oppName} monta uma barreira alta, mas há espaço para surpreender na cobrança ensaiada.`,
    ],
  },
  {
    id: 'corner-routine',
    baseId: 'set-piece-attack',
    positions: ['ATA', 'MEI', 'VOL', 'ZAG'],
    scenarioLabel: 'Escanteio Ensaiado',
    titles: [
      'Escanteio fechado na primeira trave!',
      'A bola viaja para o segundo pau!',
      'A defesa se perde na cobrança curta!',
      'Você encontra espaço entre os marcadores!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', seus companheiros ocupam a área e o ${oppName} marca individualmente na cobrança de escanteio.`,
      isClutch
        ? `O escanteio pode mudar o destino da partida. A defesa do ${oppName} está concentrada na pequena área.`
        : `Uma movimentação ensaiada desorganiza a marcação do ${oppName} e a bola chega à zona de perigo.`,
    ],
  },
  {
    id: 'midfield-second-ball',
    baseId: 'set-piece-attack',
    positions: ['MEI', 'VOL', 'ZAG'],
    scenarioLabel: 'Disputa pela Segunda Bola',
    titles: [
      'A rebatida cai na entrada da área!',
      'A segunda bola está em disputa!',
      'O corte parcial sobra no meio!',
      'Você chega antes do marcador!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', após uma bola levantada, o ${oppName} afasta parcialmente e você chega para disputar a sobra.`,
      scoreState === 'TRAILING'
        ? `O ${oppName} tenta gastar tempo afastando a bola, mas a sobra ainda está viva e sua equipe mantém a pressão.`
        : `A linha do ${oppName} está saindo da área e você pode aproveitar o espaço antes que ela se reorganize.`,
    ],
  },
  {
    id: 'aerial-duel',
    baseId: 'last-line-defense',
    positions: ['ZAG', 'VOL', 'MEI'],
    scenarioLabel: 'Duelo Aéreo',
    titles: [
      'Cruzamento alto procura o centroavante!',
      'Bola levantada nas costas da defesa!',
      'O atacante ganha posição para cabecear!',
      'Uma disputa aérea pode definir o lance!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', o ${oppName} encontra espaço pelo lado e lança a bola na direção do seu setor defensivo.`,
      scoreState === 'LEADING'
        ? `Com a vantagem no placar, afastar esse cruzamento do ${oppName} é fundamental para proteger o resultado.`
        : `O centroavante do ${oppName} tenta ganhar posição e você precisa antecipar a disputa pelo alto.`,
    ],
  },
  {
    id: 'pressing-trap',
    baseId: 'last-line-defense',
    positions: ['ZAG', 'VOL', 'MEI'],
    scenarioLabel: 'Pressão na Saída de Bola',
    titles: [
      'O rival tenta sair jogando sob pressão!',
      'Um passe curto deixa o adversário encurralado!',
      'A linha de passe está prestes a fechar!',
      'Você pode antecipar a construção rival!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', o ${oppName} tenta construir desde a defesa e você está perto do jogador que recebeu a bola.`,
      isClutch
        ? `A pressão aumenta nos minutos finais. Um erro na saída do ${oppName} pode criar a chance decisiva.`
        : `O ${oppName} insiste nos passes curtos e deixa uma oportunidade para pressionar e recuperar a posse.`,
    ],
  },
  {
    id: 'last-ditch-block',
    baseId: 'last-line-defense',
    positions: ['ZAG', 'VOL'],
    scenarioLabel: 'Bloqueio de Emergência',
    titles: [
      'O atacante prepara o chute dentro da área!',
      'Uma finalização passa pelos primeiros marcadores!',
      'Você é o último jogador na linha do chute!',
      'O rival arma a batida de frente para o gol!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', o atacante do ${oppName} consegue espaço para finalizar e você está na trajetória da bola.`,
      scoreState === 'LEADING'
        ? `O ${oppName} aumenta a pressão para empatar. Seu posicionamento pode impedir uma finalização muito perigosa.`
        : `A defesa foi vencida no primeiro movimento e você precisa reagir para bloquear o chute.`,
    ],
  },
  {
    id: 'goalkeeper-cross-storm',
    baseId: 'goalkeeper-clutch',
    positions: ['GOL'],
    scenarioLabel: 'Abafa na Pequena Área',
    titles: [
      'Cruzamento fechado atravessa a pequena área!',
      'Três atacantes chegam para finalizar!',
      'A bola pinga perigosamente perto da linha!',
      'Um desvio muda tudo diante do gol!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', o ${oppName} coloca muita gente na área e a bola chega em uma zona de difícil reação para o goleiro.`,
      isClutch
        ? `O estádio inteiro acompanha o cruzamento. Uma defesa sua pode ser decisiva para o resultado.`
        : `A defesa perde a referência dos atacantes do ${oppName} e você precisa comandar a pequena área.`,
    ],
  },
  {
    id: 'goalkeeper-one-on-one',
    baseId: 'goalkeeper-clutch',
    positions: ['GOL'],
    scenarioLabel: 'Saída Cara a Cara',
    titles: [
      'O atacante invade a área sozinho!',
      'O passe deixa o camisa 9 na sua frente!',
      'O último defensor foi superado!',
      'O adversário prepara a cavadinha!',
    ],
    contexts: ({ oppName, minute, scoreState }) => [
      `Aos ${minute}', um passe em profundidade deixa o atacante do ${oppName} frente a frente com você.`,
      scoreState === 'LEADING'
        ? `Sua equipe protege uma vantagem e agora o ${oppName} tem uma chance clara para empatar.`
        : `Você precisa decidir o momento exato de sair do gol para reduzir o ângulo do atacante.`,
    ],
  },
  {
    id: 'goalkeeper-rebound',
    baseId: 'goalkeeper-clutch',
    positions: ['GOL'],
    scenarioLabel: 'Rebote e Reflexo',
    titles: [
      'A defesa parcial deixa a bola viva!',
      'O chute desvia e muda de direção!',
      'O rebote cai nos pés do atacante!',
      'Uma segunda finalização vem imediatamente!',
    ],
    contexts: ({ oppName, minute, isClutch }) => [
      `Aos ${minute}', você faz a primeira intervenção, mas o ataque do ${oppName} chega para aproveitar o rebote.`,
      isClutch
        ? `O lance exige reação instantânea: o ${oppName} está a um toque de marcar em um momento decisivo.`
        : `Seus defensores ainda estão se levantando e você precisa reagir antes da segunda finalização.`,
    ],
  },
];

const ALL_SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  ...SCENARIO_TEMPLATES,
  ...EXTRA_SCENARIO_VARIATIONS.map((variation) => {
    const base = SCENARIO_TEMPLATES.find((scenario) => scenario.id === variation.baseId);
    if (!base) throw new Error(`Base de cenário não encontrada: ${variation.baseId}`);
    return {
      ...base,
      ...variation,
    };
  }),
];

const RANDOM_MATCH_DETAILS = [
  'A torcida aumenta o volume e cada jogador sente a pressão do lance.',
  'O adversário ajusta a marcação no último instante.',
  'Os companheiros se movimentam para abrir uma nova linha de passe.',
  'O ritmo da partida sobe e os duelos ficam mais intensos.',
  'Um pequeno espaço aparece antes que a defesa consiga se reorganizar.',
  'O banco pede intensidade e os jogadores aceleram a jogada.',
  'A marcação rival hesita por um segundo e o lance fica imprevisível.',
  'Você precisa decidir rápido: a janela para agir está se fechando.',
  'O posicionamento dos jogadores muda de repente e surge uma nova possibilidade.',
  'A bola sobra em uma zona inesperada e ninguém consegue controlar o lance.',
  'O adversário tenta induzir um erro, mas também deixa espaços para explorar.',
  'A partida fica mais física e o próximo contato pode mudar a jogada.',
];

export function buildRealtimeDecisionMoment(
  minute: number,
  state: CareerState,
  match: LiveMatchState,
  rng: () => number = cryptoRandom
): DecisionMoment {
  const displayMinute = Math.floor(minute);
  const homeClub = getClubById(match.homeClubId);
  const awayClub = getClubById(match.awayClubId);
  const ownClub = match.playerIsHome ? homeClub : awayClub;
  const oppClub = match.playerIsHome ? awayClub : homeClub;

  const ownGoals = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const oppGoals = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const scoreState: 'TRAILING' | 'TIED' | 'LEADING' =
    ownGoals < oppGoals ? 'TRAILING' : ownGoals > oppGoals ? 'LEADING' : 'TIED';
  const isClutch = match.isKnockout || displayMinute >= 72;

  const matchingScenarios = ALL_SCENARIO_TEMPLATES.filter((t) =>
    t.positions.includes(state.position)
  );
  // Evita repetir os dois últimos tipos de lance na mesma partida.
  const recentLabels = (match.recentScenarioLabels ?? []).slice(-2);
  const freshScenarios = matchingScenarios.filter(
    (scenario) => !recentLabels.includes(scenario.scenarioLabel)
  );
  const scenarioPool = freshScenarios.length > 0 ? freshScenarios : matchingScenarios;

  // Weight offensive scenarios slightly higher for ATA/MEI and defensive for ZAG/VOL
  const weightedPool: ScenarioTemplate[] = [];
  for (const tpl of scenarioPool) {
    let weight = 1;
    if (
      (state.position === 'ATA' || state.position === 'MEI') &&
      (tpl.id === 'box-chaos' || tpl.id === 'counter-break')
    ) {
      weight = 3;
    } else if (
      (state.position === 'ZAG' || state.position === 'VOL') &&
      tpl.id === 'last-line-defense'
    ) {
      weight = 3;
    }
    for (let i = 0; i < weight; i++) weightedPool.push(tpl);
  }

  const chosenScenario = pickRandom(
    weightedPool.length > 0 ? weightedPool : scenarioPool,
    rng
  );

  const title = pickRandom(chosenScenario.titles, rng);
  const contextOptions = chosenScenario.contexts({
    oppName: oppClub.shortName,
    ownName: ownClub.shortName,
    minute: displayMinute,
    scoreState,
    isClutch,
  });
  const context = `${pickRandom(contextOptions, rng)} ${pickRandom(RANDOM_MATCH_DETAILS, rng)}`;

  // Pick 3 unique actions dynamically shuffled in real time
  const selectedActions = shuffleWithRng(chosenScenario.actions, rng).slice(0, 3);
  const uniqueNonce = randInt(1000, 9999, rng);

  const options: DecisionOption[] = selectedActions.map((act, idx) => {
    // Disco Elysium style: atributo base (ATT, CRE, DEF, TEC, TAT) + 2d6 >= meta alvo
    const statValue = state.stats[act.statKey];
    const oppReference = act.rewardType === 'SAVE_GOAL' ? oppClub.attack : oppClub.defense;
    const baseDifficulty = Math.round(70 + (oppReference - 70) * 0.65);
    const riskOffset =
      act.riskLevel === 'SEGURA' ? -4 : act.riskLevel === 'EQUILIBRADA' ? 1 : 5;
    const clutchBonus =
      state.archetype === 'COPEIRO' && (match.isKnockout || displayMinute >= 75) ? -2 : 0;
    const fatiguePenalty = state.energy < 40 ? 2 : 0;
    const liveJitter = randInt(-2, 2, rng);

    const rawTarget =
      baseDifficulty + riskOffset + clutchBonus + fatiguePenalty + liveJitter;
    // Keep the alternate generator within the same calibrated range as the
    // procedural match engine: at most 10 on 2d6 (17%), never 11/12 or 0–3%.
    const targetFloor = Math.min(62, statValue + 2);
    const targetCeiling = Math.min(112, statValue + 10);
    const targetValue = clamp(rawTarget, targetFloor, targetCeiling);
    const requiredRoll = targetValue - statValue;
    const successRate = calculate2d6SuccessRate(requiredRoll);
    const xpJitter = randInt(-2, 4, rng);

    return {
      id: `rt-${displayMinute}-${act.key}-${uniqueNonce}-${idx}`,
      label: pickRandom(act.labelPool, rng),
      detail: pickRandom(act.detailPool, rng),
      statKey: act.statKey,
      statValue,
      targetValue,
      requiredRoll,
      successRate,
      rewardType: act.rewardType,
      outcomeTag: act.outcomeTag,
      riskLevel: act.riskLevel,
      xpGain: Math.max(12, Math.round(act.baseXp * 0.55) + xpJitter),
    };
  });

  return {
    id: `dec-${displayMinute}-${uniqueNonce}`,
    minute: displayMinute,
    title,
    context,
    scenarioLabel: chosenScenario.scenarioLabel,
    options,
  };
}
