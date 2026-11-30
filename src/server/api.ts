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
      attacking: clampNumber(value.stats.attacking, 1, 100, 60),
      creativity: clampNumber(value.stats.creativity, 1, 100, 60),
      defending: clampNumber(value.stats.defending, 1, 100, 60),
      technical: clampNumber(value.stats.technical, 1, 100, 60),
      tactical: clampNumber(value.stats.tactical, 1, 100, 60),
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

  router.post('/api/career-lore/origin', async (req, res) => {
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
          thinkingConfig: { thinkingLevel: 'MEDIUM' },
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
