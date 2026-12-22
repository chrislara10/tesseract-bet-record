import type { BetLeg, BetResult, RefData } from '../types/bet';
import { FUNCTIONS_BASE_URL } from './firebase';
import {
  canonicalizeLeague,
  canonicalizeSportsbook,
  formatLegsSummary,
  type ParsedBetSlip,
} from './ocrParser';

const GEMINI_KEY_STORAGE = 'bettracker.gemini_api_key';
export const GEMINI_VISION_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

export { FUNCTIONS_BASE_URL };

export const isCloudAiProxyConfigured = Boolean(FUNCTIONS_BASE_URL);

export class PaywallRequiredError extends Error {
  readonly code = 'PAYWALL_REQUIRED';
  constructor(message = 'Alcanzaste el límite de escaneos de tickets gratis de este mes.') {
    super(message);
    this.name = 'PaywallRequiredError';
  }
}

export class EmailVerificationRequiredError extends Error {
  readonly code = 'EMAIL_VERIFICATION_REQUIRED';
  constructor(
    message = 'Verifica tu correo electrónico para seguir usando tus escaneos gratis.',
  ) {
    super(message);
    this.name = 'EmailVerificationRequiredError';
  }
}

export class DisposableEmailError extends Error {
  readonly code = 'DISPOSABLE_EMAIL_NOT_ALLOWED';
  constructor(
    message = 'Los correos temporales no están permitidos para usar el escáner. Inicia sesión con un correo real o con Google.',
  ) {
    super(message);
    this.name = 'DisposableEmailError';
  }
}

export class ScanRateLimitError extends Error {
  readonly code: 'RATE_LIMITED' | 'FAIR_USE_LIMIT_REACHED';
  constructor(
    message = 'Demasiados escaneos seguidos. Espera unos segundos e intenta de nuevo.',
    code: 'RATE_LIMITED' | 'FAIR_USE_LIMIT_REACHED' = 'RATE_LIMITED',
  ) {
    super(message);
    this.name = 'ScanRateLimitError';
    this.code = code;
  }
}

export class InvalidSlipImageError extends Error {
  readonly code = 'INVALID_SLIP_IMAGE';
  constructor(
    message = 'La imagen es demasiado pequeña para leer un cupón de apuesta (mínimo 120×120 px).',
  ) {
    super(message);
    this.name = 'InvalidSlipImageError';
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

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downscales large mobile screenshots (> 1600px or > 450 KB) in the browser to ~1600px JPEG
 * so uploads & Gemini vision decoding run 3-4x faster without losing legibility.
 * Falls back cleanly to raw bytes in Node / Vitest or if canvas decoding is unavailable.
 */
async function fileToBase64(file: File): Promise<{ data: string; mimeType: string }> {
  const MAX_DIM = 1600;
  const MIN_DIM = 120;
  if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      bitmap = null;
    }
    if (bitmap) {
      if (bitmap.width < MIN_DIM || bitmap.height < MIN_DIM) {
        bitmap.close();
        throw new InvalidSlipImageError();
      }
      if (file.size > 450_000) {
        try {
          const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height));
          const targetW = Math.max(1, Math.round(bitmap.width * scale));
          const targetH = Math.max(1, Math.round(bitmap.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, targetW, targetH);
            bitmap.close();
            bitmap = null;
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/jpeg', 0.88),
            );
            if (blob && blob.size > 0 && blob.size < file.size) {
              const buf = await blob.arrayBuffer();
              return { data: bytesToBase64(new Uint8Array(buf)), mimeType: 'image/jpeg' };
            }
          }
        } catch {
          // Fall through to raw bytes
        }
      }
      if (bitmap) bitmap.close();
    }
  }

  const buf = await file.arrayBuffer();
  return {
    data: bytesToBase64(new Uint8Array(buf)),
    mimeType: file.type || 'image/png',
  };
}

