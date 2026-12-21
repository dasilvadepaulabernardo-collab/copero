import { getClubById, getLeagueMeta } from './clubs';
import {
  CareerLore,
  CareerLoreChapter,
  CareerState,
} from './types';

interface CareerLoreOriginResponse {
  origin: string;
  personality: string;
  ambition: string;
  summary: string;
  chapterTitle: string;
  chapterBody: string;
  openThreads: string[];
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validThreads(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 180))
    .filter(Boolean)
    .slice(0, 4);
}

function careerPayload(career: CareerState) {
  const club = getClubById(career.clubId);
  const league = getLeagueMeta(club.leagueId);
  return {
    playerName: career.playerName,
    nationality: career.nationality,
    naturalidade: career.naturalidade,
    preferredFoot: career.preferredFoot,
    height: career.height,
    birthDate: career.birthDate,
    agentName: career.agentName,
    position: career.position,
    archetype: career.archetype,
    age: career.age,
    season: career.season,
    round: career.round,
    club: club.name,
    clubCity: club.city,
    league: league.name,
    stats: career.stats,
    careerMatches: career.careerMatches,
    careerMinutesPlayed: career.careerMinutesPlayed,
    careerGoals: career.careerGoals,
    careerAssists: career.careerAssists,
    seasonMatches: career.seasonMatches,
    seasonGoals: career.seasonGoals,
    seasonAssists: career.seasonAssists,
    trophies: career.trophies.slice(-8).map((trophy) => ({
      name: trophy.name,
      season: trophy.season,
      competition: trophy.competition,
    })),
    recentForm: career.recentForm.slice(-5),
  };
}

async function postJson<T>(url: string, body: unknown): Promise<T | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

function isOriginResponse(value: unknown): value is CareerLoreOriginResponse {
  if (!isRecord(value)) return false;
  return ['origin', 'personality', 'ambition', 'summary', 'chapterTitle', 'chapterBody']
    .every((key) => typeof value[key] === 'string') &&
    Array.isArray(value.openThreads);
}


export async function generateCareerOrigin(career: CareerState): Promise<CareerLore | null> {
  const response = await postJson<unknown>('/api/career-lore/origin', {
    career: careerPayload(career),
  });
  if (!isOriginResponse(response)) return null;

  const origin = cleanText(response.origin, 1500);
  const personality = cleanText(response.personality, 280);
  const ambition = cleanText(response.ambition, 280);
  const summary = cleanText(response.summary, 900);
  const title = cleanText(response.chapterTitle, 100);
  const body = cleanText(response.chapterBody, 1300);
  if (!origin || !personality || !ambition || !summary || !title || !body) return null;

  const chapter: CareerLoreChapter = {
    id: `origin-${career.id}`,
    season: career.season,
    age: career.age,
    title,
    body,
    source: 'AI',
  };

  return {
    origin,
    personality,
    ambition,
    summary,
    chapters: [chapter],
    openThreads: validThreads(response.openThreads),
    lastUpdatedMatch: career.careerMatches,
    generatedByAI: true,
  };
}

function formatPlayerName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return 'O jogador';
  return trimmed.toLocaleLowerCase('pt-BR').replace(/(^|[\s-])([\p{L}])/gu, (_match, separator: string, letter: string) =>
    `${separator}${letter.toLocaleUpperCase('pt-BR')}`
  );
}

function stableTextIndex(seed: string, length: number): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % Math.max(1, length);
}

function describePosition(position: CareerState['position']): string {
  const labels: Record<CareerState['position'], string> = {
    ATA: 'atacante',
    MEI: 'meia',
    VOL: 'volante',
    ZAG: 'zagueiro',
    GOL: 'goleiro',
  };
  return labels[position];
}

function getAttributeProfile(career: CareerState): {
  strongest: keyof CareerState['stats'];
  second: keyof CareerState['stats'];
  strongestLabel: string;
  secondLabel: string;
  strongestValue: number;
  secondValue: number;
  strongestTrait: string;
  secondTrait: string;
} {
  const labels: Record<keyof CareerState['stats'], string> = {
    attacking: 'Shooting',
    creativity: 'Passing',
    defending: 'Defending',
    technical: 'Dribbling',
    tactical: 'Intensity',
    stamina: 'Stamina',
  };
  const traits: Record<keyof CareerState['stats'], string> = {
    attacking: 'finalizar com precisão, atacar a área e transformar oportunidades em gols',
    creativity: 'encontrar linhas de passe, conectar setores e servir companheiros em condição de finalizar',
    defending: 'antecipar movimentos, disputar a bola e proteger os espaços à frente da defesa',
    technical: 'superar adversários no um contra um, conduzir sob pressão e proteger a bola',
    tactical: 'pressionar, disputar cada ação e sustentar o ritmo competitivo da equipe',
    stamina: 'manter a capacidade física, recuperar entre jogos e repetir esforços até o fim',
  };
  const ranked = (Object.keys(career.stats) as Array<keyof CareerState['stats']>)
    .sort((a, b) => career.stats[b] - career.stats[a]);
  const strongest = ranked[0];
  const second = ranked[1];
  return {
    strongest,
    second,
    strongestLabel: labels[strongest],
    secondLabel: labels[second],
    strongestValue: career.stats[strongest],
    secondValue: career.stats[second],
    strongestTrait: traits[strongest],
    secondTrait: traits[second],
  };
}

