import type { PlayerStats } from './types';

export type DecisionNarrationResult = 'SUCCESS' | 'PARTIAL' | 'FAILURE';

export interface DecisionNarrationInput {
  actionKey: string;
  actionLabel: string;
  statKey: keyof PlayerStats;
  minute: number;
  /** Difference between the final test total and the required target. */
  margin: number;
  ownGoals: number;
  opponentGoals: number;
}

export interface DecisionOutcomeNarrationInput extends DecisionNarrationInput {
  result: DecisionNarrationResult;
  failureContext?: 'SHOT_SAVED' | 'SHOT_OFF_TARGET' | 'PENALTY_NOT_WON' | 'OPPONENT_SCORED' | 'DISTRIBUTION_LOST';
}

type ActionFamily =
  | 'through-pass'
  | 'cross'
  | 'switch-play'
  | 'possession'
  | 'dribble'
  | 'carry'
  | 'press'
  | 'intercept'
  | 'tackle'
  | 'block'
  | 'aerial'
  | 'clearance'
  | 'keeper-save'
  | 'keeper-distribution'
  | 'off-ball'
  | 'general';

const ATTRIBUTE_VOICES: Record<keyof PlayerStats, string> = {
  attacking: 'INSTINTO',
  creativity: 'VISÃO',
  defending: 'LEITURA DEFENSIVA',
  technical: 'TÉCNICA',
  tactical: 'LEITURA DE JOGO',
  stamina: 'RESISTÊNCIA',
};

interface ActionOutcomeParts {
  focus: string[];
  execution: string[];
  consequence: string[];
}

interface ActionFamilyGrammar {
  SUCCESS: ActionOutcomeParts;
  FAILURE: ActionOutcomeParts;
  PARTIAL: ActionOutcomeParts;
}

/**
 * Small semantic building blocks, not prewritten full replies. The narrator
 * combines a reading, an execution and a consequence into a fresh sentence.
 */
