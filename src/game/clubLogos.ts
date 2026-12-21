import { CLUBS, CONTINENTAL_RIVALS } from './clubs';
import type { Club } from './types';

/**
 * Stable public crest images supplied by football-data.org's crest CDN.
 * The ID-to-club mapping is kept explicit so no wrong badge is inferred from a name.
 */
const FOOTBALL_DATA_TEAM_IDS: Record<string, number> = {
  'manchester-city': 65,
  arsenal: 57,
  liverpool: 64,
  chelsea: 61,
  'manchester-united': 66,
  tottenham: 73,
  newcastle: 67,
  'aston-villa': 58,
  'inter-milao': 108,
  milan: 98,
  juventus: 109,
  napoli: 113,
  atalanta: 102,
  roma: 100,
  lazio: 110,
  fiorentina: 99,
  psg: 524,
  marseille: 516,
  monaco: 548,
  lille: 521,
  lyon: 523,
  nice: 522,
  lens: 546,
  rennes: 529,
  'real-madrid': 86,
  barcelona: 81,
  'atletico-madrid': 78,
  'athletic-bilbao': 77,
  'real-sociedad': 92,
  villarreal: 94,
  'real-betis': 90,
  sevilla: 559,
  'bayern-munique': 5,
  'bayer-leverkusen': 3,
  'borussia-dortmund': 4,
  'rb-leipzig': 721,
  stuttgart: 10,
  'eintracht-frankfurt': 19,
  gladbach: 18,
  'werder-bremen': 12,
  'boca-juniors': 2061,
};

/** Direct crest sources for Brazilian clubs whose TheSportsDB records have no badge.
 * Barra's current crest is served from FootyLogos' transparent-preview CDN; the
 * Operário crest uses the site's direct high-resolution crest endpoint.
 */
const STATIC_CLUB_CREST_URLS: Record<string, string> = {
  // Official Premier League crest asset for Nottingham Forest (club ID 17).
  'nottingham-forest': 'https://resources.premierleague.com/premierleague25/badges-alt/17.svg',
  'barra-sc': 'https://www.footylogos.com/dls/logo/barra.png',
  'operario-pr': 'https://www.footylogos.com/dls/logo/operario-ferroviario.png',
};

const SPORTSDB_COUNTRY_NAMES: Record<string, string[]> = {
  Brasil: ['Brazil'],
  Inglaterra: ['England', 'United Kingdom'],
  Itália: ['Italy'],
  França: ['France'],
  Espanha: ['Spain'],
  Alemanha: ['Germany'],
  Argentina: ['Argentina'],
};

const THESPORTSDB_SEARCH: Record<string, { query: string; country: string }> = {
  flamengo: { query: 'Flamengo', country: 'Brazil' },
  palmeiras: { query: 'Palmeiras', country: 'Brazil' },
  botafogo: { query: 'Botafogo', country: 'Brazil' },
  'atletico-mg': { query: 'Atletico Mineiro', country: 'Brazil' },
  'sao-paulo': { query: 'Sao Paulo FC', country: 'Brazil' },
  internacional: { query: 'SC Internacional', country: 'Brazil' },
  gremio: { query: 'Gremio FBPA', country: 'Brazil' },
  corinthians: { query: 'Corinthians', country: 'Brazil' },
  'river-plate': { query: 'River Plate', country: 'Argentina' },
  // Explicit search names for recently added European clubs.
  'coventry-city': { query: 'Coventry City', country: 'England' },
  'hull-city': { query: 'Hull City', country: 'England' },
  'ipswich-town': { query: 'Ipswich Town', country: 'England' },
  'nottingham-forest': { query: 'Nottingham Forest', country: 'England' },
  'le-mans': { query: 'Le Mans FC', country: 'France' },
  'paris-fc': { query: 'Paris FC', country: 'France' },
  'koln': { query: '1. FC Koln', country: 'Germany' },
  'hamburger-sv': { query: 'Hamburger SV', country: 'Germany' },
  'union-berlin': { query: 'Union Berlin', country: 'Germany' },
  'elversberg': { query: 'SV Elversberg', country: 'Germany' },
};