function buildLocalOriginText(career: CareerState, playerName: string): string {
  const currentClub = getClubById(career.clubId);
  const completedSeasons = [...(career.history ?? [])].sort((a, b) => a.season - b.season);
  const stints = [...(career.clubStints ?? [])].sort((a, b) => a.startSeason - b.startSeason);
  const firstClubId = stints[0]?.clubId ?? completedSeasons[0]?.clubId ?? career.clubId;
  const firstClub = getClubById(firstClubId);
  const clubNames = [...new Set(stints.map((stint) => stint.clubName).filter(Boolean))];
  if (clubNames.length === 0) clubNames.push(firstClub.name);
  if (clubNames[clubNames.length - 1] !== currentClub.name) clubNames.push(currentClub.name);

  const birthplace = career.naturalidade?.trim() || career.nationality || 'sua cidade de origem';
  const openingVariants = [
    `Natural de ${birthplace}, ${playerName} encontrou no futebol profissional uma oportunidade de transformar sua relação com o jogo em uma carreira. O primeiro vínculo foi com o ${firstClub.name}, onde começou a disputar espaço no elenco principal.`,
    `A história de ${playerName} começa em ${birthplace}. O caminho até o futebol profissional passou pelo ${firstClub.name}, primeiro clube registrado em sua trajetória e ponto de partida da carreira.`,
    `${birthplace} é o ponto de origem de ${playerName}; o primeiro passo no futebol profissional veio com o ${firstClub.name}. Foi ali que começou a passagem do projeto de jogador para a rotina de uma carreira competitiva.`,
  ];
  const seed = `${career.id}|${career.playerName}|${career.naturalidade}|${career.clubId}|${career.careerMatches}`;
  const opening = openingVariants[stableTextIndex(seed, openingVariants.length)];

  const previousClubs = clubNames.slice(0, -1);
  const journeyText = clubNames.length > 1
    ? previousClubs.length === 1
      ? `Depois de começar no ${previousClubs[0]}, a carreira levou ${playerName} ao ${currentClub.name}, seu atual clube.`
      : `Depois de defender ${previousClubs.slice(0, -1).join(', ')} e ${previousClubs[previousClubs.length - 1]}, a carreira chegou ao ${currentClub.name}.`
    : `O ${currentClub.name} segue como o principal endereço de sua trajetória profissional até aqui.`;

  const contributions = [
    career.careerGoals > 0 ? `${career.careerGoals} gol${career.careerGoals === 1 ? '' : 's'}` : '',
    career.careerAssists > 0 ? `${career.careerAssists} assistência${career.careerAssists === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' e ');
  const average = career.careerMatches > 0
    ? Number((career.careerRatingSum / career.careerMatches).toFixed(1))
    : undefined;
  const progressText = career.careerMatches > 0
    ? `Até agora, somou ${career.careerMatches} partidas${contributions ? `, com ${contributions}` : ''}${average !== undefined ? ` e média ${average.toFixed(1)}` : ''}. Esses números ajudam a explicar como sua presença foi crescendo ao longo das temporadas.`
    : `${playerName}, aos ${career.age} anos, começa a construir seu histórico como ${describePosition(career.position)}; os primeiros jogos profissionais ainda vão definir o rumo dessa história.`;

  const firstSeason = completedSeasons[0];
  const firstSeasonText = firstSeason && firstSeason.clubName !== firstClub.name
    ? `A primeira temporada registrada foi disputada pelo ${firstSeason.clubName}, aos ${firstSeason.age} anos.`
    : '';

  return [opening, journeyText, firstSeasonText, progressText].filter(Boolean).join(' ');
}

function buildLocalPersonalityText(career: CareerState, playerName: string): string {
  const profile = getAttributeProfile(career);
  const archetypeTraits: Record<CareerState['archetype'], string> = {
    COPEIRO: 'buscar protagonismo quando a partida ganha peso e não se esconder dos momentos decisivos',
    ARTILHEIRO: 'orientar seus movimentos para a área e procurar o momento de finalizar',
    MAESTRO: 'dar ritmo à equipe, conectar os setores e procurar soluções com a bola',
    MURALHA: 'priorizar a proteção do time, a leitura do perigo e a disputa defensiva',
  };
  const archetypeNames: Record<CareerState['archetype'], string> = {
    COPEIRO: 'copeiro',
    ARTILHEIRO: 'artilheiro',
    MAESTRO: 'maestro',
    MURALHA: 'muralha',
  };
  const openingVariants = [
    `Em campo, ${playerName} se destaca primeiro por ${profile.strongestTrait}.`,
    `O retrato técnico de ${playerName} começa por ${profile.strongestTrait}.`,
    `A principal marca de ${playerName} aparece na maneira de ${profile.strongestTrait}.`,
  ];
  const seed = `${career.id}|personality|${profile.strongest}|${profile.second}|${career.archetype}`;
  const opening = openingVariants[stableTextIndex(seed, openingVariants.length)];
  const support = `A ${profile.secondLabel.toLocaleLowerCase('pt-BR')} também participa desse perfil: ${profile.secondTrait}.`;
  const attributes = `Hoje, seus pontos mais fortes são ${profile.strongestLabel} (${profile.strongestValue}) e ${profile.secondLabel} (${profile.secondValue}).`;
  const archetype = `O arquétipo ${archetypeNames[career.archetype]} acrescenta uma tendência a ${archetypeTraits[career.archetype]}.`;
  return [opening, support, attributes, archetype].join(' ');
}

function buildLocalAmbitionText(career: CareerState, playerName: string): string {
  const currentClub = getClubById(career.clubId);
  const currentStint = [...(career.clubStints ?? [])]
    .reverse()
    .find((stint) => stint.clubId === career.clubId && stint.isCurrent) ??
    [...(career.clubStints ?? [])].reverse().find((stint) => stint.clubId === career.clubId);
  const recentlyArrived = Boolean(currentStint && currentStint.startSeason >= career.season && currentStint.matches < 5 && career.careerMatches > currentStint.matches);
  const profile = getAttributeProfile(career);

  let immediateGoal: string;
  if (career.careerMatches === 0) {
    immediateGoal = `ganhar seus primeiros minutos regulares no ${currentClub.name} e transformar as oportunidades iniciais em espaço no elenco`;
  } else if (recentlyArrived) {
    immediateGoal = `se adaptar ao ${currentClub.name}, conquistar a confiança da comissão técnica e estabelecer seu lugar na equipe`;
  } else if (career.motmCount >= 3 || career.trophies.length > 0) {
    immediateGoal = `manter a influência que já conquistou no ${currentClub.name} e ajudar o clube a disputar novos objetivos`;
  } else {
    immediateGoal = `consolidar sua participação no ${currentClub.name} e transformar boas atuações em regularidade ao longo da temporada`;
  }

  const developmentGoal: Record<keyof CareerState['stats'], string> = {
    attacking: 'melhorar a qualidade das finalizações e converter chances em gols',
    creativity: 'ampliar a qualidade dos passes e encontrar companheiros entre as linhas',
    defending: 'tornar a leitura defensiva uma presença constante na proteção da equipe',
    technical: 'usar o drible para superar a marcação e criar vantagem em situações de um contra um',
    tactical: 'aumentar a intensidade da pressão e competir com consistência em cada disputa',
    stamina: 'preservar energia ao longo da partida e recuperar melhor entre os jogos',
  };
  const positionalGoal: Record<CareerState['position'], string> = {
    ATA: 'ser reconhecido como atacante decisivo',
    MEI: 'se tornar uma referência na criação e ligação entre setores',
    VOL: 'ser um volante confiável na recuperação e na saída de bola',
    ZAG: 'se firmar como zagueiro de segurança e leitura',
    GOL: 'construir reputação como goleiro decisivo e regular',
  };

  return `O próximo passo de ${playerName} é ${immediateGoal}. Para isso, precisa ${developmentGoal[profile.strongest]} e ${positionalGoal[career.position]}.`;
}

export function buildFallbackCareerLore(career: CareerState): CareerLore {
  const playerName = formatPlayerName(career.playerName);
  const origin = buildLocalOriginText(career, playerName);
  const personality = buildLocalPersonalityText(career, playerName);
  const ambition = buildLocalAmbitionText(career, playerName);
  const summary = `${playerName} constrói sua trajetória no ${getClubById(career.clubId).name}, com um perfil técnico definido por ${getAttributeProfile(career).strongestLabel.toLocaleLowerCase('pt-BR')} e pelos desafios da temporada atual.`;
  const chapterBody = [origin, personality, ambition].join(' ');
  const currentClub = getClubById(career.clubId);
  const profile = getAttributeProfile(career);

  return {
    origin,
    personality,
    ambition,
    summary,
    chapters: [{
      id: `origin-${career.id}`,
      season: career.season,
      age: career.age,
      title: career.careerMatches > 0 ? 'O caminho até aqui' : 'O primeiro passo profissional',
      body: chapterBody,
      source: 'LOCAL',
    }],
    openThreads: [
      `Como ${playerName} vai transformar ${profile.strongestLabel.toLocaleLowerCase('pt-BR')} em impacto constante no ${currentClub.name}`,
      career.careerMatches === 0
        ? 'Conquistar os primeiros minutos e encontrar espaço no elenco profissional'
        : `Definir o próximo marco da carreira na posição ${describePosition(career.position)}`,
    ],
    lastUpdatedMatch: career.careerMatches,
    generatedByAI: false,
    localProfileVersion: 3,
  };
}