const ACTION_GRAMMAR: Record<ActionFamily, ActionFamilyGrammar> = {
  'through-pass': {
    SUCCESS: {
      focus: ['uma fresta entre o volante e os zagueiros', 'a distância curta entre as duas linhas', 'o espaço nas costas do meio-campo'],
      execution: ['soltou o passe antes de a cobertura se fechar', 'esperou o atacante atacar o espaço e colocou a bola no caminho dele', 'enfiou a bola no instante em que a linha deu um passo à frente'],
      consequence: ['o companheiro recebeu em vantagem', 'a defesa precisou correr de frente para o próprio gol', 'a jogada atravessou a primeira linha de pressão'],
    },
    FAILURE: {
      focus: ['o corredor entre o volante e os zagueiros', 'o espaço nas costas da defesa', 'uma janela que parecia livre por um instante'],
      execution: ['soltou a bola antes de o companheiro iniciar a corrida', 'tentou antecipar o movimento do atacante', 'colocou o passe onde o companheiro ainda não tinha chegado'],
      consequence: ['o defensor encontrou a trajetória', 'a linha fechou antes de a bola chegar', 'o passe acabou oferecendo a interceptação'],
    },
    PARTIAL: {
      focus: ['o contato dentro da área', 'a penalidade máxima', 'a falta que interrompeu a jogada'],
      execution: ['levou a defesa a interromper a jogada', 'ganhou o contato antes da finalização', 'forçou o adversário a cometer a infração'],
      consequence: ['o goleiro defendeu a cobrança', 'a oportunidade terminou sem gol', 'a vantagem não se transformou em gol'],
    },
  },
  cross: {
    SUCCESS: {
      focus: ['o espaço entre o lateral e o zagueiro', 'o movimento do companheiro no segundo poste', 'a zona que a defesa deixou ao acompanhar a bola'],
      execution: ['esperou o movimento na área e colocou a bola na zona de ataque', 'levantou a cabeça antes de cruzar', 'ajustou a trajetória para fugir do primeiro defensor'],
      consequence: ['o ataque conseguiu chegar à bola', 'a defesa precisou recuar em direção à própria meta', 'a entrega encontrou um companheiro em condição de finalizar'],
    },
    FAILURE: {
      focus: ['a zona entre o primeiro poste e a marca do pênalti', 'o espaço atrás do lateral', 'o movimento de quem atacava a área'],
      execution: ['levantou a bola sem vencer a primeira linha', 'cruzou antes de o companheiro atacar o espaço', 'colocou a bola numa trajetória previsível'],
      consequence: ['o zagueiro ganhou a frente e afastou', 'a bola atravessou a área sem encontrar um companheiro', 'a defesa cortou a entrega antes da finalização'],
    },
    PARTIAL: {
      focus: ['o contato dentro da área', 'a penalidade máxima', 'a falta que interrompeu o ataque'],
      execution: ['provocou a infração com a entrega', 'levou o defensor a cometer a falta', 'criou a situação que resultou no pênalti'],
      consequence: ['o goleiro venceu a cobrança', 'a oportunidade não terminou em gol', 'a defesa sobreviveu à cobrança'],
    },
  },
  'switch-play': {
    SUCCESS: {
      focus: ['o lado oposto, livre da concentração de jogadores', 'o espaço que o bloco rival abandonou', 'a mudança de corredor antes da recomposição'],
      execution: ['virou o jogo sem insistir no setor congestionado', 'fez a bola viajar antes de a marcação atravessar o campo', 'encontrou o companheiro do outro lado com o corpo já orientado'],
      consequence: ['a equipe ganhou espaço para avançar', 'o adversário precisou reorganizar toda a linha', 'a pressão perdeu referência por um instante'],
    },
    FAILURE: {
      focus: ['o lado oposto ao da pressão', 'o corredor que parecia livre', 'a distância entre os dois lados do campo'],
      execution: ['demorou a inverter a jogada', 'enviou a bola para um setor já ocupado', 'deu tempo para a marcação atravessar o campo'],
      consequence: ['o bloco rival fechou o espaço', 'o companheiro recebeu pressionado', 'a equipe perdeu a vantagem da mudança de corredor'],
    },
    PARTIAL: {
      focus: ['a falta dentro da área', 'a penalidade máxima', 'o contato que interrompeu o ataque'],
      execution: ['deslocou a marcação até provocar a infração', 'criou o desequilíbrio que levou à falta', 'ajudou a equipe a chegar à penalidade'],
      consequence: ['a cobrança terminou defendida', 'o goleiro impediu o gol', 'a vantagem não foi convertida'],
    },
  },
  possession: {
    SUCCESS: {
      focus: ['o tempo necessário para o apoio chegar', 'o contato do marcador nas suas costas', 'a pausa que a pressão queria impedir'],
      execution: ['protegeu a bola e esperou a opção aparecer', 'sustentou o contato sem rifar a posse', 'segurou mais um instante antes de soltar o passe'],
      consequence: ['a equipe permaneceu dentro da jogada', 'o marcador perdeu o momento do bote', 'o apoio recebeu tempo para se aproximar'],
    },
    FAILURE: {
      focus: ['o contato do marcador nas suas costas', 'o intervalo antes de o apoio chegar', 'o espaço curto para girar com a bola'],
      execution: ['tentou segurar a posse por mais um toque', 'protegeu a bola sem conseguir afastá-la do bote', 'esperou o apoio quando o marcador já estava perto'],
      consequence: ['o adversário tocou na bola primeiro', 'a posse escapou antes de a ajuda aparecer', 'a equipe perdeu a saída curta'],
    },
    PARTIAL: {
      focus: ['o contato dentro da área', 'a penalidade máxima', 'a infração que interrompeu a disputa'],
      execution: ['sustentou o contato e conquistou a falta', 'protegeu a bola até provocar a infração', 'obrigou o adversário a interromper a jogada'],
      consequence: ['o goleiro defendeu a cobrança', 'o pênalti não virou gol', 'a oportunidade terminou sem a recompensa completa'],
    },
  },
  dribble: {
    SUCCESS: {
      focus: ['o pé de apoio do marcador', 'o instante em que o defensor transferiu o peso', 'o espaço que surgiu depois da primeira finta'],
      execution: ['mudou o ritmo antes do bote', 'chamou o defensor para um lado e saiu pelo outro', 'tirou a bola do alcance com um toque curto'],
      consequence: ['o marcador ficou fora da jogada', 'você atravessou o duelo com a posse', 'o caminho seguinte ficou aberto'],
    },
    FAILURE: {
      focus: ['a distância entre a bola e o pé do marcador', 'o espaço que fechava durante a condução', 'o momento do bote adversário'],
      execution: ['tentou mudar a direção com a bola ao alcance do defensor', 'repetiu o movimento quando o marcador já tinha lido a finta', 'levou a bola para o lado mais congestionado'],
      consequence: ['o adversário chegou primeiro ao toque', 'o duelo terminou antes de a finta se completar', 'a posse mudou de lado'],
    },
    PARTIAL: {
      focus: ['a falta dentro da área', 'o contato que provocou a penalidade', 'a infração no momento do drible'],
      execution: ['passou pelo primeiro contato e sofreu a falta', 'levou o defensor a interromper a condução', 'ganhou o duelo antes de receber a entrada'],
      consequence: ['o goleiro defendeu o pênalti', 'a cobrança não encontrou o fundo da rede', 'a vantagem conquistada não virou gol'],
    },
  },
  carry: {
    SUCCESS: {
      focus: ['o primeiro toque para fora da pressão', 'o corredor que se abriu atrás do volante', 'o espaço entre a primeira e a segunda linha'],
      execution: ['girou antes de receber a pressão inteira', 'conduziu até atrair o marcador e soltou a bola', 'carregou a bola só até o ponto em que a defesa precisou sair'],
      consequence: ['a equipe ganhou terreno', 'o companheiro recebeu com mais espaço', 'a marcação precisou abandonar sua posição'],
    },
    FAILURE: {
      focus: ['o primeiro toque sob pressão', 'o corredor que o adversário protegeu por dentro', 'a distância curta até o marcador'],
      execution: ['tentou avançar sem afastar a bola do bote', 'conduziu para o setor em que a cobertura já estava montada', 'carregou a bola além do espaço disponível'],
      consequence: ['o adversário bloqueou o caminho', 'a posse foi perdida antes de ganhar terreno', 'a equipe precisou recuar para se reorganizar'],
    },
    PARTIAL: {
      focus: ['a penalidade máxima', 'a falta dentro da área', 'o contato que interrompeu a condução'],
      execution: ['conduziu até obrigar a defesa a cometer a infração', 'levou a bola para a zona em que sofreu a falta', 'ganhou o contato que resultou no pênalti'],
      consequence: ['a cobrança foi defendida', 'o goleiro impediu a conversão', 'a jogada ficou sem o gol'],
    },
  },
  press: {
    SUCCESS: {
      focus: ['o primeiro toque do adversário', 'a linha de passe por dentro', 'a saída que o zagueiro queria encontrar'],
      execution: ['encurtou sem se atirar', 'fechou o caminho por dentro e manteve a distância', 'pressionou o portador em vez de correr atrás da bola'],
      consequence: ['o rival ficou sem uma saída confortável', 'a equipe recuperou o controle do lance', 'o primeiro toque adversário perdeu a naturalidade'],
    },
    FAILURE: {
      focus: ['o lado cego da pressão', 'a saída curta ao lado do portador', 'o espaço entre o primeiro e o segundo pressionador'],
      execution: ['chegou ao portador sem fechar a opção de passe', 'encurtou por um caminho que deixou a saída livre', 'tentou acelerar o bote antes de bloquear o apoio'],
      consequence: ['o adversário escapou da primeira onda', 'o rival encontrou um companheiro livre', 'a equipe precisou correr de volta para recompor'],
    },
    PARTIAL: {
      focus: ['a infração dentro da área', 'a penalidade máxima', 'o contato que interrompeu a saída rival'],
      execution: ['forçou o adversário ao erro e conquistou a falta', 'pressionou até provocar o contato', 'levou o rival a cometer a infração'],
      consequence: ['o goleiro venceu a cobrança', 'o pênalti não terminou em gol', 'a vantagem não foi convertida'],
    },
  },
  intercept: {
    SUCCESS: {
      focus: ['o corpo do passador antes do toque', 'a trajetória que o adversário anunciou', 'a linha de passe entre os setores'],
      execution: ['deu o passo para dentro da linha', 'antecipou a intenção em vez de esperar a bola chegar', 'ocupou o espaço antes de o passe partir'],
      consequence: ['a bola ficou com você', 'a jogada rival terminou antes de avançar', 'a equipe recuperou a posse em posição útil'],
    },
    FAILURE: {
      focus: ['a linha de passe entre os setores', 'a mudança de ângulo do passador', 'o instante em que a bola deixou o pé rival'],
      execution: ['deu o passo depois que a bola já tinha saído', 'antecipou a intenção, mas não a trajetória', 'fechou a linha que o adversário já tinha abandonado'],
      consequence: ['o passe atravessou a zona', 'o rival encontrou o companheiro do outro lado', 'a interceptação não chegou a acontecer'],
    },
    PARTIAL: {
      focus: ['a penalidade dentro da área', 'a falta que interrompeu o avanço', 'o contato que resultou no pênalti'],
      execution: ['chegou primeiro e provocou a infração', 'antecipou o movimento e sofreu a falta', 'forçou a defesa a interromper a jogada'],
      consequence: ['a cobrança terminou defendida', 'o goleiro impediu o gol', 'a equipe não conseguiu converter a vantagem'],
    },
  },
  tackle: {
    SUCCESS: {
      focus: ['o toque um pouco mais longo do adversário', 'o instante em que a bola ficou exposta', 'a distância entre o portador e a cobertura'],
      execution: ['controlou a distância antes de entrar', 'esperou o momento em que a bola ficou vulnerável', 'fez o bote sem abandonar a cobertura'],
      consequence: ['a bola saiu limpa do duelo', 'o adversário perdeu a posse', 'a equipe recuperou sem abrir outro corredor'],
    },
    FAILURE: {
      focus: ['o toque do adversário antes do bote', 'a bola ainda protegida pelo corpo rival', 'a distância que o portador manteve do desarme'],
      execution: ['entrou antes de a bola ficar exposta', 'tentou o bote sem controlar a distância', 'chegou ao contato depois que o rival já tinha tocado'],
      consequence: ['o adversário manteve a posse', 'a entrada abriu um espaço para a progressão', 'a cobertura precisou corrigir a posição'],
    },
    PARTIAL: {
      focus: ['a falta dentro da área', 'a penalidade máxima', 'o contato que interrompeu o duelo'],
      execution: ['ganhou o contato que provocou a infração', 'forçou a defesa a parar a jogada', 'conquistou a falta em uma disputa na área'],
      consequence: ['o goleiro defendeu a cobrança', 'a penalidade não se transformou em gol', 'a cobrança terminou sem conversão'],
    },
  },
  block: {
    SUCCESS: {
      focus: ['o caminho entre a bola e a meta', 'a zona de finalização mais perigosa', 'o ângulo que o atacante tentava abrir'],
      execution: ['colocou o corpo na linha do chute', 'fechou o espaço antes de a finalização sair', 'protegeu a trajetória em vez de perseguir a bola'],
      consequence: ['a finalização encontrou o bloqueio', 'o adversário precisou procurar outro caminho', 'o perigo terminou longe do espaço mais vulnerável'],
    },
    FAILURE: {
      focus: ['o ângulo do chute', 'o espaço que restou entre o corpo e a bola', 'a mudança de direção do finalizador'],
      execution: ['chegou à linha depois de o chute mudar de ângulo', 'ajustou o corpo quando a bola já tinha saído', 'tentou fechar o espaço sem completar o movimento'],
      consequence: ['a finalização atravessou a zona', 'a bola passou pela fresta que restou', 'o bloqueio não conseguiu interromper o chute'],
    },
    PARTIAL: {
      focus: ['a falta dentro da área', 'a penalidade máxima', 'o contato que interrompeu a finalização'],
      execution: ['chegou ao lance e provocou a infração', 'forçou a defesa a interromper a jogada', 'conquistou o pênalti no contato'],
      consequence: ['o goleiro defendeu a cobrança', 'a vantagem não se transformou em gol', 'a cobrança terminou sem conversão'],
    },
  },
  aerial: {
    SUCCESS: {
      focus: ['o ponto de queda da bola', 'a posição antes de a disputa começar', 'a trajetória no instante em que a bola perdeu altura'],
      execution: ['ocupou o espaço antes do adversário', 'calculou o salto e chegou primeiro', 'ganhou a frente antes do contato'],
      consequence: ['o primeiro toque ficou com sua equipe', 'o rival perdeu a disputa pelo alto', 'a segunda bola pôde ser disputada em vantagem'],
    },
    FAILURE: {
      focus: ['o ponto de queda da bola', 'a posição que o adversário conquistou antes do salto', 'a mudança de trajetória no último instante'],
      execution: ['saltou sem ganhar a frente', 'calculou a queda antes de a bola mudar de direção', 'chegou à disputa depois do primeiro contato'],
      consequence: ['o adversário venceu pelo alto', 'a segunda bola ficou com o rival', 'a equipe perdeu a disputa por posição'],
    },
    PARTIAL: {
      focus: ['a falta dentro da área', 'a penalidade máxima', 'o contato que interrompeu a disputa'],
      execution: ['ganhou a posição e sofreu a infração', 'obrigou a defesa a interromper o duelo', 'conquistou a falta durante a disputa'],
      consequence: ['o goleiro venceu a cobrança', 'o pênalti não terminou em gol', 'a oportunidade foi defendida'],
    },
  },
  clearance: {
    SUCCESS: {
      focus: ['a zona segura longe do centro da área', 'o espaço atrás da primeira linha de pressão', 'a direção que afastava o perigo da meta'],
      execution: ['afastou a bola para o setor menos congestionado', 'escolheu a solução simples em vez de devolver para o centro', 'tirou a bola da zona de perigo'],
      consequence: ['a defesa ganhou tempo para respirar', 'o adversário precisou recomeçar de longe', 'a equipe conseguiu reorganizar suas linhas'],
    },
    FAILURE: {
      focus: ['o setor central ainda congestionado', 'a área que precisava ser esvaziada', 'a segunda bola perto da meta'],
      execution: ['deu um corte curto demais', 'devolveu a bola para a zona de pressão', 'afastou sem conseguir tirar a jogada da área'],
      consequence: ['o adversário recuperou a sobra', 'o perigo continuou perto da meta', 'a defesa não ganhou tempo para se reorganizar'],
    },
    PARTIAL: {
      focus: ['a penalidade máxima', 'a infração dentro da área', 'a falta que interrompeu o ataque'],
      execution: ['levou a disputa até o contato faltoso', 'provocou a interrupção da jogada', 'conquistou a penalidade'],
      consequence: ['a cobrança terminou defendida', 'o goleiro impediu o gol', 'a oportunidade não foi convertida'],
    },
  },
  'keeper-save': {
    SUCCESS: {
      focus: ['a direção do corpo do finalizador', 'o espaço entre a bola e o canto', 'o instante em que o atacante preparou a batida'],
      execution: ['esperou o chute antes de escolher o lado', 'reduziu o ângulo sem perder o equilíbrio', 'reagiu à batida em vez de antecipar o movimento'],
      consequence: ['a bola parou nas suas mãos', 'o gol foi evitado', 'a equipe conseguiu continuar no jogo'],
    },
    FAILURE: {
      focus: ['o canto que o atacante escondeu até o último toque', 'a direção da finalização', 'o espaço que restou junto à trave'],
      execution: ['reagiu depois de a bola já ter mudado de direção', 'escolheu o lado um instante tarde demais', 'não conseguiu alcançar o canto'],
      consequence: ['a finalização passou fora do seu alcance', 'a bola encontrou o espaço junto à trave', 'o adversário conseguiu marcar'],
    },
    PARTIAL: {
      focus: ['a penalidade máxima', 'a chance de defender o pênalti', 'a cobrança que decidiu o lance'],
      execution: ['chegou perto da bola e manteve a equipe na disputa', 'leu a cobrança, mas não conseguiu segurá-la por completo', 'evitou a conversão depois de a penalidade ser marcada'],
      consequence: ['o rebote ainda deixou a jogada viva', 'a equipe não conseguiu afastar o perigo por completo', 'o lance terminou sem controle total da bola'],
    },
  },
  'keeper-distribution': {
    SUCCESS: {
      focus: ['o espaço antes da recomposição adversária', 'o companheiro livre atrás da primeira pressão', 'o corredor que a equipe podia ocupar na saída'],
      execution: ['esperou a opção aparecer antes de repor', 'encontrou o passe que deu direção à saída', 'lançou a bola antes de o rival fechar o setor'],
      consequence: ['a equipe saiu da pressão com a posse', 'o ataque começou com espaço para avançar', 'o adversário precisou recuar para acompanhar a jogada'],
    },
    FAILURE: {
      focus: ['o corredor já ocupado pela pressão', 'o companheiro que ainda não tinha se liberado', 'a primeira linha de passe bloqueada'],
      execution: ['apressou a reposição antes de a opção se abrir', 'enviou a bola para o setor congestionado', 'tentou acelerar a saída sem confirmar o destino'],
      consequence: ['o adversário recuperou a posse', 'a equipe voltou a defender perto da própria área', 'a saída curta foi interrompida'],
    },
    PARTIAL: {
      focus: ['a penalidade máxima', 'a falta dentro da área', 'a infração que interrompeu a saída'],
      execution: ['colocou a equipe na situação de conquistar o pênalti', 'ajudou a provocar o contato faltoso', 'criou a situação que levou à penalidade'],
      consequence: ['o goleiro defendeu a cobrança', 'a vantagem não virou gol', 'a equipe não conseguiu converter a oportunidade'],
    },
  },
  'off-ball': {
    SUCCESS: {
      focus: ['o espaço entre as linhas', 'o intervalo entre lateral e zagueiro', 'a linha de passe que ainda não existia'],
      execution: ['atacou o corredor no tempo certo', 'se aproximou sem tirar a profundidade da jogada', 'fixou a marcação e abriu uma opção para o portador'],
      consequence: ['o companheiro ganhou uma alternativa clara', 'a equipe conseguiu avançar com mais espaço', 'a última linha precisou ajustar o posicionamento'],
    },
    FAILURE: {
      focus: ['o espaço que a equipe precisava ocupar', 'o momento em que o portador levantou a cabeça', 'a distância até a linha de passe'],
      execution: ['iniciou o movimento tarde demais', 'ocupou o mesmo corredor de um companheiro', 'não conseguiu se soltar da marcação'],
      consequence: ['a saída ficou sem uma opção clara', 'o defensor manteve a equipe longe do espaço', 'a jogada perdeu velocidade antes de avançar'],
    },
    PARTIAL: {
      focus: ['o espaço entre as linhas', 'o corredor que a defesa deixou', 'a distância entre o portador e a última linha'],
      execution: ['começou a corrida, mas precisou ajustar a direção', 'atraiu a marcação sem liberar totalmente o corredor', 'se apresentou como opção quando a linha já estava fechando'],
      consequence: ['a equipe manteve a posse, mas sem progredir', 'o companheiro precisou escolher outra saída', 'a movimentação ajudou a reorganizar o ataque'],
    },
  },
  general: {
    SUCCESS: {
      focus: ['o detalhe que o adversário deixou escapar', 'a necessidade de agir sem acrescentar risco', 'o tempo certo para executar a escolha'],
      execution: ['ajustou a ação ao que o lance pedia', 'escolheu o gesto necessário sem exagerar', 'executou sem dar ao rival tempo para reagir'],
      consequence: ['a jogada permaneceu sob controle', 'a equipe conservou a vantagem da situação', 'a ação encontrou o resultado que você procurava'],
    },
    FAILURE: {
      focus: ['o detalhe que mudou no último instante', 'o tempo curto para executar a escolha', 'a reação do adversário ao movimento'],
      execution: ['não conseguiu ajustar o gesto ao que a jogada pedia', 'executou quando o espaço já estava se fechando', 'precisou corrigir o movimento tarde demais'],
      consequence: ['o rival interrompeu a ação', 'a posse mudou de lado', 'a oportunidade escapou antes de ser aproveitada'],
    },
    PARTIAL: {
      focus: ['a penalidade máxima', 'a infração dentro da área', 'a falta que interrompeu a ação'],
      execution: ['ajudou a equipe a conquistar o pênalti', 'levou a defesa a cometer a infração', 'criou a situação que resultou na penalidade'],
      consequence: ['o goleiro defendeu a cobrança', 'a oportunidade terminou sem gol', 'a vantagem não foi convertida'],
    },
  },
};