interface GeminiSlipResponse {
  sportsbook?: string;
  league?: string;
  betType?: string;
  betCategory?: 'Straight' | 'Parlay' | 'Teaser';
  isSgp?: boolean;
  team?: string;
  betAmount?: number | string;
  odds?: number | string;
  result?: BetResult;
  betDate?: string;
  spread?: number | string;
  total?: number | string;
  overUnder?: 'Over' | 'Under';
  player?: string;
  propTarget?: string;
  legs?: Array<{
    matchup?: string;
    selection?: string;
    odds?: number | string;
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
        'League inferred from teams, players, or sport icons (NBA, NFL, MLB, NHL, Soccer, NCAAM, NCAAF, UFC, Tennis).',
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
      description: 'True if Same Game Parlay / SGP / Creador de Apuestas / Crear Apuesta.',
    },
    team: {
      type: 'string',
      description:
        'Picked team name for a straight bet (or matchup on game Totals), or concise summary title (<= 95 chars) for a parlay/SGP.',
    },
    betAmount: {
      type: 'number',
      description:
        'Stake / wager risked ("Apuesta total", "Importe", "Importe del retiro de fondo", "Stake"), NOT payout ("Ganancia Total", "Ganadoras").',
    },
    odds: {
      type: 'number',
      description:
        'Overall ticket American odds as integer (e.g. "Momios +193" -> 193, -110 -> -110). Convert decimal odds to American integers.',
    },
    result: {
      type: 'string',
      enum: ['Win', 'Loss', 'Push', 'Pending'],
      description:
        'Overall status: GANADO / GANADORAS / green checkmark = Win; PERDIDO / PERDEDOR / red X = Loss; ANULADO / gray minus / void / payout equals stake = Push; open/clock = Pending.',
    },
    betDate: {
      type: 'string',
      description: 'Ticket placement date in YYYY-MM-DD if visible on the slip.',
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
            description: 'Matchup for this leg without final score (e.g. "CHI Bears @ BUF Bills").',
          },
          selection: {
            type: 'string',
            description: 'Exact pick with player/team and dot-decimal line (e.g. "James Cook (BUF) - Yardas por tierra · Más de 79.5").',
          },
          odds: {
            type: 'number',
            description: 'Leg American odds if shown (e.g. -140).',
          },
          result: {
            type: 'string',
            enum: ['Win', 'Loss', 'Push', 'Pending'],
            description: 'Leg status from green checkmark (Win), red X (Loss), void/minus (Push), or open (Pending).',
          },
        },
        required: ['matchup', 'selection', 'result'],
      },
    },
  },
  required: ['betCategory', 'isSgp', 'result', 'legs'],
};

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim()) {
    const num = Number(val.trim().replace(',', '.'));
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function normalizeAiDate(rawDate: string | undefined, now = new Date()): string | undefined {
  if (!rawDate || !rawDate.trim()) return undefined;
  const s = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = /^(0?[1-9]|[12]\d|3[01])[\/-](0?[1-9]|1[0-2])[\/-](20\d{2})$/.exec(s);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  const dm = /^(0?[1-9]|[12]\d|3[01])[\/-](0?[1-9]|1[0-2])(?:\b|\s|$)/.exec(s);
  if (dm) {
    const dd = Number(dm[1]);
    const mm = Number(dm[2]);
    let year = now.getUTCFullYear();
    if (Date.UTC(year, mm - 1, dd) - now.getTime() > 30 * 86400_000) {
      year -= 1;
    }
    return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  return undefined;
}

function extractJsonObject(text: string): GeminiSlipResponse {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate) as GeminiSlipResponse;
}

export function normalizeGeminiResponse(rawText: string, ref?: RefData): ParsedBetSlip {
  const parsedJson = extractJsonObject(rawText);

  const seenLegs = new Set<string>();
  const legs: BetLeg[] = (parsedJson.legs ?? [])
    .filter((l) => Boolean(l.selection || l.matchup))
    .map((l) => {
      const legOdds = toFiniteNumber(l.odds);
      return {
        matchup: (l.matchup ?? '').replace(/\s+\d{1,3}:\d{1,3}$/, '').trim(),
        selection: (l.selection ?? '').trim(),
        odds: legOdds != null && legOdds !== 0 ? Math.round(legOdds) : null,
        result: l.result ?? 'Pending',
      };
    })
    .filter((l) => {
      const k = `${l.matchup.toLowerCase()}|${l.selection.toLowerCase()}`;
      if (seenLegs.has(k)) return false;
      seenLegs.add(k);
      return true;
    });

  const sportsbook = canonicalizeSportsbook(parsedJson.sportsbook, ref);
  const league = canonicalizeLeague(parsedJson.league, ref);
  const betAmount = toFiniteNumber(parsedJson.betAmount);
  const oddsNum = toFiniteNumber(parsedJson.odds);
  const spreadNum = toFiniteNumber(parsedJson.spread);
  const totalNum = toFiniteNumber(parsedJson.total);
  const betDate = normalizeAiDate(parsedJson.betDate);

  let team = parsedJson.team?.trim() || undefined;
  if (team && team.length > 100) {
    team = `${team.slice(0, 97).trimEnd()}...`;
  }

  let description = legs.length >= 2 ? formatLegsSummary(legs) : undefined;
  if (description && description.length > 2000) {
    description = description.slice(0, 2000);
  }

  const detectedFields: string[] = [];
  if (sportsbook) detectedFields.push('Sportsbook');
  if (league) detectedFields.push('Liga');
  if (team) detectedFields.push('Equipo');
  if (parsedJson.betType) detectedFields.push('Tipo');
  if (betAmount != null && betAmount > 0) detectedFields.push('Monto');
  if (oddsNum != null && oddsNum !== 0) detectedFields.push('Odds');
  if (parsedJson.result) detectedFields.push('Resultado');
  if (betDate) detectedFields.push('Fecha');
  if (legs.length >= 2) detectedFields.push(`${legs.length} selecciones`);

  return {
    sportsbook,
    league,
    team,
    betType: parsedJson.betType || undefined,
    betCategory: legs.length >= 2 ? 'Parlay' : (parsedJson.betCategory ?? 'Straight'),
    isSgp: Boolean(parsedJson.isSgp),
    betAmount: betAmount != null && betAmount > 0 ? betAmount : undefined,
    odds: oddsNum != null && oddsNum !== 0 ? Math.round(oddsNum) : undefined,
    result: parsedJson.result ?? undefined,
    betDate,
    spread: spreadNum,
    total: totalNum,
    overUnder: parsedJson.overUnder ?? null,
    player: parsedJson.player ? parsedJson.player.slice(0, 100) : undefined,
    propTarget: parsedJson.propTarget ? parsedJson.propTarget.slice(0, 100) : undefined,
    description,
    legs: legs.length >= 2 ? legs : [],
    detectedFields,
    rawText,
  };
}

function buildVisionPrompt(leaguesHint: string): string {
  const currentYear = new Date().getUTCFullYear();
  return [
    'You are an expert sports betting slip parser for Mexican, LATAM, and US sportsbooks (PlayDoIt, Caliente, Novibet, Bet365, Betano, Stake, Codere, DraftKings, FanDuel).',
    'Analyze this bet slip screenshot and return ONLY valid JSON matching the schema.',
    'Rules:',
    '1. Overall `result`: GANADO / GANADORAS / green checkmark = "Win"; PERDIDO / PERDEDOR / PERDEDORA / red X = "Loss"; ANULADO / NULA / gray minus icon / payout equals stake = "Push"; open / clock / "Ganancia potencial" = "Pending". Ignore "PA" (Pago Anticipado) badges when the ticket header says PERDIDO.',
    '2. `league`: infer from teams, players, or sport icons — use exact tracker names when applicable (NBA, NFL, MLB, NHL, Soccer, NCAAM, NCAAF, UFC, Tennis). Use "NCAAM" (not NCAAB) for college men\'s basketball.',
    '3. Comma decimals: convert Spanish comma decimals to standard dot numbers ("Menos de 4,5" -> total: 4.5, overUnder: "Under"; "DEN Broncos (-6,5)" -> spread: -6.5; "(-11,0)" -> spread: -11).',
    '4. Multi-leg tickets ("Parlay", "SGP", "Apuesta Combinada", "Acumulador", "Creador de Apuestas"): put EVERY unique selection into `legs[]` with its matchup (strip trailing scores like "35:14" or "4:3"), selection, leg odds (if shown), and leg status, and set `betCategory` to "Parlay" (including for SGPs!). Do NOT repeat or duplicate any leg.',
    '5. Single straight bets: set `legs` to an empty array `[]`, and set `team` to the picked team (or full matchup on game Totals).',
    '6. Top-level `odds`: MUST be the overall ticket American odds (e.g. PlayDoIt bottom "Momios +193" -> 193, "Momios -101" -> -101, "Momios +1230" -> 1230), NOT an individual leg\'s odds. Convert decimal odds to American integers.',
    '7. `betAmount`: MUST be the stake/wager risked ("Apuesta total", "Importe", "Importe del retiro de fondo", "Stake"), NEVER "Ganancia Total" or "Ganadoras".',
    `8. \`betDate\`: use the ticket placement date (e.g. footer timestamp next to "ID:") in YYYY-MM-DD format. If only DD/MM is shown without year, use year ${currentYear}.`,
    `Known leagues in this tracker: ${leaguesHint}.`,
  ].join('\n');
}

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /503|429|timeout|high demand|service_unavailable|aborted|network/i.test(msg);
}

