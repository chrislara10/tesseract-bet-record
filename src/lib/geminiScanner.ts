import type { BetLeg, BetResult, RefData } from '../types/bet';
import { formatLegsSummary, type ParsedBetSlip } from './ocrParser';

const GEMINI_KEY_STORAGE = 'bettracker.gemini_api_key';
export const GEMINI_VISION_MODEL = 'gemini-4-hydrogen';

export const FUNCTIONS_BASE_URL = (
  import.meta.env.VITE_FUNCTIONS_URL as string | undefined
)?.trim() || '';

export const isCloudAiProxyConfigured = Boolean(FUNCTIONS_BASE_URL);

export class PaywallRequiredError extends Error {
  readonly code = 'PAYWALL_REQUIRED';
  constructor(message = 'Alcanzaste el límite de escaneos IA gratis de este mes.') {
    super(message);
    this.name = 'PaywallRequiredError';
  }
}

export function getGeminiApiKey(): string {
  try {
    const saved = localStorage.getItem(GEMINI_KEY_STORAGE)?.trim();
    if (saved) return saved;
  } catch {
    // ignore storage errors
  }
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim();
  return envKey || '';
}

export function setGeminiApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

async function fileToBase64(file: File): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      const data = comma >= 0 ? result.slice(comma + 1) : result;
      resolve({
        data,
        mimeType: file.type || 'image/png',
      });
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

interface GeminiSlipResponse {
  sportsbook?: string;
  league?: string;
  betType?: string;
  betCategory?: 'Straight' | 'Parlay' | 'Teaser';
  isSgp?: boolean;
  team?: string;
  betAmount?: number;
  odds?: number;
  result?: BetResult;
  betDate?: string;
  spread?: number;
  total?: number;
  overUnder?: 'Over' | 'Under';
  player?: string;
  propTarget?: string;
  legs?: Array<{
    matchup?: string;
    selection?: string;
    odds?: number;
    result?: BetResult;
  }>;
}

/**
 * Standard JSON Schema (no OpenAPI `nullable: true`) compatible with Interactions API v1.
 * Optional fields are simply omitted from `required`.
 */
const SLIP_JSON_SCHEMA = {
  type: 'object',
  properties: {
    sportsbook: {
      type: 'string',
      description:
        'Sportsbook name if visible (e.g. Bet365, Caliente, Novibet, Betano, Stake, PlayDoIt, Draftea, Codere, DraftKings, FanDuel).',
    },
    league: {
      type: 'string',
      description:
        'League inferred from teams, players, or sport icons (NBA, NFL, MLB, NHL, Soccer, NCAAB, NCAAF, UFC, Tennis).',
    },
    betType: {
      type: 'string',
      enum: ['Moneyline', 'Spread', 'Total', 'Prop', 'Future'],
    },
    betCategory: {
      type: 'string',
      enum: ['Straight', 'Parlay', 'Teaser'],
    },
    isSgp: {
      type: 'boolean',
      description: 'True if Same Game Parlay / Creador de Apuestas / Crear Apuesta.',
    },
    team: {
      type: 'string',
      description:
        'Team name for a straight bet, or concise summary title for a parlay/SGP (e.g. "CHI Bulls · DET Pistons · NO Pelicans +1" or "MIN Vikings (SGP · 2 sel.)").',
    },
    betAmount: {
      type: 'number',
      description: 'Stake / wager risked ("Importe", "Importe del retiro de fondo", "Stake"), NOT payout.',
    },
    odds: {
      type: 'number',
      description:
        'Overall American odds as integer (e.g. +205 -> 205, -110 -> -110). Convert decimal odds to American integers.',
    },
    result: {
      type: 'string',
      enum: ['Win', 'Loss', 'Push', 'Pending'],
      description:
        'Overall status from icons/text: green checkmark = Win, red X = Loss, void/push = Push, open/clock = Pending.',
    },
    betDate: {
      type: 'string',
      description: 'Date in YYYY-MM-DD if visible on the slip.',
    },
    spread: { type: 'number' },
    total: { type: 'number' },
    overUnder: { type: 'string', enum: ['Over', 'Under'] },
    player: { type: 'string' },
    propTarget: { type: 'string' },
    legs: {
      type: 'array',
      description:
        'Individual selections ONLY when the ticket has 2+ selections (Parlay or SGP). Return empty array [] for a single straight bet. Never duplicate a leg.',
      items: {
        type: 'object',
        properties: {
          matchup: {
            type: 'string',
            description: 'Matchup for this leg (e.g. "CHI Bulls @ ORL Magic"). Empty string if not shown.',
          },
          selection: {
            type: 'string',
            description: 'Exact pick with player/team and decimal line (e.g. "Franz Wagner - Puntos · Más de 22.5").',
          },
          odds: {
            type: 'number',
            description: 'Leg American odds if shown (e.g. -294).',
          },
          result: {
            type: 'string',
            enum: ['Win', 'Loss', 'Push', 'Pending'],
            description: 'Leg status from green checkmark (Win), red X (Loss), or open (Pending).',
          },
        },
        required: ['matchup', 'selection', 'result'],
      },
    },
  },
  required: ['betCategory', 'isSgp', 'result', 'legs'],
};

function extractJsonObject(text: string): GeminiSlipResponse {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate) as GeminiSlipResponse;
}