const FAILURE_CONTEXTS: Record<NonNullable<DecisionOutcomeNarrationInput['failureContext']>, {
  frames: Array<(consequence: string) => string>;
  consequences: string[];
}> = {
  SHOT_SAVED: {
    frames: [
      (consequence) => `A jogada chegou à finalização, mas ${consequence}.`,
      (consequence) => `O último gesto encontrou resistência: ${consequence}.`,
    ],
    consequences: [
      'o goleiro leu a batida e fechou o ângulo',
      'a zaga ganhou a frente e bloqueou a conclusão',
      'o arqueiro alcançou a trajetória antes de a bola cruzar a linha',
    ],
  },
  SHOT_OFF_TARGET: {
    frames: [
      (consequence) => `A finalização saiu, mas ${consequence}.`,
      (consequence) => `O espaço apareceu por um instante, mas ${consequence}.`,
    ],
    consequences: [
      'a bola passou rente à trave, mas pelo lado de fora',
      'a batida ganhou altura demais e saiu por cima',
      'o chute cruzou a linha de fundo sem obrigar o goleiro a intervir',
    ],
  },
  PENALTY_NOT_WON: {
    frames: [
      (consequence) => `A tentativa de conquistar a penalidade não convenceu: ${consequence}.`,
      (consequence) => `O contato não interrompeu a jogada; ${consequence}.`,
    ],
    consequences: [
      'o defensor se manteve de pé e retomou a posição',
      'a defesa fechou o caminho sem cometer a infração',
      'a jogada prosseguiu sem a falta que você procurava',
    ],
  },
  OPPONENT_SCORED: {
    frames: [
      (consequence) => `A última barreira não se fechou a tempo: ${consequence}.`,
      (consequence) => `O lance escapou do controle defensivo, e ${consequence}.`,
    ],
    consequences: [
      'o adversário aproveitou o espaço e concluiu a jogada',
      'a equipe rival encontrou o caminho para finalizar em gol',
      'a bola chegou à área antes da recomposição e terminou na rede',
    ],
  },
  DISTRIBUTION_LOST: {
    frames: [
      (consequence) => `A saída não encontrou continuidade: ${consequence}.`,
      (consequence) => `A primeira bola não tirou a equipe da pressão; ${consequence}.`,
    ],
    consequences: [
      'o adversário recuperou a bola antes de um companheiro alcançar a reposição',
      'a equipe rival ganhou a posse ainda no meio-campo',
      'o passe caiu no setor ocupado e o rival retomou o ataque',
    ],
  },
};

