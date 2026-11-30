import { getClubById } from './clubs';
import { CareerState, DecisionMoment, LiveMatchState } from './types';

export interface GeneratedScenarioText {
  scenarioLabel: string;
  title: string;
  context: string;
  options: Array<{
    id: string;
    label: string;
    detail: string;
  }>;
  partial?: boolean;
}

export class RealtimeScenarioError extends Error {
  code: string;
  retryable: boolean;

  constructor(message: string, code = 'REALTIME_SCENARIO_FAILED', retryable = false) {
    super(message);
    this.name = 'RealtimeScenarioError';
    this.code = code;
    this.retryable = retryable;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function parseJsonText(value: string): unknown {
  const trimmed = value.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as unknown;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

/**
 * AI Studio/proxies may wrap JSON in data/result/scenario, and different model
 * versions sometimes rename option text fields. Normalize those variations
 * against the three source actions instead of rejecting the whole scenario.
 */
export function normalizeGeneratedScenario(
  input: unknown,
  decision: DecisionMoment
): GeneratedScenarioText | null {
  let current: unknown = input;
  let candidate: Record<string, unknown> | null = null;

  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current === 'string') {
      current = parseJsonText(current);
      if (current === undefined) break;
    }
    if (!isRecord(current)) break;
    const currentRecord = current as Record<string, unknown>;

    const hasScenarioFields = [
      'scenarioLabel', 'title', 'context', 'narrative', 'description', 'options',
      'choices', 'alternatives', 'actions',
    ].some((key) => key in currentRecord);
    if (hasScenarioFields) {
      candidate = current;
      break;
    }

    // Raw Gemini REST envelopes can appear when a hosting proxy forwards them.
    const candidates = current.candidates;
    if (Array.isArray(candidates) && isRecord(candidates[0])) {
      const content = candidates[0].content;
      if (isRecord(content) && Array.isArray(content.parts)) {
        const textPart = content.parts.find((part) => isRecord(part) && typeof part.text === 'string');
        if (isRecord(textPart) && typeof textPart.text === 'string') {
          current = textPart.text;
          continue;
        }
      }
    }

    const wrapped = ['scenario', 'data', 'result', 'output', 'payload', 'generated']
      .map((key) => currentRecord[key])
      .find((value) => value !== undefined && value !== null);
    if (wrapped === undefined) break;
    current = wrapped;
  }

  if (!candidate) return null;

  const scenarioLabel = nonEmptyString(candidate.scenarioLabel, candidate.label, candidate.type)
    ?? decision.scenarioLabel
    ?? 'Momento decisivo';
  const title = nonEmptyString(candidate.title, candidate.heading, candidate.scenarioTitle)
    ?? decision.title;
  const context = nonEmptyString(
    candidate.context,
    candidate.narrative,
    candidate.description,
    candidate.story,
    candidate.text
  ) ?? decision.context;

  const rawOptions = [candidate.options, candidate.choices, candidate.alternatives, candidate.actions]
    .find(Array.isArray) as unknown[] | undefined;
  let partial = Boolean(candidate.partial);
  if (!nonEmptyString(candidate.scenarioLabel, candidate.label, candidate.type) ||
      !nonEmptyString(candidate.title, candidate.heading, candidate.scenarioTitle) ||
      !nonEmptyString(candidate.context, candidate.narrative, candidate.description, candidate.story, candidate.text)) {
    partial = true;
  }

  const normalizedOptions = decision.options.map((source, index) => {
    const byId = rawOptions?.find((item) => isRecord(item) &&
      nonEmptyString(item.id, item.optionId, item.actionId) === source.id);
    const raw = byId ?? rawOptions?.[index];
    let label: string | undefined;
    let detail: string | undefined;

    if (typeof raw === 'string') {
      label = raw.trim();
    } else if (isRecord(raw)) {
      label = nonEmptyString(raw.label, raw.action, raw.title, raw.name, raw.text);
      detail = nonEmptyString(raw.detail, raw.description, raw.subtitle, raw.instruction, raw.body);
    }

    if (!label || !detail) partial = true;
    return {
      id: source.id,
      label: label ?? source.label,
      detail: detail ?? source.detail,
    };
  });

  return {
    scenarioLabel,
    title,
    context,
    options: normalizedOptions,
    partial,
  };
}

export async function generateRealtimeScenario(
  decision: DecisionMoment,
  career: CareerState,
  match: LiveMatchState,
  signal: AbortSignal
): Promise<GeneratedScenarioText> {
  const ownClub = getClubById(match.playerIsHome ? match.homeClubId : match.awayClubId);
  const opponent = getClubById(match.playerIsHome ? match.awayClubId : match.homeClubId);
  const ownGoals = match.playerIsHome ? match.homeGoals : match.awayGoals;
  const opponentGoals = match.playerIsHome ? match.awayGoals : match.homeGoals;
  const scoreState = ownGoals > opponentGoals
    ? 'LEADING'
    : ownGoals < opponentGoals
      ? 'TRAILING'
      : 'TIED';

  const response = await fetch('/api/realtime-scenario', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      match: {
        minute: decision.minute,
        position: career.position,
        archetype: career.archetype,
        ownClub: ownClub.shortName,
        opponent: opponent.shortName,
        competition: match.competitionName,
        stage: match.stageLabel,
        ownGoals,
        opponentGoals,
        scoreState,
        isKnockout: match.isKnockout,
        playerIsHome: match.playerIsHome,
        playerPossession: match.playerIsHome
          ? match.homePossession
          : 100 - match.homePossession,
        energy: career.energy,
        matchdayCondition: match.preMatchCondition ?? 'NORMAL',
        teamChemistry: match.teamChemistryAtKickoff ?? career.teamChemistry ?? 52,
        playerGoals: match.playerGoals,
        playerAssists: match.playerAssists,
        ballX: match.ballX,
        ballY: match.ballY,
        playerStats: career.stats,
        recentScenarioLabels: (match.recentScenarioLabels ?? []).slice(-6),
        recentEvents: match.events.slice(-4).map((event) => `${event.minute}' ${event.text}`),
      },
      fallbackScenario: {
        scenarioLabel: decision.scenarioLabel ?? 'Momento decisivo',
        title: decision.title,
        context: decision.context,
      },
      options: decision.options.map((option) => ({
        id: option.id,
        statKey: option.statKey,
        rewardType: option.rewardType,
        riskLevel: option.riskLevel ?? 'EQUILIBRADA',
        label: option.label,
        detail: option.detail,
      })),
    }),
  });

  const contentType = response.headers.get('content-type') ?? '';
  const rawResponse = await response.text().catch(() => '');
  const responseBody: unknown = contentType.includes('application/json')
    ? (() => {
        try { return JSON.parse(rawResponse) as unknown; } catch { return undefined; }
      })()
    : parseJsonText(rawResponse);
  if (!response.ok) {
    const errorBody = isRecord(responseBody) ? responseBody : {};
    const message = typeof errorBody.detail === 'string'
      ? errorBody.detail
      : typeof errorBody.error === 'string'
        ? errorBody.error
        : `O servidor respondeu com HTTP ${response.status}.`;
    const code = typeof errorBody.code === 'string' ? errorBody.code : 'REALTIME_SCENARIO_FAILED';
    // Respect an explicit server decision. In particular, quota/billing 429s
    // are not retryable and must not encourage the player to spend more requests.
    const retryable = typeof errorBody.retryable === 'boolean'
      ? errorBody.retryable
      : response.status >= 500 || response.status === 429;
    throw new RealtimeScenarioError(message, code, retryable);
  }
  if (!responseBody) {
    const looksLikeHtml = /<!doctype html|<html[\s>]/i.test(rawResponse.slice(0, 500));
    if (looksLikeHtml) {
      throw new RealtimeScenarioError(
        'A rota /api/realtime-scenario devolveu a página do app em vez de JSON. O servidor Express não está ativo nesta implantação; inicie o projeto pelo script npm run dev ou npm start.',
        'API_ROUTE_NOT_ACTIVE',
        false
      );
    }
    throw new RealtimeScenarioError(
      `A rota de IA respondeu sem JSON válido (Content-Type: ${contentType || 'ausente'}).`,
      'INVALID_SERVER_RESPONSE',
      true
    );
  }

  const normalized = normalizeGeneratedScenario(responseBody, decision);
  if (!normalized) {
    const keys = isRecord(responseBody) ? Object.keys(responseBody).slice(0, 10).join(', ') : typeof responseBody;
    throw new RealtimeScenarioError(
      `O servidor respondeu em formato inesperado. Campos recebidos: ${keys || 'nenhum'}. Verifique se a versão do servidor e do front-end são a mesma.`,
      'INVALID_AI_RESPONSE',
      true
    );
  }

  return normalized;
}
