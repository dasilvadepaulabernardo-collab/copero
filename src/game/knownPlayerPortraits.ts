/**
 * Curated player image sources keyed by normalized exact player name.
 * Use only when the source identifies the same footballer unambiguously.
 */
const CURATED_PLAYER_PORTRAIT_URLS: Record<string, string> = {
  // Murillo Santiago Costa dos Santos — Nottingham Forest, SofaScore player ID 1199282.
  murillo: 'https://img.sofascore.com/api/v1/player/1199282/image',
};

function normalizePlayerName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getKnownPlayerPortraitUrl(playerName: string): string | null {
  return CURATED_PLAYER_PORTRAIT_URLS[normalizePlayerName(playerName)] ?? null;
}