function normalizeGeminiResponse(rawText: string): ParsedBetSlip {
  const parsedJson = extractJsonObject(rawText);

  const seenLegs = new Set<string>();
  const legs: BetLeg[] = (parsedJson.legs ?? [])
    .filter((l) => Boolean(l.selection || l.matchup))
    .map((l) => ({
      matchup: (l.matchup ?? '').trim(),
      selection: (l.selection ?? '').trim(),
      odds: typeof l.odds === 'number' && Number.isFinite(l.odds) ? Math.round(l.odds) : null,
      result: l.result ?? 'Pending',
    }))
    .filter((l) => {
      const k = `${l.matchup.toLowerCase()}|${l.selection.toLowerCase()}`;
      if (seenLegs.has(k)) return false;
      seenLegs.add(k);
      return true;
    });

  const detectedFields: string[] = [];
  if (parsedJson.sportsbook) detectedFields.push('Sportsbook');
  if (parsedJson.league) detectedFields.push('Liga');
  if (parsedJson.team) detectedFields.push('Equipo');
  if (parsedJson.betType) detectedFields.push('Tipo');
  if (parsedJson.betAmount != null) detectedFields.push('Monto');
  if (parsedJson.odds != null) detectedFields.push('Odds');
  if (parsedJson.result) detectedFields.push('Resultado');
  if (legs.length >= 2) detectedFields.push(`${legs.length} selecciones`);

  return {
    sportsbook: parsedJson.sportsbook || undefined,
    league: parsedJson.league || undefined,
    team: parsedJson.team || undefined,
    betType: parsedJson.betType || undefined,
    betCategory: legs.length >= 2 ? 'Parlay' : (parsedJson.betCategory ?? 'Straight'),
    isSgp: Boolean(parsedJson.isSgp),
    betAmount:
      typeof parsedJson.betAmount === 'number' && parsedJson.betAmount > 0
        ? parsedJson.betAmount
        : undefined,
    odds:
      typeof parsedJson.odds === 'number' && parsedJson.odds !== 0
        ? Math.round(parsedJson.odds)
        : undefined,
    result: parsedJson.result ?? undefined,
    betDate:
      parsedJson.betDate && /^\d{4}-\d{2}-\d{2}$/.test(parsedJson.betDate)
        ? parsedJson.betDate
        : undefined,
    spread: typeof parsedJson.spread === 'number' ? parsedJson.spread : null,
    total: typeof parsedJson.total === 'number' ? parsedJson.total : null,
    overUnder: parsedJson.overUnder ?? null,
    player: parsedJson.player || undefined,
    propTarget: parsedJson.propTarget || undefined,
    description: legs.length >= 2 ? formatLegsSummary(legs) : undefined,
    legs: legs.length >= 2 ? legs : [],
    detectedFields,
    rawText,
  };
}

/**
 * Calls VaultKeeper's Cloud Function proxy (`scanBetSlip`) with the user's Firebase ID Token.
 * Enforces monthly free-tier quota (5 scans/mo) on the server and keeps GEMINI_API_KEY secret.
 */
export async function scanBetSlipViaProxy(
  file: File,
  idToken: string,
  ref: RefData,
): Promise<ParsedBetSlip> {
  const { data, mimeType } = await fileToBase64(file);
  const res = await fetch(`${FUNCTIONS_BASE_URL.replace(/\/$/, '')}/scanBetSlip`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      imageBase64: data,
      mimeType,
      leagues: ref.leagues.slice(0, 15),
    }),
  });

  if (res.status === 402) {
    throw new PaywallRequiredError();
  }
  const payload = (await res.json()) as { rawText?: string; error?: string };
  if (!res.ok || !payload.rawText) {
    throw new Error(payload.error || `Error del servidor (${res.status}).`);
  }
  return normalizeGeminiResponse(payload.rawText);
}

/**
 * Analyzes a sportsbook bet-slip screenshot using Gemini Vision (gemini-4-hydrogen)
 * with structured JSON output. Reads visual icons (green checks, red X, sport balls),
 * multi-leg parlays, Same Game Parlays, and exact decimals across any sportsbook.
 */
export async function scanBetSlipWithGemini(
  file: File,
  apiKey: string,
  ref: RefData,
): Promise<ParsedBetSlip> {
  const { data, mimeType } = await fileToBase64(file);
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });

  const leaguesHint = ref.leagues.slice(0, 15).join(', ');
  const prompt = [
    'You are an expert sports betting slip parser. Analyze this bet slip screenshot and return ONLY valid JSON matching the schema.',
    'Rules:',
    '1. Read visual status icons: green checkmark = Win, red X = Loss, gray/void = Push, open/clock/no icon = Pending.',
    '2. Read sport ball icons (basketball = NBA, football = NFL, baseball = MLB, soccer ball = Soccer) to determine `league`.',
    '3. If the ticket has 2 or more selections ("Apuesta Combinada", "Parlay", "Creador de Apuestas", "Same Game Parlay"), put EVERY unique selection into `legs[]` with its exact decimal line (e.g. 22.5, 0.5), matchup, leg odds, and leg status. Do NOT repeat or duplicate any leg.',
    '4. If it is a single straight bet, set `legs` to an empty array `[]`.',
    '5. Top-level `odds` MUST be the overall ticket American odds (e.g. +205 -> 205, +186 -> 186). Convert decimal odds to American integers.',
    '6. `betAmount` MUST be the stake/wager risked ("Importe", "Importe del retiro de fondo", "Apuesta", "Stake"), NOT the payout.',
    `Known leagues in this tracker: ${leaguesHint}.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: GEMINI_VISION_MODEL,
    store: false,
    input: [
      { type: 'text', text: prompt },
      { type: 'image', data, mime_type: mimeType },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: SLIP_JSON_SCHEMA,
    },
  });

  const rawText = interaction.output_text || '';
  if (!rawText.trim()) {
    throw new Error('Gemini devolvió una respuesta vacía.');
  }

  return normalizeGeminiResponse(rawText);
}
