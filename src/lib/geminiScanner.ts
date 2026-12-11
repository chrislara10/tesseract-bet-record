import { GoogleGenAI } from '@google/genai';
import type { BetLeg, BetResult, RefData } from '../types/bet';
import { formatLegsSummary, type ParsedBetSlip } from './ocrParser';

const GEMINI_KEY_STORAGE = 'bettracker.gemini_api_key';
export const GEMINI_VISION_MODEL = 'gemini-4-hydrogen';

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
  sportsbook?: string | null;
  league?: string | null;
  betType?: string | null;
  betCategory?: 'Straight' | 'Parlay' | 'Teaser' | null;
  isSgp?: boolean | null;
  team?: string | null;
  betAmount?: number | null;
  odds?: number | null;
  result?: BetResult | null;
  betDate?: string | null;
  spread?: number | null;
  total?: number | null;
  overUnder?: 'Over' | 'Under' | null;
  player?: string | null;
  propTarget?: string | null;
  legs?: Array<{
    matchup?: string | null;
    selection?: string | null;
    odds?: number | null;
    result?: BetResult | null;
  }> | null;
}

const SLIP_JSON_SCHEMA = {
  type: 'object',
  properties: {
    sportsbook: {
      type: 'string',
      nullable: true,
      description:
        'Sportsbook name if visible (e.g. Bet365, Caliente, Novibet, Betano, Stake, PlayDoIt, Draftea, Codere, DraftKings, FanDuel).',
    },
    league: {
      type: 'string',
      nullable: true,
      description:
        'Sport league inferred from teams, players, or sport ball icons (e.g. NBA, NFL, MLB, NHL, Soccer, NCAAB, NCAAF, UFC, Tennis).',
    },
    betType: {
      type: 'string',
      nullable: true,
      description: 'One of: Moneyline, Spread, Total, Prop, Future.',
    },
    betCategory: {
      type: 'string',
      enum: ['Straight', 'Parlay', 'Teaser'],
      description:
        'Parlay if 2+ selections / Apuesta Combinada / Creador de Apuestas / Same Game Parlay, otherwise Straight.',
    },
    isSgp: {
      type: 'boolean',
      description: 'True if Same Game Parlay / Creador de Apuestas / Crear Apuesta (all legs in one game).',
    },
    team: {
      type: 'string',
      nullable: true,
      description:
        'Main team name for a straight bet, or concise summary title for a parlay/SGP (e.g. "CHI Bulls · DET Pistons · NO Pelicans +1" or "MIN Vikings (SGP · 2 sel.)").',
    },
    betAmount: {
      type: 'number',
      nullable: true,
      description: 'Stake / wager amount risked (NOT payout or to-win).',
    },
    odds: {
      type: 'number',
      nullable: true,
      description:
        'Total American odds as integer (e.g. +205 -> 205, -110 -> -110). If slip shows decimal odds (e.g. 2.40), convert to American (+140).',
    },
    result: {
      type: 'string',
      enum: ['Win', 'Loss', 'Push', 'Pending'],
      description:
        'Overall bet status. Read visual icons carefully: green checkmark/won = Win, red X/lost = Loss, void/push = Push, open/clock/unsettled = Pending.',
    },
    betDate: {
      type: 'string',
      nullable: true,
      description: 'Bet date in YYYY-MM-DD format if visible on slip, otherwise null.',
    },
    spread: { type: 'number', nullable: true },
    total: { type: 'number', nullable: true },
    overUnder: { type: 'string', enum: ['Over', 'Under'], nullable: true },
    player: { type: 'string', nullable: true },
    propTarget: { type: 'string', nullable: true },
    legs: {
      type: 'array',
      description: 'List of ALL individual selections/legs if the slip has 2 or more legs.',
      items: {
        type: 'object',
        properties: {
          matchup: {
            type: 'string',
            description: 'Matchup for this leg (e.g. "CHI Bulls @ ORL Magic"). Empty string if not shown.',
          },
          selection: {
            type: 'string',
            description: 'Pick description (e.g. "Franz Wagner - Puntos · Más de 22.5" or "MIN Vikings · Ganador del partido").',
          },
          odds: {
            type: 'number',
            nullable: true,
            description: 'Individual leg American odds if shown (e.g. -294), otherwise null.',
          },
          result: {
            type: 'string',
            enum: ['Win', 'Loss', 'Push', 'Pending'],
            description: 'Leg status from green checkmark (Win), red X (Loss), or clock/open (Pending).',
          },
        },
        required: ['matchup', 'selection', 'result'],
      },
    },
  },
  required: ['betCategory', 'isSgp', 'result', 'legs'],
};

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
  const ai = new GoogleGenAI({ apiKey });

  const leaguesHint = ref.leagues.slice(0, 15).join(', ');
  const prompt = [
    'You are an expert sports betting slip parser. Analyze this bet slip screenshot and return ONLY valid JSON matching the schema.',
    'Pay close attention to visual cues:',
    '- Green checkmark icon = Win; Red X icon = Loss; Gray/Void = Push; Clock/Open/no icon = Pending.',
    '- Sport ball icons (basketball = NBA, football = NFL, baseball = MLB, soccer ball = Soccer) help identify the league.',
    '- For parlays ("Apuesta Combinada", "Parlay") and Same Game Parlays ("Creador de Apuestas", "Crear Apuesta", "SGP"), extract EVERY SINGLE selection into `legs[]` with its exact decimal line (e.g. 22.5, 0.5), matchup, leg odds, and leg status.',
    '- `odds` at the top level MUST be the overall/total American odds of the ticket (e.g. +205 -> 205, +186 -> 186). Convert decimal odds to American integers.',
    '- `betAmount` MUST be the wager/stake risked ("Importe", "Importe del retiro de fondo", "Apuesta", "Stake"), NOT the payout.',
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

  const rawText = interaction.output_text || '{}';
  const parsedJson = JSON.parse(rawText) as GeminiSlipResponse;

  const legs: BetLeg[] = (parsedJson.legs ?? [])
    .filter((l) => Boolean(l.selection || l.matchup))
    .map((l) => ({
      matchup: (l.matchup ?? '').trim(),
      selection: (l.selection ?? '').trim(),
      odds: typeof l.odds === 'number' && Number.isFinite(l.odds) ? Math.round(l.odds) : null,
      result: l.result ?? 'Pending',
    }));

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
    sportsbook: parsedJson.sportsbook ?? undefined,
    league: parsedJson.league ?? undefined,
    team: parsedJson.team ?? undefined,
    betType: parsedJson.betType ?? undefined,
    betCategory:
      legs.length >= 2 ? 'Parlay' : (parsedJson.betCategory ?? 'Straight'),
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
    spread: typeof parsedJson.spread === 'number' ? parsedJson.spread : null,
    total: typeof parsedJson.total === 'number' ? parsedJson.total : null,
    overUnder: parsedJson.overUnder ?? null,
    description: legs.length >= 2 ? formatLegsSummary(legs) : undefined,
    legs,
    detectedFields,
    rawText,
  };
}