const VOICE_INSIGHTS: Record<keyof PlayerStats, string[]> = {
  attacking: [
    'A chance não esperava por ninguém; era preciso decidir antes que a defesa fechasse.',
    'O goleiro tinha um instante para reagir. Você procurou tirar esse tempo dele.',
    'A finalização começou na escolha do espaço, não no chute.',
    'O corpo já estava preparado para atacar a bola quando a oportunidade apareceu.',
  ],
  creativity: [
    'Você viu o movimento que ainda estava se formando.',
    'A linha de passe não estava aberta por acaso; você a encontrou antes da cobertura.',
    'A bola só precisava chegar onde o companheiro ainda ia estar.',
    'Você leu o intervalo entre duas decisões da defesa.',
    'O passe começou na leitura do movimento, não no momento do toque.',
  ],
  defending: [
    'Antes da bola, veio o sinal: o apoio do pé, o quadril e a direção do olhar.',
    'O adversário entregou a intenção no próprio movimento; restava chegar primeiro.',
    'Você acompanhou a jogada sem perder a referência de quem poderia receber.',
    'A defesa dependeu de um passo no tempo certo, não de correr atrás do lance.',
  ],
  technical: [
    'O detalhe estava no primeiro contato: um toque a mais mudaria toda a jogada.',
    'Seu corpo precisava chegar equilibrado para que a bola obedecesse ao gesto.',
    'A precisão apareceu na distância entre a bola e o próximo movimento.',
    'Não era questão de força. O controle dependia do ângulo e do tempo do toque.',
  ],
  tactical: [
    'Você considerou o que aconteceria depois do primeiro gesto, não apenas a disputa imediata.',
    'O ritmo da jogada mudou; insistir na mesma solução seria entregar a iniciativa.',
    'A posição dos companheiros e a distância entre as linhas contavam tanto quanto a bola.',
    'Você escolheu pensando no equilíbrio da equipe quando a jogada terminasse.',
  ],
  stamina: [
    'Você manteve intensidade mesmo com o jogo avançando.',
    'A resistência ajudou a repetir o esforço sem perder o tempo da jogada.',
    'O fôlego sustentou a pressão até o fim do lance.',
  ],
};

