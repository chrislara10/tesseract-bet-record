import type { BetLeg, BetResult, RefData } from '../types/bet';

export interface ParsedBetSlip {
  sportsbook?: string;
  league?: string;
  team?: string;
  betType?: string;
  betCategory?: string;
  betAmount?: number;
  odds?: number;
  result?: BetResult;
  spread?: number | null;
  total?: number | null;
  overUnder?: 'Over' | 'Under' | null;
  betDate?: string;
  player?: string;
  propTarget?: string;
  description?: string;
  legs: BetLeg[];
  isSgp?: boolean;
  detectedFields: string[];
  rawText: string;
}

export const MEXICO_SPORTSBOOKS = [
  'Bet365',
  'Betano',
  'Stake',
  'PlayDoIt',
  'Draftea',
  'Caliente',
  'Novibet',
  'Codere',
  'Winpot',
  'Rushbet',
] as const;

const KNOWN_BOOKS = [
  ...MEXICO_SPORTSBOOKS,
  'DraftKings',
  'FanDuel',
  'PointsBet',
  'William Hill',
  'BetMGM',
  'Caesars',
  'Betway',
  '1xBet',
  'Pinnacle',
  'SugarHouse',
  'BetRivers',
  'ESPN BET',
];

/**
 * Converts decimal odds (e.g. 2.40, 1.91) to American odds (+140, -110).
 */
export function decimalToAmerican(dec: number): number {
  if (!Number.isFinite(dec) || dec <= 1.01) return -1000;
  if (dec >= 2.0) return Math.round((dec - 1) * 100);
  return Math.round(-100 / (dec - 1));
}

export function formatLegsSummary(legs: BetLeg[]): string {
  return legs
    .map((l, idx) => {
      const parts = [l.selection || l.matchup];
      if (l.selection && l.matchup) parts.push(`(${l.matchup})`);
      if (l.odds != null) parts.push(`[${l.odds > 0 ? `+${l.odds}` : l.odds}]`);
      return `${idx + 1}) ${parts.join(' ')}`;
    })
    .join(' | ');
}

function extractLineOdds(line: string): number | null {
  // Accept @, ©, 0, O, Q before +/-XXX because Tesseract often misreads the "@" symbol as "0" or "©"
  const am = /(?:^|[\s(@©0OQ])\s*([+-]\d{3,4})(?=\s|$|[,)])/.exec(line);
  if (am) {
    const val = Number(am[1]);
    if (Number.isFinite(val) && Math.abs(val) >= 100 && Math.abs(val) <= 10000) return val;
  }
  const dec = /(?:@|cuota|odds)\s*[:.]?\s*(\d+\.\d{2})\b/i.exec(line);
  if (dec) {
    const val = Number(dec[1]);
    if (Number.isFinite(val) && val >= 1.05 && val <= 50) return decimalToAmerican(val);
  }
  return null;
}

function stripOddsAndIcons(line: string): string {
  return line
    .replace(/(?:[@©0OQ]\s*)?[+-]\d{3,4}(?=\s|$|[,)])/g, '')
    .replace(/\([+-]\d{3,4}\)/g, '')
    // Strip leading OCR icon noise like "© D ", "O O ", "O © ", "[XX J + ", "1 "
    .replace(/^(?:[\[\]()|©®•·*×✓✔+]|(?:[O0oDBY1]\b))+\s*/g, '')
    .replace(/^(?:[\[\]()|©®•·*×✓✔+]|(?:[O0oDBY1]\b))+\s*/g, '')
    .replace(/^[^\p{L}\p{N}+-]+/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const NOISE_LINE_RE =
  /^(?:apuesta\s+combinada|combinada|parlay|same\s+game\s+parlay|sgp|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder|[a-z0-9]?\s*selecciones|importe|stake|wager|to\s+win|payout|pago\s+potencial|ganancia|cuota\s+total|total\s+odds|retiro\s+de\s+fondo|cash\s*out|pendiente|ganada|perdida|nula|won|lost|pending|open|\d+\s*-\s*\d+|\d+(?:[.,]\d+)?|[a-z]{1,2})$/i;

const PROP_KEYWORD_RE =
  /\b(puntos|points|rebotes|rebounds|asistencias|asistencias|assists|triples|3pm|strikeouts|hits|yardas|yards|touchdowns?|goles|goals|tiros|shots|tarjetas|córners|corners|btts|ambos\s+equipos|doble\s+oportunidad)\b/i;

const MARKET_CUE_RE =
  /(?:\b(?:over|under|más\s*de|mas\s*de|menos\s*de)\s*\d|\b(?:over|under|más\s+de|mas\s+de|menos\s+de|alta|baja|moneyline|ml|ganador|1x2|hándicap|handicap|spread|run\s+line|puck\s+line|total\s+de)\b)/i;

function normalizeMatchup(cleaned: string): string {
  return cleaned.replace(/\s+©\s+/g, ' @ ').replace(/\s+/g, ' ').trim();
}

function isMatchupLine(cleaned: string): boolean {
  if (!cleaned || cleaned.length < 5 || cleaned.length > 70) return false;
  if (MARKET_CUE_RE.test(cleaned) || PROP_KEYWORD_RE.test(cleaned)) return false;
  // Explicit "A @ B", "A © B" (Tesseract misread of @), "A vs B", "A v B"
  if (/^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,32}\s+(?:@|©|vs\.?|v\.)\s+[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,32}$/i.test(cleaned)) {
    return true;
  }
  // "DAL Mavericks - POR Trail Blazers" (both sides have letters, not a player prop)
  if (/^[A-Z0-9][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,28}\s+-\s+[A-Z0-9][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,28}$/.test(cleaned)) {
    const [left, right] = cleaned.split(/\s+-\s+/);
    if (left.split(' ').length >= 1 && right.split(' ').length >= 1 && !/\d{3}/.test(cleaned)) {
      return true;
    }
  }
  return false;
}

