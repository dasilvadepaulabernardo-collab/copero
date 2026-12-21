import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

// Load server secrets in both Express and Vite middleware runtimes.
dotenv.config({ path: '.env.local' });
dotenv.config();

export function createApiRouter(runtime = 'express'): ReturnType<typeof express.Router> {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));
  const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.API_KEY;
  const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const ai = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;

  // Small in-memory per-IP limiter for expensive endpoints. The map is bounded
  // and stale buckets are pruned on each request.
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const rateLimit = (limit: number, windowMs: number) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${req.path}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    for (const [bucketKey, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(bucketKey);
    }
    if (rateBuckets.size > 5000) rateBuckets.clear();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= limit) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      res.status(429).json({ error: 'Muitas requisições. Tente novamente em instantes.' });
      return;
    }
    bucket.count += 1;
    next();
  };

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function cleanText(value: unknown, maxLength: number): string {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
  }

  function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
    const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }

  function geminiErrorInfo(error: unknown): { status: number; message: string; code: string } {
    const value = (error && typeof error === 'object' ? error : {}) as Record<string, unknown>;
    const response = value.response && typeof value.response === 'object'
      ? value.response as Record<string, unknown>
      : {};
    const message = error instanceof Error ? error.message : String(value.message ?? error ?? 'Erro desconhecido');
    const statusFromFields = Number(value.status ?? value.statusCode ?? response.status ?? value.code ?? 0) || 0;
    const statusFromMessage = message.match(/\b(408|429|500|502|503|504)\b/)?.[1];
    const status = statusFromFields || Number(statusFromMessage || 0);
    const code = String(value.code ?? value.statusText ?? '').toUpperCase();
    return { status, message, code };
  }

  function isHardQuotaExhaustion(message: string): boolean {
    const lower = message.toLowerCase();
    return [
      'you exceeded your current quota',
      'quota exceeded',
      'daily quota',
      'per day quota',
      'billing details',
      'billing account',
      'spend cap',
      'prepay balance',
      'insufficient quota',
    ].some((fragment) => lower.includes(fragment));
  }

  function isShortWindowRateLimit(message: string): boolean {
    const lower = message.toLowerCase();
    return [
      'requests per minute',
      'request per minute',
      'tokens per minute',
      'per-minute',
      'rpm limit',
      'tpm limit',
      'retry-after',
      'rate limit exceeded for this minute',
    ].some((fragment) => lower.includes(fragment));
  }

  /**
   * Retry transient service failures. A hard quota/billing 429 is not transient:
   * retrying it immediately only burns additional requests and cannot restore quota.
   */
  async function withGeminiBackoff<T>(operation: () => Promise<T>, label: string, maxAttempts = 3): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        const info = geminiErrorInfo(error);
        const lower = info.message.toLowerCase();
        const hardQuota = info.status === 429 && isHardQuotaExhaustion(info.message);
        const shortWindow429 = info.status === 429 && isShortWindowRateLimit(info.message);
        const retryable = hardQuota
          ? false
          : info.status === 429
            ? shortWindow429
            : [408, 500, 502, 503, 504].includes(info.status) ||
              ['UNAVAILABLE', 'OVERLOADED'].some((token) => info.code.includes(token)) ||
              lower.includes('high demand') || lower.includes('temporarily unavailable') ||
              lower.includes('econnreset') || lower.includes('etimedout') || lower.includes('fetch failed');
        if (!retryable || attempt === maxAttempts - 1) throw error;
        const delayMs = info.status === 429
          ? Math.min(15000, 4000 * (2 ** attempt))
          : Math.min(5000, 900 * (2 ** attempt));
        console.warn(`Gemini ${label}: tentativa ${attempt + 1}/${maxAttempts} falhou (${info.status || info.code || 'transiente'}). Nova tentativa em ${delayMs}ms.`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Falha desconhecida na chamada Gemini.');
  }

  router.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime, service: 'copeiro-api' });
  });

  // Player portraits are fetched server-side so the browser does not depend on
  // third-party CORS headers. Cache both hits and misses to avoid repeated lookups
  // while the same lineups are opened several times. Negative entries expire
  // quickly so newly available provider images are not hidden for a full day.
  const portraitCache = new Map<string, { url: string | null; expiresAt: number }>();
  const normalizePlayerName = (value: string) => value
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  // Exact verified images for Sunderland players whose generic provider lookup returned no result.
  // Wikimedia Commons files are used because each file page identifies the depicted player.
  const CURATED_PLAYER_PORTRAITS: Readonly<Record<string, string>> = {
    'dan ballard': 'https://upload.wikimedia.org/wikipedia/commons/4/40/Daniel_Ballard_Leeds_v_Sunderland_30_July_2026-141_%28cropped%29.jpg',
    'archie lightfoot': 'https://upload.wikimedia.org/wikipedia/commons/c/cb/Archie_Lightfoot_Leeds_v_Sunderland_30_July_2026-016.jpg',
    'jenson jones': 'https://upload.wikimedia.org/wikipedia/commons/5/58/Jenson_Jones_Leeds_v_Sunderland_30_July_2026-191.jpg',
  };

  const safePortraitUrl = (value: unknown): string | null => {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
      const url = new URL(value.trim().replace(/^http:\/\//i, 'https://'));
      if (url.protocol !== 'https:') return null;
      const allowed = ['thesportsdb.com', 'wikimedia.org', 'wikipedia.org', 'espncdn.com', 'sofascore.com'];
      if (!allowed.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) return null;
      return url.toString();
    } catch {
      return null;
    }
  };

  const findPortraitImageUrl = (value: unknown, depth = 0): string | null => {
    if (depth > 5 || value === null || value === undefined) return null;
    if (typeof value === 'string') return safePortraitUrl(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findPortraitImageUrl(item, depth + 1);
        if (found) return found;
      }
      return null;
    }
    if (!isRecord(value)) return null;
    for (const key of ['href', 'url', 'src', 'image', 'headshot', 'images', 'thumbnail']) {
      const found = findPortraitImageUrl(value[key], depth + 1);
      if (found) return found;
    }
    return null;
  };

  const scorePlayerName = (requestedName: string, candidateName: string): number => {
    const requested = normalizePlayerName(requestedName).split(' ').filter((token) => token.length > 1);
    const candidate = normalizePlayerName(candidateName).split(' ').filter(Boolean);
    if (!requested.length || !candidate.length) return 0;
    const overlap = requested.filter((token) => candidate.includes(token)).length;
    const recall = overlap / requested.length;
    const precision = overlap / candidate.length;
    return recall * 0.7 + precision * 0.3;
  };

  router.get('/api/player-portrait', rateLimit(45, 60_000), async (req, res) => {
    const name = cleanText(req.query.name, 70);
    if (!name || name.length < 3) {
      res.status(400).json({ imageUrl: null, error: 'Nome do jogador inválido.' });
      return;
    }
    const key = normalizePlayerName(name);
    const curatedPortraitUrl = safePortraitUrl(CURATED_PLAYER_PORTRAITS[key]);
    if (curatedPortraitUrl) {
      // Prefer this exact player-specific result over ambiguous generic searches or stale negative cache entries.
      portraitCache.set(key, { url: curatedPortraitUrl, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 });
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ imageUrl: curatedPortraitUrl, cached: false });
      return;
    }
    const forceRefresh = req.query.refresh === '1';
    const excludedImageUrl = safePortraitUrl(req.query.exclude);
    const usablePortraitUrl = (value: unknown): string | null => {
      const candidate = safePortraitUrl(value);
      return candidate && candidate !== excludedImageUrl ? candidate : null;
    };
    const cached = portraitCache.get(key);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', cached.url ? 'public, max-age=86400' : 'no-store, max-age=0');
      res.json({ imageUrl: cached.url, cached: true });
      return;
    }

    let imageUrl: string | null = null;
    let lookupFailed = false;

    // SofaScore has broad football-player coverage and a stable image endpoint.
    // Name matching is deliberately strict to avoid attaching the wrong player's face.
    try {
      const sofaSearch = new URL('https://www.sofascore.com/api/v1/search/all');
      sofaSearch.searchParams.set('q', name);
      const response = await fetch(sofaSearch, {
        headers: {
          Accept: 'application/json',
          Origin: 'https://www.sofascore.com',
          Referer: 'https://www.sofascore.com/',
          'User-Agent': 'Mozilla/5.0 CoperoCareerSim/1.0 (player portrait lookup)',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok) {
        const data = await response.json() as { results?: Array<{ type?: string; entity?: { id?: number | string; name?: string; slug?: string } }> };
        const candidates = [...new Map((data.results ?? [])
          .filter((result) => result.type === 'player' && result.entity && result.entity.id !== undefined)
          .map((result) => ({ id: String(result.entity?.id ?? ''), name: result.entity?.name ?? '' }))
          .filter((candidate) => /^\d+$/.test(candidate.id) && normalizePlayerName(candidate.name) === key)
          .map((candidate) => [candidate.id, candidate])).values()];
        // A common full name can belong to multiple real athletes. Without club
        // context, refusing an ambiguous image is safer than showing a stranger.
        if (candidates.length === 1) imageUrl = usablePortraitUrl(`https://img.sofascore.com/api/v1/player/${candidates[0].id}/image`);
      } else if (response.status === 429 || response.status >= 500) {
        lookupFailed = true;
      }
    } catch {
      lookupFailed = true;
    }

    const apiKey = process.env.THESPORTSDB_API_KEY || '123';
    if (!imageUrl) try {
      const searchUrl = new URL(`https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(apiKey)}/searchplayers.php`);
      searchUrl.searchParams.set('p', name.replace(/\s+/g, '_'));
      const response = await fetch(searchUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'CoperoCareerSim/1.0' },
        signal: AbortSignal.timeout(7000),
      });
      if (response.ok) {
        const data = await response.json() as { player?: Array<Record<string, unknown>> | null };
        const candidates = (data.player ?? []).filter((player) => {
          const aliases = [player.strPlayer, player.strPlayerAlternate]
            .filter((candidate): candidate is string => typeof candidate === 'string')
            .flatMap((candidate) => candidate.split(/[|,;/]/g))
            .map(normalizePlayerName);
          return aliases.includes(key);
        });
        if (candidates.length === 1) {
          const exact = candidates[0];
          imageUrl = usablePortraitUrl(exact.strCutout) || usablePortraitUrl(exact.strThumb) || usablePortraitUrl(exact.strRender);
        }
      } else if (response.status === 429 || response.status >= 500) {
        lookupFailed = true;
      }
    } catch {
      lookupFailed = true;
      // Continue with ESPN/Wikimedia when TheSportsDB is unavailable.
    }

    if (!imageUrl) {
      try {
        const espnUrl = new URL('https://site.web.api.espn.com/apis/search/v2');
        espnUrl.searchParams.set('query', name);
        espnUrl.searchParams.set('limit', '10');
        espnUrl.searchParams.set('sport', 'soccer');
        const response = await fetch(espnUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'CoperoCareerSim/1.0 (player portrait lookup)' },
          signal: AbortSignal.timeout(7000),
        });
        if (!response.ok) {
          lookupFailed = response.status === 429 || response.status >= 500;
        } else {
          const data: unknown = await response.json();
          const records: Record<string, unknown>[] = [];
          const visit = (value: unknown, depth = 0) => {
            if (depth > 9 || value === null || value === undefined) return;
            if (Array.isArray(value)) { value.forEach((item) => visit(item, depth + 1)); return; }
            if (!isRecord(value)) return;
            records.push(value);
            for (const child of Object.values(value)) visit(child, depth + 1);
          };
          visit(data);
          const candidates = records.map((record) => {
            const candidateName = [record.displayName, record.fullName, record.name, record.title]
              .find((item): item is string => typeof item === 'string' && item.length > 1) ?? '';
            const score = scorePlayerName(name, candidateName);
            // Only use an explicit headshot field. Generic record.image/images
            // can be editorial photos or team artwork, not the player's portrait.
            const image = findPortraitImageUrl(record.headshot);
            const numericId = String(record.id ?? '').match(/^\d{3,}$/)?.[0];
            return { score, candidateName, image, numericId, record };
          }).filter((candidate) => normalizePlayerName(candidate.candidateName) === key && (candidate.image || candidate.numericId));
          const best = candidates.length === 1 ? candidates[0] : null;
          if (best) {
            imageUrl = usablePortraitUrl(best.image || (best.numericId
              ? `https://a.espncdn.com/i/headshots/soccer/players/full/${best.numericId}.png`
              : null));
          }
        }
      } catch {
        lookupFailed = true;
      }
    }

    // Exact Wikipedia page fallback. It is accepted only when the page title is
    // the same player name and the article describes a footballer; this avoids
    // the unrelated-person images that generic image search can return.
    if (!imageUrl) {
      for (const language of ['en', 'pt']) {
        try {
          const pageTitle = name.trim().replace(/\s+/g, '_');
          const wikiUrl = `https://${language}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`;
          const response = await fetch(wikiUrl, {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'CoperoCareerSim/1.0 (football player portrait cache)',
            },
            signal: AbortSignal.timeout(6500),
          });
          if (!response.ok) {
            if (response.status === 429 || response.status >= 500) lookupFailed = true;
            continue;
          }
          const page = await response.json() as {
            title?: string;
            description?: string;
            extract?: string;
            originalimage?: { source?: string };
            thumbnail?: { source?: string };
          };
          const pageText = `${page.description ?? ''} ${page.extract ?? ''}`;
          const footballerPage = /footballer|football player|soccer player|futebolista|jogador de futebol/i.test(pageText);
          if (normalizePlayerName(page.title ?? '') === key && footballerPage) {
            imageUrl = usablePortraitUrl(page.originalimage?.source) || usablePortraitUrl(page.thumbnail?.source);
            if (imageUrl) break;
          }
        } catch {
          lookupFailed = true;
        }
      }
    }

    const negativeCacheMs = lookupFailed ? 60_000 : 15 * 60_000;
    portraitCache.set(key, { url: imageUrl, expiresAt: Date.now() + (imageUrl ? 7 * 24 * 60 * 60 * 1000 : negativeCacheMs) });
    if (portraitCache.size > 1000) {
      for (const [cacheKey, item] of portraitCache) {
        if (item.expiresAt <= Date.now() || portraitCache.size > 900) portraitCache.delete(cacheKey);
        if (portraitCache.size <= 900) break;
      }
    }
    // Do not let the browser pin negative lookups for a full day: the server-side
    // negative cache expires in 1-15 minutes and should be retried after that.
    res.setHeader('Cache-Control', imageUrl ? 'public, max-age=86400' : 'no-store, max-age=0');
    res.json({ imageUrl, cached: false });
  });

  // Proxy validated portrait URLs through the same origin. Some image hosts
  // reject browser hotlinking even when their search API returns a valid URL.
  router.get('/api/player-portrait-image', rateLimit(90, 60_000), async (req, res) => {
    const remoteUrl = safePortraitUrl(req.query.url);
    if (!remoteUrl) {
      res.status(400).json({ error: 'Origem da imagem não permitida.' });
      return;
    }
    try {
      let currentUrl = remoteUrl;
      let response: Response | null = null;
      // Validate every redirect destination before making the next request.
      for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
        response = await fetch(currentUrl, {
          headers: {
            Accept: 'image/png,image/jpeg,image/webp',
            'User-Agent': 'Mozilla/5.0 CoperoCareerSim/1.0',
            ...(new URL(currentUrl).hostname.endsWith('sofascore.com') ? { Referer: 'https://www.sofascore.com/', Origin: 'https://www.sofascore.com' } : {}),
          },
          signal: AbortSignal.timeout(9000),
          redirect: 'manual',
        });
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        const location = response.headers.get('location');
        if (!location || redirectCount === 3) {
          res.status(404).json({ error: 'Redirecionamento de imagem inválido.' });
          return;
        }
        const nextUrl = safePortraitUrl(new URL(location, currentUrl).toString());
        if (!nextUrl) {
          res.status(403).json({ error: 'Redirecionamento para origem não permitida.' });
          return;
        }
        currentUrl = nextUrl;
      }
      if (!response) {
        res.status(404).json({ error: 'Imagem indisponível.' });
        return;
      }
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
      const allowedContentTypes = ['image/png', 'image/jpeg', 'image/webp'];
      const declaredLength = Number(response.headers.get('content-length') || 0);
      if (!response.ok || !allowedContentTypes.includes(contentType) || (declaredLength > 6 * 1024 * 1024)) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        res.status(404).json({ error: 'Imagem indisponível ou formato não permitido.' });
        return;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 6 * 1024 * 1024) {
        res.status(413).json({ error: 'Imagem fora do limite permitido.' });
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
      res.end(bytes);
    } catch {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.status(502).json({ error: 'Não foi possível obter a fotografia.' });
    }
  });

  router.get('/api/ai-status', (_req, res) => {
    res.json({
      ok: true,
      runtime,
      configured: Boolean(GEMINI_API_KEY),
      model: GEMINI_MODEL,
      backend: 'Gemini Developer API',
      sdk: '@google/genai >= 2.32.0',
      realtimeScenarios: 'cenários e decisões gerados localmente durante as partidas',
      aiFeatures: ['career-lore-origin'],
      careerChapters: 'capítulos construídos a partir dos acontecimentos e decisões de cada partida',
    });
  });

  const careerLoreOriginSchema = {
    type: Type.OBJECT,
    properties: {
      origin: { type: Type.STRING },
      personality: { type: Type.STRING },
      ambition: { type: Type.STRING },
      summary: { type: Type.STRING },
      chapterTitle: { type: Type.STRING },
      chapterBody: { type: Type.STRING },
      openThreads: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['origin', 'personality', 'ambition', 'summary', 'chapterTitle', 'chapterBody', 'openThreads'],
  };



  function parseModelJson(text: string | undefined): Record<string, unknown> {
    if (!text) throw new Error('O modelo retornou uma resposta vazia.');
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) throw new Error('O modelo retornou um objeto inválido.');
    return parsed;
  }

  function cleanStringArray(value: unknown, limit: number, itemLength: number): string[] {
    if (!Array.isArray(value)) return [];
    return value.slice(0, limit).map((item) => cleanText(item, itemLength)).filter(Boolean);
  }


  function sanitizeCareerPayload(value: unknown) {
    if (!isRecord(value)) return null;
    const position = cleanText(value.position, 3);
    if (!['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'].includes(position)) return null;
    const stats = isRecord(value.stats) ? {
      attacking: clampNumber(value.stats.shooting ?? value.stats.attacking, 1, 100, 60),
      creativity: clampNumber(value.stats.passing ?? value.stats.creativity, 1, 100, 60),
      defending: clampNumber(value.stats.defending, 1, 100, 60),
      technical: clampNumber(value.stats.dribbling ?? value.stats.technical, 1, 100, 60),
      tactical: clampNumber(value.stats.intensity ?? value.stats.tactical, 1, 100, 60),
    } : null;
    return {
      playerName: cleanText(value.playerName, 70),
      nationality: cleanText(value.nationality, 50),
      naturalidade: cleanText(value.naturalidade, 80),
      preferredFoot: cleanText(value.preferredFoot, 20),
      height: clampNumber(value.height, 140, 220, 180),
      birthDate: cleanText(value.birthDate, 30),
      agentName: cleanText(value.agentName, 70),
      position,
      archetype: cleanText(value.archetype, 20),
      age: clampNumber(value.age, 15, 50, 17),
      season: clampNumber(value.season, 1, 40, 1),
      round: clampNumber(value.round, 1, 50, 1),
      club: cleanText(value.club, 70),
      clubCity: cleanText(value.clubCity, 70),
      league: cleanText(value.league, 70),
      stats,
      careerMatches: clampNumber(value.careerMatches, 0, 1500, 0),
      careerMinutesPlayed: clampNumber(value.careerMinutesPlayed, 0, 100000, 0),
      careerGoals: clampNumber(value.careerGoals, 0, 2000, 0),
      careerAssists: clampNumber(value.careerAssists, 0, 2000, 0),
      seasonMatches: clampNumber(value.seasonMatches, 0, 80, 0),
      seasonGoals: clampNumber(value.seasonGoals, 0, 200, 0),
      seasonAssists: clampNumber(value.seasonAssists, 0, 200, 0),
      trophies: Array.isArray(value.trophies)
        ? value.trophies.slice(-8).filter(isRecord).map((trophy) => ({
            name: cleanText(trophy.name, 90),
            season: clampNumber(trophy.season, 1, 40, 1),
            competition: cleanText(trophy.competition, 20),
          })).filter((trophy) => trophy.name)
        : [],
      recentForm: Array.isArray(value.recentForm)
        ? value.recentForm.slice(-5).map((item: unknown) => cleanText(item, 1)).filter((item: string) => ['V', 'E', 'D'].includes(item))
        : [],
    };
  }

  router.post('/api/career-lore/origin', rateLimit(3, 60 * 60_000), async (req, res) => {
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
      return;
    }
    const career = isRecord(req.body) ? sanitizeCareerPayload(req.body.career) : null;
    if (!career || !career.playerName || !career.club) {
      res.status(400).json({ error: 'Dados da carreira inválidos.' });
      return;
    }

    const prompt = `Você é o roteirista de um modo carreira de futebol. Escreva a origem ficcional, pessoal e contínua deste jogador. Esta é a primeira vez que a história dele será apresentada.

  DADOS FIXOS (não contradiga):
  ${JSON.stringify(career)}

  Crie uma lore com identidade própria, sem clichês vazios. Você pode inventar memórias de infância, pessoas importantes, dificuldades, hábitos, promessas, pequenos episódios e motivações, mas não altere nacionalidade, naturalidade, idade, clube, posição, pé dominante ou atributos reais informados. Não transforme o jogador em estrela antes de ele conquistar isso no jogo. Deixe espaço para mudanças futuras.

  Atenção ao momento da carreira: se careerMatches for 0, o primeiro capítulo deve acompanhar a entrada do jogador no futebol profissional. Se careerMatches for maior que 0, trata-se de um save antigo sem lore: conte a origem como passado e situe o primeiro capítulo no momento atual da carreira, sem fingir que ele ainda está estreando e sem inventar estatísticas ou conquistas.

  Retorne:
  - origin: 1 a 2 parágrafos contando de onde ele veio e o que o trouxe até aqui.
  - personality: traço de personalidade coerente com seu arquétipo e posição.
  - ambition: objetivo pessoal claro, não necessariamente um título imediato.
  - summary: resumo atual da trajetória em 2 a 4 frases.
  - chapterTitle: título literário para o primeiro capítulo.
  - chapterBody: capítulo com 1 a 2 parágrafos, começando exatamente no momento em que inicia a carreira profissional.
  - openThreads: 2 a 4 ganchos narrativos que podem voltar em capítulos futuros.

  Escreva em português brasileiro natural. Seja específico e humano. Não mencione IA, prompts ou geração automática. Não use markdown.`;

    try {
      const response = await withGeminiBackoff(() => ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          maxOutputTokens: 900,
          responseMimeType: 'application/json',
          responseSchema: careerLoreOriginSchema,
        },
      }), 'origem da carreira');
      const generated = parseModelJson(response.text);
      const payload = {
        origin: cleanText(generated.origin, 1500),
        personality: cleanText(generated.personality, 280),
        ambition: cleanText(generated.ambition, 280),
        summary: cleanText(generated.summary, 900),
        chapterTitle: cleanText(generated.chapterTitle, 100),
        chapterBody: cleanText(generated.chapterBody, 1300),
        openThreads: cleanStringArray(generated.openThreads, 4, 180),
      };
      if (!payload.origin || !payload.personality || !payload.ambition || !payload.summary || !payload.chapterTitle || !payload.chapterBody || payload.openThreads.length < 2) {
        throw new Error('Lore inicial incompleta.');
      }
      res.json(payload);
    } catch (error) {
      console.error('Falha ao gerar lore inicial:', error);
      res.status(502).json({ error: 'Não foi possível gerar a história inicial.' });
    }
  });



  return router;
}