/**
 * Calls VaultKeeper's Cloud Function proxy (`scanBetSlip`) with the user's Firebase ID Token.
 * Enforces monthly free-tier quota (10 scans/mo) on the server and keeps GEMINI_API_KEY secret.
 */
export async function scanBetSlipViaProxy(
  file: File,
  idToken: string,
  ref: RefData,
): Promise<ParsedBetSlip> {
  const { data, mimeType } = await fileToBase64(file);
  const baseUrl =
    FUNCTIONS_BASE_URL.replace(/\/$/, '') ||
    'https://us-central1-vaultkeeperbet.cloudfunctions.net';

  const res = await fetch(`${baseUrl}/scanBetSlip`, {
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

  const rawBody = await res.text();
  let payload: { rawText?: string; error?: string; code?: string } = {};
  if (rawBody.trim()) {
    try {
      payload = JSON.parse(rawBody) as { rawText?: string; error?: string; code?: string };
    } catch {
      if (res.status === 402) {
        throw new PaywallRequiredError();
      }
      if (res.status === 503 || res.status === 504) {
        throw new Error(
          `IA Visión agotó el tiempo de espera por alta demanda temporal (${res.status}).`,
        );
      }
      throw new Error(`Respuesta inválida del servidor IA (${res.status}).`);
    }
  }

  if (res.status === 402 || payload.code === 'PAYWALL_REQUIRED') {
    throw new PaywallRequiredError(payload.error);
  }
  if (res.status === 403 && payload.code === 'EMAIL_VERIFICATION_REQUIRED') {
    throw new EmailVerificationRequiredError(payload.error);
  }
  if (res.status === 403 && payload.code === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
    throw new DisposableEmailError(payload.error);
  }
  if (res.status === 429) {
    const rlCode =
      payload.code === 'FAIR_USE_LIMIT_REACHED' ? 'FAIR_USE_LIMIT_REACHED' : 'RATE_LIMITED';
    throw new ScanRateLimitError(payload.error, rlCode);
  }

  if (!res.ok || !payload.rawText) {
    throw new Error(payload.error || `Error del servidor IA (${res.status}).`);
  }
  return normalizeGeminiResponse(payload.rawText, ref);
}

/**
 * Analyzes a sportsbook bet-slip screenshot using Gemini Vision (gemini-4-hydrogen)
 * with structured JSON output and low-latency thinking_level: 'low'.
 */
export async function scanBetSlipWithGemini(
  file: File,
  apiKey: string,
  ref: RefData,
): Promise<ParsedBetSlip> {
  const { data, mimeType } = await fileToBase64(file);
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  const leaguesHint = ref.leagues.slice(0, 15).join(', ');
  const prompt = buildVisionPrompt(leaguesHint);
  const candidateModels = [GEMINI_VISION_MODEL, ...GEMINI_FALLBACK_MODELS];

  let lastErr: unknown = null;
  for (const model of candidateModels) {
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          input: [
            { type: 'text', text: prompt },
            { type: 'image', data, mime_type: mimeType },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SLIP_JSON_SCHEMA,
          },
        },
        {
          timeout_ms: 20_000,
          retries: { strategy: 'none' },
        },
      );

      const rawText = interaction.output_text || '';
      if (!rawText.trim()) {
        throw new Error('Gemini devolvió una respuesta vacía.');
      }
      return normalizeGeminiResponse(rawText, ref);
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Gemini 4 Vision tiene alta demanda temporal.');
}