function isSubjectLine(cleaned: string): boolean {
  // Team or player name on its own line before a market line (e.g. "MIN vikings", "Justin Jefferson")
  if (!cleaned || cleaned.length < 4 || cleaned.length > 42) return false;
  if (/\d/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/);
  return words.length >= 2 && words.length <= 4 && /^[A-Za-zÁÉÍÓÚÑáéíóúñ.'\s-]+$/.test(cleaned);
}

function isPickLine(rawLine: string, cleaned: string): boolean {
  if (!cleaned || cleaned.length < 3) return false;
  if (MARKET_CUE_RE.test(cleaned) || PROP_KEYWORD_RE.test(cleaned)) return true;
  // Spread pick like "Lakers +4.5" or "Chiefs -3.5"
  if (/[A-Za-z]{3,}\s+[+-]\d+(?:\.5)?\b/.test(cleaned)) return true;
  // Line with explicit inline leg odds and team/player text
  if (extractLineOdds(rawLine) != null && /[A-Za-z]{3,}/.test(cleaned)) return true;
  return false;
}

function extractLegs(text: string, allBooks: string[]): BetLeg[] {
  const bookSet = new Set(allBooks.map((b) => b.toLowerCase()));
  const rawLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const legs: BetLeg[] = [];
  let currentMatchup = '';
  let lastSubject = '';
  let pending: BetLeg | null = null;

  const flushPending = () => {
    if (!pending) return;
    if (pending.selection || pending.matchup) {
      legs.push({
        matchup: pending.matchup || currentMatchup,
        selection: pending.selection.trim(),
        odds: pending.odds ?? null,
        result: pending.result ?? 'Pending',
      });
    }
    pending = null;
  };

  for (const rawLine of rawLines) {
    // Skip header/stake/payout/bookmaker/odds-label lines
    if (
      /\b(apuesta\s+combinada|combinada|same\s+game\s+parlay|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder|selecciones|importe|stake|wager|to\s+win|payout|pago\s+potencial|cuota\s+total|total\s+odds|retiro\s+de\s+fondo)\b/i.test(
        rawLine,
      ) ||
      /^(?:apuesta|cuota|momio|odds|monto|risk|bet\s+amount)\s*[:.]?\s*/i.test(rawLine)
    ) {
      continue;
    }

    const cleaned = stripOddsAndIcons(rawLine);
    if (!cleaned || NOISE_LINE_RE.test(cleaned)) continue;
    if (bookSet.has(cleaned.toLowerCase().replace(/\.mx|\.com/g, ''))) continue;
    // Skip pure league + market header lines like "MLB · Moneyline" or "NBA Hándicap"
    if (
      /^(?:nba|nfl|mlb|nhl|ncaab|ncaaf|mls|epl|ufc|atp|wta|f1|soccer|tennis|golf)[\s·|-]+(?:moneyline|ml|spread|hándicap|handicap|total|over\/under|prop|straight)$/i.test(
        cleaned,
      )
    ) {
      continue;
    }

    const lineOdds = extractLineOdds(rawLine);

    if (isMatchupLine(cleaned)) {
      const normalized = normalizeMatchup(cleaned);
      lastSubject = '';
      if (pending && !pending.matchup) {
        // Pick-before-matchup layout (e.g. Novibet): attach matchup and close leg
        pending.matchup = normalized;
        if (pending.odds == null && lineOdds != null) pending.odds = lineOdds;
        flushPending();
      } else {
        // Matchup-before-pick layout (e.g. SGP / Bet365 / DraftKings)
        flushPending();
        currentMatchup = normalized;
      }
      continue;
    }

    if (isPickLine(rawLine, cleaned)) {
      const startsNewMarket =
        MARKET_CUE_RE.test(cleaned) || /[A-Za-z]{3,}\s+[+-]\d+(?:\.5)?\b/.test(cleaned);
      const isPropLabel = PROP_KEYWORD_RE.test(cleaned) && !MARKET_CUE_RE.test(cleaned);

      if (pending) {
        // Merge a player/prop label line (e.g. "Franz Wagner - Puntos") onto an existing O/U line ("Más de 22.5")
        if (
          isPropLabel &&
          MARKET_CUE_RE.test(pending.selection) &&
          !PROP_KEYWORD_RE.test(pending.selection)
        ) {
          pending.selection = `${cleaned} · ${pending.selection}`;
          if (pending.odds == null && lineOdds != null) pending.odds = lineOdds;
          lastSubject = '';
          continue;
        }
        // Or merge an O/U line onto an existing player/prop line
        if (
          startsNewMarket &&
          PROP_KEYWORD_RE.test(pending.selection) &&
          !MARKET_CUE_RE.test(pending.selection)
        ) {
          pending.selection = `${pending.selection} · ${cleaned}`;
          if (pending.odds == null && lineOdds != null) pending.odds = lineOdds;
          lastSubject = '';
          continue;
        }
        // Otherwise this is a brand-new selection (common in SGP!)
        flushPending();
      }

      const selectionText = lastSubject ? `${lastSubject} · ${cleaned}` : cleaned;
      lastSubject = '';
      pending = {
        matchup: currentMatchup,
        selection: selectionText,
        odds: lineOdds,
        result: 'Pending',
      };
      continue;
    }

    // Subject line (e.g. "MIN vikings" or "Justin Jefferson") right before a market line
    if (isSubjectLine(cleaned)) {
      if (pending) flushPending();
      lastSubject = cleaned;
    }
  }

  flushPending();
  // Deduplicate identical legs so the first selection is never repeated
  const seen = new Set<string>();
  return legs.filter((leg) => {
    const key = `${leg.matchup.toLowerCase()}|${leg.selection.toLowerCase()}`;
    if (!leg.selection && !leg.matchup) return false;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Parses raw OCR text from a sportsbook bet-slip screenshot into structured Bet fields.
 */
export function parseBetSlipText(rawText: string, ref: RefData): ParsedBetSlip {
  const text = rawText.replace(/\r/g, '\n');
  const lower = text.toLowerCase();
  const detectedFields: string[] = [];
  const out: ParsedBetSlip = { legs: [], detectedFields, rawText };

  // 1. Sportsbook
  const allBooks = Array.from(
    new Set([...ref.sportsbooks.map((s) => s.name), ...KNOWN_BOOKS]),
  );
  for (const book of allBooks) {
    if (book.length >= 3 && lower.includes(book.toLowerCase())) {
      out.sportsbook = book;
      detectedFields.push('Sportsbook');
      break;
    }
  }

  // 1b. Extract multi-leg selections (Parlay / SGP)
  const legs = extractLegs(text, allBooks);
  if (legs.length >= 2) {
    out.legs = legs;
    detectedFields.push(`${legs.length} selecciones`);
  }

  // 2. Bet Category (Parlay / Combinada / Straight)
  const isExplicitSgp =
    /\b(sgp|same\s+game|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder)\b/i.test(text);
  if (
    legs.length >= 2 ||
    isExplicitSgp ||
    /\b(parlay|combinada|acumulada|múltiple|multiple|\d*\s*selecciones)\b/i.test(text)
  ) {
    out.betCategory = 'Parlay';
    detectedFields.push('Categoría');
  } else if (/\bteaser\b/i.test(text)) {
    out.betCategory = 'Teaser';
    detectedFields.push('Categoría');
  } else {
    out.betCategory = 'Straight';
  }

  // 3. Result (Win / Loss / Push / Pending)
  if (/\b(won|win|ganada|ganó|pagada|cashed|settled\s*win)\b/i.test(text)) {
    out.result = 'Win';
    detectedFields.push('Resultado');
  } else if (/\b(lost|loss|perdida|perdió)\b/i.test(text)) {
    out.result = 'Loss';
    detectedFields.push('Resultado');
  } else if (/\b(push|void|empate|anulada|nula|reembolsada)\b/i.test(text)) {
    out.result = 'Push';
    detectedFields.push('Resultado');
  } else if (/\b(open|pending|abierta|pendiente|en juego|live)\b/i.test(text)) {
    out.result = 'Pending';
  }

  // 4. Bet Type + Spread / Total / O/U
  const ouMatch = /\b(over|under|más de|mas de|menos de|alta|baja)\s*(\d+(?:\.\d+)?)\b/i.exec(text);
  const isProp = /\b(prop|strikeouts|rebounds|rebotes|assists|asistencias|points|puntos|triples|touchdown|goles|tarjetas|córners)\b/i.test(
    text,
  );
  if (isProp) {
    out.betType = 'Prop';
    detectedFields.push('Tipo');
    if (ouMatch) {
      const dir = ouMatch[1].toLowerCase();
      out.overUnder =
        dir.startsWith('o') || (dir.startsWith('m') && !dir.startsWith('men')) || dir === 'alta'
          ? 'Over'
          : 'Under';
      const totalVal = Number(ouMatch[2]);
      if (Number.isFinite(totalVal)) out.total = totalVal;
    }
  } else if (ouMatch || /\b(total|over\/under|totales)\b/i.test(text)) {
    out.betType = 'Total';
    detectedFields.push('Tipo');
    if (ouMatch) {
      const dir = ouMatch[1].toLowerCase();
      out.overUnder =
        dir.startsWith('o') || (dir.startsWith('m') && !dir.startsWith('men')) || dir === 'alta'
          ? 'Over'
          : 'Under';
      const totalVal = Number(ouMatch[2]);
      if (Number.isFinite(totalVal)) out.total = totalVal;
    }
  } else if (/\b(spread|hándicap|handicap|run line|puck line|ats)\b/i.test(text)) {
    out.betType = 'Spread';
    detectedFields.push('Tipo');
  } else if (/\b(moneyline|ml|ganador|1x2|resultado final|a ganar)\b/i.test(text)) {
    out.betType = 'Moneyline';
    detectedFields.push('Tipo');
  }

  // Spread value like -5.5 or +3.5 (distinct from American odds >= 100)
  const spreadMatch = /(?:^|[\s(])([+-](?:[0-4]?\d)(?:\.5)?)(?=[\s),]|$)/.exec(text);
  if (spreadMatch) {
    const val = Number(spreadMatch[1]);
    if (Number.isFinite(val) && Math.abs(val) <= 45 && Math.abs(val) > 0) {
      out.spread = val;
      if (!out.betType) {
        out.betType = 'Spread';
        detectedFields.push('Tipo');
      }
    }
  }

  // 5. Odds: prioritize total/header odds on parlays; fallback to first American or Decimal odds
  const totalOddsMatch =
    /(?:cuota\s+total|total\s+odds|combinada|parlay|same\s+game\s+parlay|sgp|crear\s+apuesta|creador\s+de\s+apuestas)[^\n]{0,28}(?:[@©0OQ]\s*)?([+-]\d{3,4})/i.exec(
      text,
    );
  const americanMatch = totalOddsMatch ?? /(?:^|[\s(@©0OQ])\s*([+-]\d{3,4})(?=\s|$|[,)])/.exec(text);
  if (americanMatch) {
    const val = Number(americanMatch[1]);
    if (Number.isFinite(val) && Math.abs(val) >= 100 && Math.abs(val) <= 10000) {
      out.odds = val;
      detectedFields.push('Odds');
    }
  } else {
    const decMatch =
      /(?:cuota\s+total|total\s+odds|odds|cuota|momio|@)\s*[:.]?\s*(\d+\.\d{2})\b/i.exec(text) ??
      /\b([1-9]\.\d{2})\b/.exec(text);
    if (decMatch) {
      const dec = Number(decMatch[1]);
      if (Number.isFinite(dec) && dec >= 1.05 && dec <= 50) {
        out.odds = decimalToAmerican(dec);
        detectedFields.push('Odds');
      }
    }
  }

  // 6. Bet Amount / Stake (prioritize explicit stake/wager/apuesta/importe labels over payout/to win)
  const stakeLabelMatch =
    /(?:stake|wager|risk|bet amount|importe|monto|apostado|apuesta(?!\s+(?:combinada|simple|múltiple|multiple)))[^\n\d+-]{0,30}(?:\$|€|mxn|usd)\s*(\d{1,6}(?:[.,]\d{1,2})?)/i.exec(
      text,
    ) ??
    /(?:stake|wager|risk|bet amount|importe|monto|apostado|apuesta(?!\s+(?:combinada|simple|múltiple|multiple)))\s*[:.]?\s*(?:\$|€|mxn|usd)?\s*(?<![+-])(\d{1,6}(?:[.,]\d{1,2})?)/i.exec(
      text,
    );
  if (stakeLabelMatch) {
    const amt = Number(stakeLabelMatch[1].replace(',', '.'));
    if (Number.isFinite(amt) && amt > 0) {
      out.betAmount = amt;
      detectedFields.push('Monto');
    }
  } else {
    // Fallback: first currency amount not preceded by "to win" / "payout" / "ganancia"
    const lines = text.split('\n');
    for (const line of lines) {
      if (/\b(to win|payout|return|ganancia|pago potencial|cobro)\b/i.test(line)) continue;
      const curMatch = /(?:\$|€)\s*(\d{1,6}(?:[.,]\d{1,2})?)/.exec(line);
      if (curMatch) {
        const amt = Number(curMatch[1].replace(',', '.'));
        if (Number.isFinite(amt) && amt > 0) {
          out.betAmount = amt;
          detectedFields.push('Monto');
          break;
        }
      }
    }
  }

  // 7. League & Team match against REF catalog
  for (const lg of ref.leagues) {
    const re = new RegExp(`\\b${lg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(text)) {
      out.league = lg;
      detectedFields.push('Liga');
      break;
    }
  }

  // Match team name (prefer teams in detected league first, then all leagues)
  const leagueSearchOrder = out.league
    ? [out.league, ...Object.keys(ref.teamsByLeague).filter((l) => l !== out.league)]
    : Object.keys(ref.teamsByLeague);

  for (const lg of leagueSearchOrder) {
    const teams = ref.teamsByLeague[lg] ?? [];
    for (const tm of teams) {
      if (tm.length < 4) continue;
      if (lower.includes(tm.toLowerCase())) {
        out.team = tm;
        if (!out.league) {
          out.league = lg;
          detectedFields.push('Liga');
        }
        detectedFields.push('Equipo');
        break;
      }
      // Also match distinctive mascot/last word (e.g. "Lakers", "Yankees", "Pistons")
      const parts = tm.split(' ');
      const last = parts[parts.length - 1];
      if (
        last.length >= 5 &&
        !['football', 'basketball', 'classic', 'bowl', 'tournament'].includes(last.toLowerCase())
      ) {
        const re = new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(text)) {
          out.team = tm;
          if (!out.league) {
            out.league = lg;
            detectedFields.push('Liga');
          }
          detectedFields.push('Equipo');
          break;
        }
      }
    }
    if (out.team) break;
  }

  // 8. Finalize Parlay / Same Game Parlay title & description when multiple legs were detected
  if (out.legs.length >= 2) {
    const uniqueMatchups = Array.from(
      new Set(out.legs.map((l) => l.matchup.trim()).filter(Boolean)),
    );
    const isSgp = isExplicitSgp || uniqueMatchups.length === 1;
    out.isSgp = isSgp;

    if (isSgp) {
      const base = uniqueMatchups[0] || out.team || 'Same Game Parlay';
      out.team = `${base} (SGP · ${out.legs.length} sel.)`;
    } else if (uniqueMatchups.length >= 2) {
      const shortNames = uniqueMatchups.slice(0, 3).map((m) => m.split(/\s+(?:@|vs\.?|v\.|-)\s+/i)[0].trim());
      const extra = uniqueMatchups.length > 3 ? ` +${uniqueMatchups.length - 3}` : '';
      out.team = `${shortNames.join(' · ')}${extra}`;
    } else {
      out.team = `Combinada (${out.legs.length} selecciones)`;
    }

    out.description = formatLegsSummary(out.legs);
  }

  return out;
}