const OUTCOME_FRAMES: Record<DecisionNarrationResult, Array<(focus: string, execution: string, consequence: string) => string>> = {
  SUCCESS: [
    (focus, execution, consequence) => `A vantagem nasceu da leitura de ${focus}. Você ${execution}; ${consequence}.`,
    (focus, execution, consequence) => `Você percebeu ${focus} antes da marcação. ${capitalize(execution)}; ${consequence}.`,
    (focus, execution, consequence) => `O espaço decisivo era ${focus}. Você ${execution}; ${consequence}.`,
  ],
  FAILURE: [
    (focus, execution, consequence) => `A leitura apontou para ${focus}, mas ${execution}; ${consequence}.`,
    (_focus, execution, consequence) => `O erro apareceu no detalhe: ${execution}; ${consequence}.`,
    (focus, execution, consequence) => `O adversário ganhou o instante em que ${focus}. ${capitalize(execution)}; ${consequence}.`,
  ],
  PARTIAL: [
    (_focus, execution, consequence) => `Você ${execution}; ${consequence}.`,
    (_focus, execution, consequence) => `A ação produziu um efeito, mas não encerrou o lance: ${execution}; ${consequence}.`,
  ],
};

function capitalize(value: string): string {
  return value.length ? value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1) : value;
}