const MEMORY_CACHE = new Map<string, Promise<string | null>>();
const STORAGE_KEY = 'copeiro-club-crests-v1';

type SportsDbTeam = {
  strTeam?: string | null;
  strSport?: string | null;
  strCountry?: string | null;
  strBadge?: string | null;
};

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Resolves the local-language country names used in the club catalog to the
 * English country labels returned by TheSportsDB. Keeping this explicit avoids
 * silently filtering out every newly added European club crest. */
export function getSportsDbSearchProfile(club: Club): { query: string; countries: string[] } {
  const override = THESPORTSDB_SEARCH[club.id];
  const query = override?.query ?? club.name;
  const countries = override
    ? [override.country]
    : (SPORTSDB_COUNTRY_NAMES[club.country] ?? [club.country]);
  return { query, countries };
}

function readStoredBadges(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
  } catch {
    return {};
  }
}

function storeBadge(clubId: string, url: string): void {
  try {
    const current = readStoredBadges();
    current[clubId] = url;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage can be unavailable in private browsing; in-memory caching still works.
  }
}

export function getStaticClubCrestUrl(clubId: string): string | null {
  const explicitUrl = STATIC_CLUB_CREST_URLS[clubId];
  if (explicitUrl) return explicitUrl;
  const teamId = FOOTBALL_DATA_TEAM_IDS[clubId];
  return teamId ? `https://crests.football-data.org/${teamId}.png` : null;
}

export function hasDynamicClubCrestLookup(clubId: string): boolean {
  const club = CLUBS.find((entry) => entry.id === clubId) ?? CONTINENTAL_RIVALS.find((entry) => entry.id === clubId);
  return Boolean(THESPORTSDB_SEARCH[clubId] || (club && SPORTSDB_COUNTRY_NAMES[club.country]));
}

async function searchSportsDbBadge(club: Club): Promise<string | null> {
  const search = getSportsDbSearchProfile(club);
  if (typeof window === 'undefined') return null;

  const stored = readStoredBadges()[club.id];
  if (stored?.startsWith('https://')) return stored;

  const url = `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(search.query)}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const payload = await response.json() as { teams?: SportsDbTeam[] | null };
    const expectedCountries = new Set(search.countries.map(normalize));
    const requested = normalize(search.query);
    const teams = (payload.teams ?? [])
      .filter((team) => typeof team.strBadge === 'string' && team.strBadge.startsWith('https://'))
      .filter((team) => !team.strSport || normalize(team.strSport) === 'soccer')
      .filter((team) => !team.strCountry || expectedCountries.has(normalize(team.strCountry)));

    teams.sort((a, b) => {
      const aName = normalize(a.strTeam ?? '');
      const bName = normalize(b.strTeam ?? '');
      const score = (name: string) => name === requested ? 0 : name.includes(requested) || requested.includes(name) ? 1 : 2;
      return score(aName) - score(bName);
    });

    const badge = teams[0]?.strBadge ?? null;
    if (badge) storeBadge(club.id, badge);
    return badge;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function resolveClubCrestUrl(club: Club): Promise<string | null> {
  const staticUrl = getStaticClubCrestUrl(club.id);
  if (staticUrl) return Promise.resolve(staticUrl);
  const existing = MEMORY_CACHE.get(club.id);
  if (existing) return existing;
  const request = searchSportsDbBadge(club).then((url) => {
    // Do not cache misses: a temporary CDN/API failure must not permanently
    // leave a generated club without its crest for the rest of the session.
    if (!url) MEMORY_CACHE.delete(club.id);
    return url;
  }).catch(() => {
    MEMORY_CACHE.delete(club.id);
    return null;
  });
  MEMORY_CACHE.set(club.id, request);
  return request;
}
