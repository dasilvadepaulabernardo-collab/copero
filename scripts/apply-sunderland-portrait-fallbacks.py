#!/usr/bin/env python3
"""Add exact, verified Wikimedia portrait fallbacks for three Sunderland players.

Run from the Copero project root:
    python scripts/apply-sunderland-portrait-fallbacks.py

Only src/server/api.ts is modified. The existing portrait component will fetch the
selected URL through the same-origin proxy and save a PNG in the browser's cache.
"""
from pathlib import Path

API_PATH = Path(__file__).resolve().parents[1] / "src" / "server" / "api.ts"

PORTRAITS_BLOCK = """  // Exact verified images for Sunderland players whose generic provider lookup returned no result.
  // Wikimedia Commons files are used because each file page identifies the depicted player.
  const CURATED_PLAYER_PORTRAITS: Readonly<Record<string, string>> = {
    'dan ballard': 'https://upload.wikimedia.org/wikipedia/commons/4/40/Daniel_Ballard_Leeds_v_Sunderland_30_July_2026-141_%28cropped%29.jpg',
    'archie lightfoot': 'https://upload.wikimedia.org/wikipedia/commons/c/cb/Archie_Lightfoot_Leeds_v_Sunderland_30_July_2026-016.jpg',
    'jenson jones': 'https://upload.wikimedia.org/wikipedia/commons/5/58/Jenson_Jones_Leeds_v_Sunderland_30_July_2026-191.jpg',
  };

"""

NORMALIZE_ANCHOR = """  const normalizePlayerName = (value: string) => value
    .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .toLocaleLowerCase('en-US').replace(/[^a-z0-9 ]/g, ' ').replace(/\\s+/g, ' ').trim();
"""

HANDLER_ANCHOR = """    const key = normalizePlayerName(name);
    const forceRefresh = req.query.refresh === '1';
"""

HANDLER_REPLACEMENT = """    const key = normalizePlayerName(name);
    const curatedPortraitUrl = safePortraitUrl(CURATED_PLAYER_PORTRAITS[key]);
    if (curatedPortraitUrl) {
      // Prefer this exact player-specific result over ambiguous generic searches or stale negative cache entries.
      portraitCache.set(key, { url: curatedPortraitUrl, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 });
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ imageUrl: curatedPortraitUrl, cached: false });
      return;
    }
    const forceRefresh = req.query.refresh === '1';
"""


def main() -> int:
    if not API_PATH.is_file():
        raise SystemExit(f"Arquivo não encontrado: {API_PATH}")

    source = API_PATH.read_text(encoding="utf-8")
    if "CURATED_PLAYER_PORTRAITS" in source:
        print("As três fotos de fallback já estão configuradas em src/server/api.ts. Nada foi alterado.")
        return 0

    if NORMALIZE_ANCHOR not in source:
        raise SystemExit("Não encontrei o bloco normalizePlayerName esperado. Nenhum arquivo foi alterado.")
    if HANDLER_ANCHOR not in source:
        raise SystemExit("Não encontrei o início esperado do handler /api/player-portrait. Nenhum arquivo foi alterado.")

    updated = source.replace(NORMALIZE_ANCHOR, NORMALIZE_ANCHOR + "\n" + PORTRAITS_BLOCK, 1)
    updated = updated.replace(HANDLER_ANCHOR, HANDLER_REPLACEMENT, 1)
    API_PATH.write_text(updated, encoding="utf-8", newline="\n")
    print("Fallbacks adicionados para Dan Ballard, Archie Lightfoot e Jenson Jones.")
    print("Somente src/server/api.ts foi modificado.")
    print("As imagens são servidas pelo proxy existente e ficam em cache no navegador após o primeiro carregamento.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