function contractPortuguesePrepositions(value: string): string {
  const contractions: Record<string, Record<string, string>> = {
    em: { o: 'no', a: 'na', os: 'nos', as: 'nas' },
    de: { o: 'do', a: 'da', os: 'dos', as: 'das' },
    a: { o: 'ao', a: 'à', os: 'aos', as: 'às' },
    por: { o: 'pelo', a: 'pela', os: 'pelos', as: 'pelas' },
  };
  return value.replace(/\b(em|de|a|por)\s+(o|a|os|as)\b/gi, (_match, preposition: string, article: string) => {
    const contracted = contractions[preposition.toLocaleLowerCase('pt-BR')][article.toLocaleLowerCase('pt-BR')];
    return /^[A-ZÀ-Ý]/.test(preposition) ? capitalize(contracted) : contracted;
  });
}

function resolveActionFamily(actionKey: string, label: string): ActionFamily {
  const key = `${actionKey} ${label}`.toLocaleLowerCase('pt-BR');
  if (key.includes('gk-penalty') || key.includes('gk-diving') || key.includes('gk-rush') || key.includes('keeper-rush') || key.includes('keeper-set') || key.includes('keeper-claim') || key.includes('sair para abafar') || key.includes('fechar o canto')) return 'keeper-save';
  if (key.includes('gk-distribution') || key.includes('gk-quick-launch') || key.includes('keeper-distribution') || key.includes('keeper-quick-launch') || key.includes('repor') || key.includes('lançamento')) return 'keeper-distribution';
  if (key.includes('through-pass') || key.includes('passe vertical') || key.includes('enfiar um passe')) return 'through-pass';
  if (key.includes('cross') || key.includes('cruzar')) return 'cross';
  if (key.includes('switch-play') || key.includes('inverter') || key.includes('lado oposto')) return 'switch-play';
  if (key.includes('hold-up') || key.includes('proteger a posse') || key.includes('proteger a bola') || key.includes('manter a jogada')) return 'possession';
  if (key.includes('dribble') || key.includes('drible') || key.includes('um contra um')) return 'dribble';
  if (key.includes('carry') || key.includes('conduz') || key.includes('carregar a bola')) return 'carry';
  if (key.includes('press') || key.includes('pressionar') || key.includes('pressiona') || key.includes('fechar a linha')) return 'press';
  if (key.includes('intercept') || key.includes('antecipar') || key.includes('trajetória da bola')) return 'intercept';
  if (key.includes('tackle') || key.includes('desarmar') || key.includes('dar o bote')) return 'tackle';
  if (key.includes('block') || key.includes('bloquear') || key.includes('bloqueio') || key.includes('linha do chute')) return 'block';
  if (key.includes('aerial') || key.includes('second-ball') || key.includes('segunda bola') || key.includes('disputa pelo alto')) return 'aerial';
  if (key.includes('clearance') || key.includes('afastar') || key.includes('tirar a bola da área')) return 'clearance';
  if (key.includes('attack-space') || key.includes('offer-support') || key.includes('create-lane') || key.includes('protect-shape') || key.includes('step-forward')) return 'off-ball';
  return 'general';
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Creates an original, attribute-voiced reaction for every resolved choice.
 * Selection is deterministic and local: it does not call an LLM, use the
 * network, or consume another random number from the match simulation.
 */
export function generateDecisionOutcomeNarration(input: DecisionOutcomeNarrationInput): string {
  const family = resolveActionFamily(input.actionKey, input.actionLabel);
  const grammar = ACTION_GRAMMAR[family][input.result];
  const signature = [
    input.result,
    input.actionKey,
    input.actionLabel,
    input.statKey,
    input.minute,
    input.margin,
    input.ownGoals,
    input.opponentGoals,
    input.failureContext ?? '',
  ].join('|');
  const choose = <T,>(values: T[], slot: string): T => values[stableHash(`${signature}|${slot}`) % values.length];
  const focus = choose(grammar.focus, 'focus');
  const execution = choose(grammar.execution, 'execution');
  const consequence = choose(grammar.consequence, 'consequence');
  const frame = choose(OUTCOME_FRAMES[input.result], 'frame');
  const insight = choose(VOICE_INSIGHTS[input.statKey], 'voice');
  const voice = ATTRIBUTE_VOICES[input.statKey];
  const lateChase = input.minute >= 75 && input.ownGoals < input.opponentGoals;
  const lateLead = input.minute >= 75 && input.ownGoals > input.opponentGoals;
  let contextualLine = '';

  if (input.result === 'SUCCESS') {
    contextualLine = lateChase
      ? 'O relógio já cobrava uma resposta; essa ação manteve a equipe viva na partida.'
      : lateLead && ['possession', 'press', 'intercept', 'tackle', 'block', 'clearance'].includes(family)
        ? 'Com a vantagem no placar, evitar o caminho mais perigoso também fazia parte da jogada.'
        : input.margin <= 1
          ? 'O teste passou no limite: mais um pequeno atraso, e a oportunidade teria escapado.'
          : input.margin >= 6
            ? 'A execução foi tão clara quanto a leitura que a colocou em movimento.'
            : '';
  } else if (input.result === 'FAILURE') {
    contextualLine = lateChase
      ? 'Com o relógio contra a equipe, a perda pesa ainda mais: a próxima oportunidade terá de ser construída depressa.'
      : lateLead
        ? 'A falha devolveu ao adversário uma oportunidade de crescer no jogo justamente quando a equipe tentava controlar o ritmo.'
        : input.margin >= -2
          ? 'A intenção chegou perto do resultado, mas o instante da execução não acompanhou a leitura.'
          : '';
  }

  const failureContext = input.result === 'FAILURE' && input.failureContext
    ? FAILURE_CONTEXTS[input.failureContext]
    : undefined;
  const composedAction = failureContext
    ? choose(failureContext.frames, 'failure-frame')(choose(failureContext.consequences, 'failure-consequence'))
    : frame(focus, execution, consequence);
  return contractPortuguesePrepositions(`${voice} — ${insight} ${composedAction}${contextualLine ? ` ${contextualLine}` : ''}`);
}

/** Backwards-compatible helper for callers that specifically request success commentary. */
export function generateDecisionSuccessNarration(input: DecisionNarrationInput): string {
  return generateDecisionOutcomeNarration({ ...input, result: 'SUCCESS' });
}
