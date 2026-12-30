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
  scanReceiptId?: string;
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

function normalizeBookKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\.(?:mx|com|bet|net|org)\b/g, '')
    .replace(/\bsportsbook\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Canonicalizes a sportsbook name against the user's configured REF sportsbooks first
 * (preventing duplicate case-mismatched rows like "PLAYDOIT" vs "PlayDoIt" in Bankroll),
 * then against known MX/US sportsbooks.
 */
export function canonicalizeSportsbook(
  candidate: string | undefined | null,
  ref?: Pick<RefData, 'sportsbooks'>,
): string | undefined {
  if (!candidate || !candidate.trim()) return undefined;
  const key = normalizeBookKey(candidate);
  if (!key) return undefined;

  if (ref?.sportsbooks) {
    const userMatch = ref.sportsbooks.find((sb) => normalizeBookKey(sb.name) === key);
    if (userMatch) return userMatch.name;
  }
  const knownMatch = KNOWN_BOOKS.find((b) => normalizeBookKey(b) === key);
  if (knownMatch) return knownMatch;

  return candidate.trim().slice(0, 60);
}

/**
 * Canonicalizes a league label against `ref.leagues` (e.g. mapping "NCAAB" -> "NCAAM",
 * "Fútbol"/"MLS"/"EPL"/"La Liga"/"Serie A" -> "Soccer") so `<select>` and analytics match 100%.
 */
export function canonicalizeLeague(
  candidate: string | undefined | null,
  ref?: Pick<RefData, 'leagues'>,
): string | undefined {
  if (!candidate || !candidate.trim()) return undefined;
  const raw = candidate.trim();
  const leagues = ref?.leagues ?? [];
  const exact = leagues.find((l) => l.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;

  const lower = raw.toLowerCase();
  if (/^(?:ncaab|ncaa\s*basketball|college\s*basketball|cbb)$/i.test(lower)) {
    return leagues.find((l) => /^ncaam$/i.test(l)) ?? leagues.find((l) => /^ncaab$/i.test(l)) ?? raw;
  }
  if (/^(?:ncaaf|ncaa\s*football|college\s*football|cfb)$/i.test(lower)) {
    return leagues.find((l) => /^ncaaf$/i.test(l)) ?? raw;
  }
  if (
    /^(?:soccer|f[úu]tbol|mls|epl|premier\s*league|la\s*liga|serie\s*a|bundesliga|ligue\s*1|liga\s*mx|champions\s*league|j-?league|a-?league)$/i.test(
      lower,
    )
  ) {
    return leagues.find((l) => /^soccer$/i.test(l)) ?? raw;
  }
  return raw.slice(0, 40);
}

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
  // Do not extract game scores like "35:14" or timestamps; look for explicit +/-XXX American odds
  const am = /(?:^|[\s(@©0OQ])\s*([+-]\d{3,4})(?=\s|$|[,)])/.exec(line);
  if (am) {
    const val = Number(am[1]);
    if (Number.isFinite(val) && Math.abs(val) >= 100 && Math.abs(val) <= 10000) return val;
  }
  const dec = /(?:@|cuota|odds)\s*[:.]?\s*(\d+[.,]\d{2})\b/i.exec(line);
  if (dec) {
    const val = Number(dec[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 1.05 && val <= 50) return decimalToAmerican(val);
  }
  return null;
}

function stripOddsAndIcons(line: string): string {
  return line
    .replace(/(?:[@©0OQ]\s*)?[+-]\d{3,4}(?=\s|$|[,)])/g, '')
    .replace(/\([+-]\d{3,4}\)/g, '')
    // Strip trailing early-payout "[PA]" / "PA" badge on PlayDoIt market lines
    .replace(/\s+\[?PA\]?$/g, '')
    // Strip leading OCR icon noise while preserving "1+" prop lines (e.g. "1+ -140")
    .replace(/^(?:[\[\]()|©®•·*×✓✔+>,;]|(?:[O0oDBYe]|1(?!\+))\b)+\s*/g, '')
    .replace(/^(?:[\[\]()|©®•·*×✓✔+>,;]|(?:[O0oDBYe]|1(?!\+))\b)+\s*/g, '')
    .replace(/^(?:[\[\]()|©®•·*×✓✔+>,;]|(?:[O0oDBYe]|1(?!\+))\b)+\s*/g, '')
    .replace(/^[^\p{L}\p{N}+-]+/u, '')
    // Strip trailing OCR checkmark/cross noise icons like " ©" or " Q" or " @"
    .replace(/\s+[@©®•Q&]$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const NOISE_LINE_RE =
  /^(?:apuesta\s+combinada|combinada|acumulador|parlay|same\s+game\s+parlay|sgp|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder|\d+\s*(?:selecciones|opciones)|[a-z0-9]?\s*selecciones|importe|apuesta\s+total|momios|stake|wager|to\s+win|payout|pago\s+potencial|ganancia(?:\s+total|\s+potencial)?|cuota\s+total|total\s+odds|retiro\s+de\s+fondo|cash\s*out|pendiente|ganad[ao]s?|ganadoras?|perdid[ao]s?|perdedor(?:a|as)?|anulad[ao]|nula|won|lost|pending|open|\d+\s*[-:]\s*\d+|\d+(?:[.,]\d+)?|[a-z]{1,2}|[lj]{1,2})$/i;

const PROP_KEYWORD_RE =
  /\b(puntos|points|rebotes|rebounds|asistencias|assists|triples|3pm|strikeouts|hits|yardas|yards|touchdowns?|anotador|goles|goals|tiros|remates|shots|tarjetas|córners|corners|btts|ambos\s+equipos|ambas\s+mitades|doble\s+oportunidad|1[ªa°*2]?\s*mitad)\b/i;

const MARKET_CUE_RE =
  /(?:\b(?:over|under|más\s*de|mas\s*de|menos\s*de)\s*[\do0-9]|\b(?:over|under|más\s+de|mas\s+de|menos\s+de|alta|baja|moneyline|ml|ganador|1x2|empate|resultado\s+final|hándicap|handicap|spread|run\s+line|puck\s+line|totales?|total\s+de)\b)/i;

const SOCCER_CUE_RE =
  /\b(goles|córners|corners|tiros\s+de\s+esquina|remates\s+a\s+puerta|remates\s+totales|tiempo\s+regular|ambas\s+mitades|pago\s+anticipado\s+por\s+2\s+goles|1[ªa°*2]?\s*mitad|empate|juventus|monza|tottenham|liverpool|hull\s+city|espanyol|celta\s+vigo|manchester\s+city|barcelona|real\s+sociedad|as\s+roma|real\s+zaragoza|malaga|levski\s+sofia|ludogorets|whitecaps|new\s+england\s+revolution|cerezo\s+osaka|jef\s+united|wellington\s+phoenix|auckland\s+fc)\b/i;

const SHORT_TIMESTAMP_LINE_RE =
  /\b(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])\s*[^\w\s]\s*\d{1,2}:\d{2}\b/;

function extractBetDate(text: string, now = new Date()): string | undefined {
  // 1. DD/MM/YYYY or DD-MM-YYYY (Novibet / Caliente / Bet365 MX)
  const dmy = /\b(0?[1-9]|[12]\d|3[01])[\/-](0?[1-9]|1[0-2])[\/-](20\d{2})\b/.exec(text);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  // 2. ISO YYYY-MM-DD
  const iso = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(text);
  if (iso) return iso[0];

  // 3. PlayDoIt / short DD/MM • HH:MM format without year (prefer ticket footer timestamp next to "ID:")
  const inferYear = (month: number, day: number): number => {
    const year = now.getUTCFullYear();
    const candidateUtc = Date.UTC(year, month - 1, day);
    // Allow up to 30 days ahead for timezone/future game edge cases; otherwise roll back 1 year
    if (candidateUtc - now.getTime() > 30 * 86400_000) {
      return year - 1;
    }
    return year;
  };

  const footerDm = /\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\s*[^\w\s]\s*\d{1,2}:\d{2}[^\n]{0,30}\bID:\s*\d+/i.exec(
    text,
  );
  if (footerDm) {
    const dd = Number(footerDm[1]);
    const mm = Number(footerDm[2]);
    return `${inferYear(mm, dd)}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  const allShortDm = Array.from(
    text.matchAll(/\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\s*[^\w\s]\s*\d{1,2}:\d{2}\b/g),
  );
  if (allShortDm.length > 0) {
    const last = allShortDm[allShortDm.length - 1];
    const dd = Number(last[1]);
    const mm = Number(last[2]);
    return `${inferYear(mm, dd)}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  return undefined;
}

/**
 * Strips trailing match score (e.g. "4:3", "35:14") and fixes Tesseract misreads of "@"
 * ("€", "©", "Q", "E") between two team names on scored PlayDoIt matchup lines.
 */
function cleanScoredMatchupLine(line: string): { line: string; hadScore: boolean } {
  const scoreRe = /\s+\d{1,3}:\d{1,3}\s*$/;
  if (!scoreRe.test(line)) {
    return { line, hadScore: false };
  }
  const withoutScore = line.replace(scoreRe, '').trim();
  // On scored matchup lines, single separator tokens €, ©, Q, E between team names are misread "@"
  const fixedSep = withoutScore.replace(
    /^([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,34})\s+(?:©|€|Q|E)\s+([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,34})$/,
    '$1 @ $2',
  );
  return { line: fixedSep, hadScore: true };
}

/**
 * Reassembles wrapped multi-line OCR constructs produced by narrow mobile slip cards
 * (PlayDoIt wrapped 2-column matchups, unclosed "(incl. prórroga)", and split "Más De / 79,5").
 */
function preprocessOcrLines(text: string): string[] {
  const raw = text
    .split('\n')
    .map((l) =>
      l
        .replace(/prérroga/gi, 'prórroga')
        .replace(/\b1\*\s*mitad\b/gi, '1ª mitad')
        .trim(),
    )
    .filter(Boolean);

  const joined: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let curr = raw[i];

    // Join unclosed parenthesis onto next line, e.g. "(incl." + "prórroga)"
    while (
      i + 1 < raw.length &&
      (curr.match(/\(/g)?.length ?? 0) > (curr.match(/\)/g)?.length ?? 0) &&
      raw[i + 1].includes(')')
    ) {
      curr = `${curr} ${raw[i + 1]}`;
      i++;
    }

    // Join "... en cualquier" + "momento (incl. prórroga)"
    if (i + 1 < raw.length && /\ben\s+cualquier$/i.test(curr) && /^momento\b/i.test(raw[i + 1])) {
      curr = `${curr} ${raw[i + 1]}`;
      i++;
      while (
        i + 1 < raw.length &&
        (curr.match(/\(/g)?.length ?? 0) > (curr.match(/\)/g)?.length ?? 0) &&
        raw[i + 1].includes(')')
      ) {
        curr = `${curr} ${raw[i + 1]}`;
        i++;
      }
    }

    // Join "James Cook (BUF) Más De ©" + "79,5" (never join market label "Goles Más/Menos de" + live score "1")
    if (
      i + 1 < raw.length &&
      !/más\/menos\s+de/i.test(curr) &&
      /\b(?:más|mas|menos)\s+de(?:\s+[^0-9A-Za-z\n]{1,3}|\s+[eQoO©])?$/i.test(curr) &&
      /^\d+(?:[.,]\d+)?$/.test(raw[i + 1])
    ) {
      const base = curr.replace(/(?:\s+[^0-9A-Za-z\n]{1,3}|\s+[eQoO©])$/, '').trim();
      curr = `${base} ${raw[i + 1]}`;
      i++;
    }

    // Join "Rome Odunze (CHI) Más e" + "De 39,5"
    if (
      i + 1 < raw.length &&
      /\b(?:más|mas|menos)(?:\s+[^0-9A-Za-z\n]{1,3}|\s+[eQoO©])?$/i.test(curr) &&
      /^de\s*\d+(?:[.,]\d+)?$/i.test(raw[i + 1])
    ) {
      const base = curr.replace(/(?:\s+[^0-9A-Za-z\n]{1,3}|\s+[eQoO©])$/, '').trim();
      curr = `${base} ${raw[i + 1]}`;
      i++;
    }

    // Join "Josh Allen (BUF)" + "Más De 0,5"
    if (
      i + 1 < raw.length &&
      /^[A-Za-zÁÉÍÓÚÑáéíóúñ.' -]{3,36}\([A-Z]{2,4}\)\s*(?:[^0-9A-Za-z\n]{1,3})?$/.test(curr) &&
      /^(?:más|mas|menos|over|under)\s*(?:de\s*)?\d+(?:[.,]\d+)?$/i.test(raw[i + 1])
    ) {
      const base = curr.replace(/\)\s*[^0-9A-Za-z\n]{1,3}$/, ')').trim();
      curr = `${base} ${raw[i + 1]}`;
      i++;
    }

    // Reconstruct PlayDoIt 2-column wrapped matchup lines:
    // e.g. "Vancouver vs. New England 1:0" + "Whitecaps Revolution" -> "Vancouver Whitecaps vs. New England Revolution"
    const scored = cleanScoredMatchupLine(curr);
    if (scored.hadScore) {
      curr = scored.line;
      const m =
        /^([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,34})\s+(@|vs\.?|v\.)\s+([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,34})$/i.exec(
          curr,
        );
      if (m && i + 1 < raw.length) {
        const nextLine = raw[i + 1];
        const twoWords =
          /^([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ.'-]+)\s+([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ.'-]+)$/.exec(
            nextLine,
          );
        if (
          twoWords &&
          !MARKET_CUE_RE.test(nextLine) &&
          !PROP_KEYWORD_RE.test(nextLine) &&
          extractLineOdds(nextLine) == null
        ) {
          curr = `${m[1].trim()} ${twoWords[1]} ${m[2]} ${m[3].trim()} ${twoWords[2]}`;
          i++;
        }
      }
    }

    joined.push(curr);
  }

  return joined;
}

function normalizeMatchup(cleaned: string): string {
  return cleaned
    .replace(/\s+(?:©|€)\s+/g, ' @ ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMatchupLine(cleaned: string): boolean {
  if (!cleaned || cleaned.length < 5 || cleaned.length > 80) return false;
  if (MARKET_CUE_RE.test(cleaned) || PROP_KEYWORD_RE.test(cleaned)) return false;
  // Explicit "A @ B", "A © B", "A € B", "A vs B", "A vs. B", "A v. B"
  if (
    /^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,38}\s+(?:@|©|€|vs\.?|v\.)\s+[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.' ]{2,38}$/i.test(
      cleaned,
    )
  ) {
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

function isSameMatchupTeams(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na.includes(nb) || nb.includes(na);
}

function isSubjectLine(cleaned: string): boolean {
  // Team or player name on its own line before a market line (e.g. "MIN vikings", "Justin Jefferson")
  if (!cleaned || cleaned.length < 4 || cleaned.length > 44) return false;
  if (/\d/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/);
  return words.length >= 2 && words.length <= 4 && /^[A-Za-zÁÉÍÓÚÑáéíóúñ.'()\s-]+$/.test(cleaned);
}

function hasConcretePickValue(rawLine: string, cleaned: string): boolean {
  if (extractLineOdds(rawLine) != null && /[A-Za-z+]{2,}/.test(cleaned)) return true;
  if (/(?:\b(?:over|under|más\s*de|mas\s*de|menos\s*de|alta|baja)\s*\d|\b\d+\+(?:\s|$))/i.test(cleaned)) {
    return true;
  }
  if (/(?:^|[\s(])[+-]\d+(?:[.,]\d+)?(?=[\s)]|$)/.test(cleaned) && /[A-Za-z]{3,}/.test(cleaned)) {
    return true;
  }
  return false;
}

function isMarketDescriptorLine(cleaned: string): boolean {
  return (
    MARKET_CUE_RE.test(cleaned) ||
    PROP_KEYWORD_RE.test(cleaned) ||
    /^(?:totales?|total|hándicap|handicap|ganador|resultado\s+final)\b/i.test(cleaned)
  );
}

function isPickLine(rawLine: string, cleaned: string): boolean {
  if (!cleaned || cleaned.length < 2) return false;
  if (/^\d+\+$/.test(cleaned) && extractLineOdds(rawLine) != null) return true;
  if (cleaned.length < 3) return false;
  return hasConcretePickValue(rawLine, cleaned) || isMarketDescriptorLine(cleaned);
}

interface PendingLegState {
  leg: BetLeg;
  isMarketOnly: boolean;
  hasMarketDescriptor: boolean;
}

function extractLegs(text: string, allBooks: string[]): BetLeg[] {
  const bookSet = new Set(allBooks.map((b) => normalizeBookKey(b)));
  const rawLines = preprocessOcrLines(text);

  const legs: BetLeg[] = [];
  let currentMatchup = '';
  let lastSubject = '';
  let pending: PendingLegState | null = null;
  let inCreadorBlock = false;
  let creadorParts: string[] = [];
  let creadorOdds: number | null = null;

  const flushCreador = (matchup = '') => {
    if (!inCreadorBlock) return;
    const summary = creadorParts.filter(Boolean).join(' · ');
    if (summary || matchup) {
      legs.push({
        matchup: matchup || currentMatchup,
        selection: summary ? `Creador: ${summary}` : 'Creador',
        odds: creadorOdds,
        result: 'Pending',
      });
    }
    inCreadorBlock = false;
    creadorParts = [];
    creadorOdds = null;
  };

  const flushPending = () => {
    if (!pending) return;
    const { leg, isMarketOnly } = pending;
    if (!isMarketOnly && (leg.selection || leg.matchup)) {
      legs.push({
        matchup: leg.matchup || currentMatchup,
        selection: leg.selection.trim(),
        odds: leg.odds ?? null,
        result: leg.result ?? 'Pending',
      });
    }
    pending = null;
  };

  for (const rawLine of rawLines) {
    // Skip date/timestamp lines, PlayDoIt ID footers, and early-payout promo notes
    if (
      /\b\d{1,2}[\/-]\d{1,2}[\/-]20\d{2}\b/.test(rawLine) ||
      SHORT_TIMESTAMP_LINE_RE.test(rawLine) ||
      /\bID:\s*\d{6,}\b/i.test(rawLine) ||
      /pago\s+anticipado/i.test(rawLine)
    ) {
      continue;
    }

    // Detect Novibet "Creador" SGP block inside an Accumulator (e.g. "© *> Creador -120")
    if (/(?:^|[\s©*+>])creador\b(?!\s+de\s+apuestas)/i.test(rawLine)) {
      flushCreador();
      flushPending();
      inCreadorBlock = true;
      creadorParts = [];
      creadorOdds = extractLineOdds(rawLine);
      lastSubject = '';
      continue;
    }

    // Skip header/stake/payout/bookmaker/odds-label lines
    if (
      /\b(apuesta\s+combinada|combinada|acumulador|same\s+game\s+parlay|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder|selecciones|opciones|importe|apuesta\s+total|ganancia\s+total|ganancia\s+potencial|stake|wager|to\s+win|payout|pago\s+potencial|cuota\s+total|total\s+odds|retiro\s+de\s+fondo)\b/i.test(
        rawLine,
      ) ||
      /^(?:apuesta|cuota|momios?|odds|monto|risk|bet\s+amount)\b\s*[:.]?\s*/i.test(rawLine) ||
      /\b(?:ganadoras?|perdedor(?:a|as)?|ganad[ao]|perdid[ao]|anulad[ao])\b/i.test(rawLine)
    ) {
      continue;
    }

    // Strip inline currency amounts (e.g. "$32.00", "$60.00") from selection lines
    const lineNoMoney = rawLine.replace(/(?:\$|€)\s*\d{1,6}(?:[.,]\d{1,2})?/g, '').trim();
    const cleaned = stripOddsAndIcons(lineNoMoney);
    if (!cleaned || NOISE_LINE_RE.test(cleaned)) continue;
    if (bookSet.has(normalizeBookKey(cleaned))) continue;
    // Skip pure league + market header lines like "MLB · Moneyline" or "NBA Hándicap"
    if (
      /^(?:nba|nfl|mlb|nhl|ncaab|ncaam|ncaaf|mls|epl|ufc|atp|wta|f1|soccer|tennis|golf)[\s·|-]+(?:moneyline|ml|spread|hándicap|handicap|total|over\/under|prop|straight)$/i.test(
        cleaned,
      )
    ) {
      continue;
    }

    const lineOdds = extractLineOdds(rawLine);

    if (isMatchupLine(cleaned)) {
      const normalized = normalizeMatchup(cleaned);
      lastSubject = '';
      if (inCreadorBlock) {
        flushCreador(normalized);
      } else if (pending && !pending.isMarketOnly) {
        if (!pending.leg.matchup) {
          // Pick-before-matchup layout (PlayDoIt & Novibet): attach matchup and close leg
          pending.leg.matchup = normalized;
          if (pending.leg.odds == null && lineOdds != null) pending.leg.odds = lineOdds;
          flushPending();
        } else if (isSameMatchupTeams(pending.leg.matchup, normalized)) {
          // Top banner had partial matchup and card footer has full matchup for the same single pick (#9)
          if (normalized.length >= pending.leg.matchup.length) {
            pending.leg.matchup = normalized;
          }
          if (pending.leg.odds == null && lineOdds != null) pending.leg.odds = lineOdds;
          flushPending();
        } else {
          flushPending();
          currentMatchup = normalized;
        }
      } else {
        // Matchup-before-pick layout (SGP / Bet365 / DraftKings)
        flushPending();
        currentMatchup = normalized;
      }
      continue;
    }

    // Inside a Novibet "Creador" SGP block, collect sub-selections until the matchup line closes it
    if (inCreadorBlock) {
      const cleanSub = cleaned.replace(/\s+\d\?$/, '').trim();
      if (
        cleanSub.length >= 2 &&
        !/^(?:resultado\s+final|goles\s+más\/menos\s+de|total\s+de\s+remates\s+a\s+puerta)$/i.test(
          cleanSub,
        )
      ) {
        creadorParts.push(cleanSub);
      }
      continue;
    }

    if (isPickLine(rawLine, cleaned)) {
      const concrete = hasConcretePickValue(rawLine, cleaned);
      const descriptor = !concrete && isMarketDescriptorLine(cleaned);

      if (pending) {
        // Market-then-pick (e.g. PlayDoIt SGP: "Yardas por tierra..." -> "James Cook (BUF) Más De 79,5")
        if (pending.isMarketOnly && concrete) {
          const pickPart = lastSubject ? `${lastSubject} · ${cleaned}` : cleaned;
          pending.leg.selection = `${pending.leg.selection} · ${pickPart}`;
          if (pending.leg.odds == null && lineOdds != null) pending.leg.odds = lineOdds;
          pending.isMarketOnly = false;
          pending.hasMarketDescriptor = true;
          lastSubject = '';
          continue;
        }
        // Pick-then-market (e.g. PlayDoIt "CIN Bengals -176" -> "Ganador (incl. prórroga)", or Novibet "Más de 22.5 @-294" -> "Franz Wagner - Puntos")
        if (!pending.isMarketOnly && descriptor && !pending.hasMarketDescriptor) {
          if (PROP_KEYWORD_RE.test(cleaned) && /^(?:más|mas|menos|over|under|\d+\+)/i.test(pending.leg.selection)) {
            pending.leg.selection = `${cleaned} · ${pending.leg.selection}`;
          } else {
            pending.leg.selection = `${pending.leg.selection} · ${cleaned}`;
          }
          if (pending.leg.odds == null && lineOdds != null) pending.leg.odds = lineOdds;
          pending.hasMarketDescriptor = true;
          lastSubject = '';
          continue;
        }
        // Otherwise flush completed previous leg and start the next leg
        flushPending();
      }

      if (lastSubject && descriptor) {
        pending = {
          leg: {
            matchup: currentMatchup,
            selection: `${lastSubject} · ${cleaned}`,
            odds: lineOdds,
            result: 'Pending',
          },
          isMarketOnly: false,
          hasMarketDescriptor: true,
        };
        lastSubject = '';
      } else {
        const selectionText = lastSubject ? `${lastSubject} · ${cleaned}` : cleaned;
        lastSubject = '';
        pending = {
          leg: {
            matchup: currentMatchup,
            selection: selectionText,
            odds: lineOdds,
            result: 'Pending',
          },
          isMarketOnly: descriptor,
          hasMarketDescriptor: descriptor,
        };
      }
      continue;
    }

    // Subject line (e.g. "MIN vikings" or "Justin Jefferson") right before a market line
    if (isSubjectLine(cleaned)) {
      if (pending && !pending.isMarketOnly) flushPending();
      lastSubject = cleaned;
    }
  }

  flushCreador();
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

const CITY_ABBR_EXPANSIONS: Array<[RegExp, string]> = [
  [/\bNY\s+(Jets|Giants|Islanders|Rangers|Yankees|Mets|Knicks)\b/gi, 'New York $1'],
  [/\bLA\s+(Rams|Chargers|Lakers|Clippers|Dodgers|Angels|Kings)\b/gi, 'Los Angeles $1'],
  [/\bLV\s+Raiders\b/gi, 'Oakland Raiders'],
  [/\bLas\s+Vegas\s+Raiders\b/gi, 'Oakland Raiders'],
  [/\b(?:ARZ|ARI)\s+(Cardinals|Coyotes|Diamondbacks)\b/gi, 'Arizona $1'],
  [/\bCAR\s+(Panthers|Hurricanes)\b/gi, 'Carolina $1'],
  [/\bCOL\s+(Avalanche|Rockies)\b/gi, 'Colorado $1'],
  [/\b(?:VGS|VGK)\s+Golden\s+Knights\b/gi, 'Vegas Golden Knights'],
  [/\bEDM\s+Oilers\b/gi, 'Edmonton Oilers'],
  [/\bDEN\s+(Broncos|Nuggets)\b/gi, 'Denver $1'],
  [/\bDAL\s+(Cowboys|Mavericks|Stars)\b/gi, 'Dallas $1'],
  [/\bDET\s+(Lions|Pistons|Tigers|Red\s+Wings)\b/gi, 'Detroit $1'],
  [/\bMIN\s+(Vikings|Timberwolves|Twins|Wild)\b/gi, 'Minnesota $1'],
  [/\bCHI\s+(Bears|Bulls|Cubs|White\s+Sox|Blackhawks)\b/gi, 'Chicago $1'],
  [/\bBUF\s+(Bills|Sabres)\b/gi, 'Buffalo $1'],
  [/\bCIN\s+(Bengals|Reds)\b/gi, 'Cincinnati $1'],
  [/\bHOU\s+(Texans|Rockets|Astros)\b/gi, 'Houston $1'],
  [/\bJAX\s+Jaguars\b/gi, 'Jacksonville Jaguars'],
  [/\bIND\s+(Colts|Pacers)\b/gi, 'Indianapolis $1'],
  [/\bTEN\s+Titans\b/gi, 'Tennessee Titans'],
  [/\bNO\s+(Pelicans|Saints)\b/gi, 'New Orleans $1'],
  [/\bBKN\s+Nets\b/gi, 'Brooklyn Nets'],
  [/\bORL\s+Magic\b/gi, 'Orlando Magic'],
  [/\bPHI\s+(76ers|Eagles|Phillies|Flyers)\b/gi, 'Philadelphia $1'],
  [/\bPOR\s+Trail\s+Blazers\b/gi, 'Portland Trail Blazers'],
  [/\b(?:WAS|WSH)\s+Commanders\b/gi, 'Washington Redskins'],
  [/\bWashington\s+Commanders\b/gi, 'Washington Redskins'],
];

const MODERN_TEAM_OVERRIDES: Array<{ pattern: RegExp; team: string; league: string }> = [
  { pattern: /\bUtah\s+Mammoth\b/i, team: 'Utah Mammoth', league: 'NHL' },
  { pattern: /\bUtah\s+Hockey\s+Club\b/i, team: 'Utah Hockey Club', league: 'NHL' },
];

function expandTeamAbbreviations(input: string): string {
  let out = input;
  for (const [re, rep] of CITY_ABBR_EXPANSIONS) {
    out = out.replace(re, rep);
  }
  return out;
}

function normalizeTeamMatchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCollegeSportSuffix(teamName: string): string {
  return teamName
    .replace(/\s+(?:Mens|Womens)\s+Basketball$/i, '')
    .replace(/\s+Football$/i, '')
    .trim();
}

function findTeamInCatalog(
  searchText: string,
  leagueSearchOrder: string[],
  teamsByLeague: Record<string, string[]>,
  allowMascotFallback: boolean,
  contextText = searchText,
): { team: string; league: string } | null {
  if (!searchText.trim()) return null;

  for (const ov of MODERN_TEAM_OVERRIDES) {
    if (ov.pattern.test(searchText)) {
      return { team: ov.team, league: ov.league };
    }
  }

  const expanded = expandTeamAbbreviations(searchText);
  const normHay = normalizeTeamMatchText(expanded);
  const normContext = normalizeTeamMatchText(expandTeamAbbreviations(contextText));

  const countCollegeLeagueHitsInContext = (lg: string): number => {
    let hits = 0;
    for (const tm of teamsByLeague[lg] ?? []) {
      const normTm = normalizeTeamMatchText(stripCollegeSportSuffix(tm));
      if (normTm.length >= 6 && normContext.includes(normTm)) hits++;
    }
    return hits;
  };

  // Pass 1: exact full team name (or full NCAA school+mascot name without "Mens Basketball"/"Football")
  let bestFull: { team: string; league: string; len: number; contextHits: number } | null = null;
  for (const lg of leagueSearchOrder) {
    const teams = teamsByLeague[lg] ?? [];
    for (const tm of teams) {
      if (tm.length < 4) continue;
      const stripped = stripCollegeSportSuffix(tm);
      const normTm = normalizeTeamMatchText(stripped);
      if (normTm.length < 5) continue;
      const re = new RegExp(`(?:^|[^a-z0-9])${normTm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i');
      if (re.test(normHay)) {
        const contextHits =
          lg === 'NCAAF' || lg === 'NCAAM' ? countCollegeLeagueHitsInContext(lg) : 0;
        if (
          !bestFull ||
          normTm.length > bestFull.len ||
          (normTm.length === bestFull.len && contextHits > bestFull.contextHits)
        ) {
          bestFull = { team: tm, league: lg, len: normTm.length, contextHits };
        }
      }
    }
  }
  if (bestFull) return { team: bestFull.team, league: bestFull.league };

  if (!allowMascotFallback) return null;

  // Pass 2: distinctive mascot fallback across major pro leagues first (avoiding ambiguous multi-league mascots)
  const AMBIGUOUS_MASCOTS = new Set([
    'cardinals',
    'panthers',
    'jets',
    'giants',
    'kings',
    'rangers',
    'eagles',
    'bulldogs',
    'tigers',
    'wildcats',
    'bears',
    'lions',
    'hawks',
    'cougars',
    'warriors',
    'knights',
  ]);
  const proFirstOrder = [
    ...leagueSearchOrder.filter((l) => ['NBA', 'NFL', 'MLB', 'NHL'].includes(l)),
    ...leagueSearchOrder.filter((l) => !['NBA', 'NFL', 'MLB', 'NHL'].includes(l)),
  ];

  for (const lg of proFirstOrder) {
    const teams = teamsByLeague[lg] ?? [];
    for (const tm of teams) {
      const stripped = stripCollegeSportSuffix(tm);
      const parts = stripped.split(' ');
      const last = parts[parts.length - 1];
      if (
        last.length >= 5 &&
        !['football', 'basketball', 'classic', 'bowl', 'tournament', 'united', 'city'].includes(
          last.toLowerCase(),
        )
      ) {
        if (AMBIGUOUS_MASCOTS.has(last.toLowerCase()) && !['NBA', 'NFL', 'MLB', 'NHL'].includes(lg)) {
          continue;
        }
        const re = new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(expanded)) {
          return { team: tm, league: lg };
        }
      }
    }
  }

  return null;
}

function extractLeadingSoccerClubFromSelection(selection: string, matchup: string): string | undefined {
  // e.g. "Liverpool · Resultado Final (Tiempo Regular)" with matchup "Liverpool vs. Tottenham"
  const firstSegment = selection.split('·')[0]?.trim() ?? '';
  if (
    !firstSegment ||
    MARKET_CUE_RE.test(firstSegment) ||
    PROP_KEYWORD_RE.test(firstSegment) ||
    /\d/.test(firstSegment)
  ) {
    return undefined;
  }
  if (matchup && matchup.toLowerCase().includes(firstSegment.toLowerCase())) {
    return firstSegment;
  }
  return undefined;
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
      out.sportsbook = canonicalizeSportsbook(book, ref);
      detectedFields.push('Sportsbook');
      break;
    }
  }
  // PlayDoIt signature fallback: Tesseract Otsu thresholding drops the white-on-red "PLAYDOIT" banner,
  // but every PlayDoIt slip has "Momios <odds>" + "Apuesta total $<stake>" + "Ganancia Total"
  const isPlayDoItSignature =
    /\bmomios\s+[+-]?\d/i.test(text) &&
    /\bapuesta\s+total\b/i.test(text) &&
    /\bganancia\s+(?:total|potencial)\b/i.test(text);
  if (!out.sportsbook && isPlayDoItSignature) {
    out.sportsbook = canonicalizeSportsbook('PlayDoIt', ref);
    detectedFields.push('Sportsbook');
  }

  // 1b. Extract multi-leg selections (Parlay / SGP)
  const legs = extractLegs(text, allBooks);
  if (legs.length >= 2) {
    out.legs = legs;
    detectedFields.push(`${legs.length} selecciones`);
  }

  // 1c. Bet Date (DD/MM/YYYY, YYYY-MM-DD, or DD/MM • HH:MM)
  const parsedDate = extractBetDate(text);
  if (parsedDate) {
    out.betDate = parsedDate;
    detectedFields.push('Fecha');
  }

  // 2. Bet Category (Parlay / Combinada / Acumulador / Straight)
  const isExplicitSgp =
    /\b(sgp|same\s+game|crear\s+apuesta|creador\s+de\s+apuestas|bet\s+builder)\b/i.test(text);
  if (
    legs.length >= 2 ||
    isExplicitSgp ||
    /\b(parlay|combinada|acumulada|acumulador|múltiple|multiple|\d+\s*(?:selecciones|opciones))\b/i.test(
      text,
    )
  ) {
    out.betCategory = 'Parlay';
    detectedFields.push('Categoría');
  } else if (/\bteaser\b/i.test(text)) {
    out.betCategory = 'Teaser';
    detectedFields.push('Categoría');
  } else {
    out.betCategory = 'Straight';
  }

  // 3. Bet Amount / Stake (extract before PlayDoIt Ganancia Total settlement comparison)
  const stakeLabelMatch =
    /(?:apuesta\s+total|stake|wager|risk|bet amount|importe|monto|apostado|apuesta(?!\s+(?:combinada|simple|múltiple|multiple)))[^\n\d+-]{0,30}(?:\$|€|mxn|usd)\s*(\d{1,6}(?:[.,]\d{1,2})?)/i.exec(
      text,
    ) ??
    /(?:apuesta\s+total|stake|wager|risk|bet amount|importe|monto|apostado|apuesta(?!\s+(?:combinada|simple|múltiple|multiple)))\s*[:.]?\s*(?:\$|€|mxn|usd)?\s*(?<![+-])(\d{1,6}(?:[.,]\d{1,2})?)/i.exec(
      text,
    );
  if (stakeLabelMatch) {
    const amt = Number(stakeLabelMatch[1].replace(',', '.'));
    if (Number.isFinite(amt) && amt > 0) {
      out.betAmount = amt;
      detectedFields.push('Monto');
    }
  } else {
    // Fallback: first currency amount not preceded by "to win" / "payout" / "ganancia" / "ganadoras"
    const lines = text.split('\n');
    for (const line of lines) {
      if (/\b(to win|payout|return|ganancia|ganadoras?|pago potencial|cobro)\b/i.test(line)) continue;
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

  // 4. Result (Win / Loss / Push / Pending)
  const headerLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join('\n');
  if (/\b(perdedor(?:a|as)?|perdid[ao]s?|perdió|lost|loss)\b/i.test(headerLines)) {
    out.result = 'Loss';
    detectedFields.push('Resultado');
  } else if (/\b(ganadoras?|ganad[ao]s?|ganó|won|win|pagada|cashed|settled\s*win)\b/i.test(headerLines)) {
    out.result = 'Win';
    detectedFields.push('Resultado');
  } else if (/\b(anulad[ao]s?|push|void|nula|reembolsada)\b/i.test(headerLines)) {
    out.result = 'Push';
    detectedFields.push('Resultado');
  } else if (/\b(perdedor(?:a|as)?|perdid[ao]s?|perdió|lost|loss)\b/i.test(text)) {
    out.result = 'Loss';
    detectedFields.push('Resultado');
  } else if (
    /\b(won|win|ganadoras?|ganad[ao]s?|ganó|pagada|cashed|settled\s*win)\b/i.test(
      text.replace(/ganada\s+por\s+pago\s+anticipado/gi, ''),
    )
  ) {
    out.result = 'Win';
    detectedFields.push('Resultado');
  } else if (/\b(push|void|anulad[ao]s?|nula|reembolsada)\b/i.test(text)) {
    out.result = 'Push';
    detectedFields.push('Resultado');
  } else if (isPlayDoItSignature && /\bganancia\s+total\b/i.test(text)) {
    // PlayDoIt settled tickets drop white-on-red/green/gray header text in Tesseract,
    // but always show "Ganancia Total $XX.XX" (> stake = Win, == stake = Push) or blank "Ganancia Total" (= Loss)
    const gananciaLine = /\bganancia\s+total[^\n]*/i.exec(text)?.[0] ?? '';
    const payoutMatch = /(?:\$|€|mxn|usd)\s*(\d{1,6}(?:[.,]\d{1,2})?)/i.exec(gananciaLine);
    if (payoutMatch) {
      const payoutVal = Number(payoutMatch[1].replace(',', '.'));
      if (out.betAmount != null && Math.abs(payoutVal - out.betAmount) < 0.005) {
        out.result = 'Push';
      } else if (payoutVal > 0) {
        out.result = 'Win';
      } else {
        out.result = 'Loss';
      }
    } else {
      out.result = 'Loss';
    }
    detectedFields.push('Resultado');
  } else if (/\b(open|pending|abierta|pendiente|en juego|live|ganancia\s+potencial)\b/i.test(text)) {
    out.result = 'Pending';
  }

  // 5. Bet Type + Spread / Total / O/U (supports both dot and comma decimals like "4,5" and "-6,5")
  // Strip footer stake/payout labels ("Apuesta total", "Ganancia Total", "Cuota total", "Total odds")
  // so the word "total" in footer labels never misclassifies Moneyline/Spread bets as Total!
  const joinedText = preprocessOcrLines(text).join('\n');
  const marketText = joinedText.replace(
    /\b(?:apuesta|ganancia|cuota|pago|importe|monto)\s+total\b|\btotal\s+(?:odds|stake|payout)\b/gi,
    '',
  );
  const ouMatch = /\b(over|under|más\s*de|mas\s*de|menos\s*de|alta|baja)\s*(\d+(?:[.,]\d+)?)\b/i.exec(
    marketText,
  );
  const isProp =
    /\b(prop|strikeouts|rebounds|rebotes|assists|asistencias|points|puntos|triples|yardas|yards|touchdowns?|anotador|tarjetas|remates\s+a\s+puerta|anotará)\b/i.test(
      marketText,
    );
  if (isProp) {
    out.betType = 'Prop';
    detectedFields.push('Tipo');
    if (ouMatch && out.betCategory !== 'Parlay') {
      const dir = ouMatch[1].toLowerCase();
      out.overUnder =
        dir.startsWith('o') || (dir.startsWith('m') && !dir.startsWith('men')) || dir === 'alta'
          ? 'Over'
          : 'Under';
      const totalVal = Number(ouMatch[2].replace(',', '.'));
      if (Number.isFinite(totalVal)) out.total = totalVal;
    }
  } else if (
    ouMatch ||
    /\b(total|over\/under|totales|córners|corners|tiros\s+de\s+esquina|goles\s+más\/menos)\b/i.test(
      marketText,
    )
  ) {
    out.betType = 'Total';
    detectedFields.push('Tipo');
    if (ouMatch && out.betCategory !== 'Parlay') {
      const dir = ouMatch[1].toLowerCase();
      out.overUnder =
        dir.startsWith('o') || (dir.startsWith('m') && !dir.startsWith('men')) || dir === 'alta'
          ? 'Over'
          : 'Under';
      const totalVal = Number(ouMatch[2].replace(',', '.'));
      if (Number.isFinite(totalVal)) out.total = totalVal;
    }
  } else if (/\b(spread|hándicap|handicap|run line|puck line|ats)\b/i.test(marketText)) {
    out.betType = 'Spread';
    detectedFields.push('Tipo');
  } else if (/\b(moneyline|ml|ganador|1x2|empate|resultado\s+final|resultado|a ganar)\b/i.test(marketText)) {
    out.betType = 'Moneyline';
    detectedFields.push('Tipo');
  }

  // Spread value like -5.5, (-6,5), (+3,5), (-11,0) (distinct from American odds >= 100 and scores)
  const spreadMatch =
    /\(([+-](?:[0-4]?\d)(?:[.,][05])?)\)/.exec(joinedText) ??
    /(?:^|\s)([+-](?:[0-4]?\d)[.,][05])(?=\s|[,)]|$)/.exec(joinedText) ??
    (out.betType === 'Spread'
      ? /(?:^|[\s(])([+-](?:[0-4]?\d)(?:[.,][05])?)(?=[\s),]|$)/.exec(joinedText)
      : null);
  if (spreadMatch && out.betCategory !== 'Parlay') {
    const val = Number(spreadMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && Math.abs(val) <= 45 && Math.abs(val) > 0) {
      out.spread = val;
      if (!out.betType) {
        out.betType = 'Spread';
        detectedFields.push('Tipo');
      }
    }
  }

  // 6. Odds: prioritize explicit footer "Momios +193" or header "Combinada @ +205" over per-leg odds
  const momiosFooterMatch = /\bmomios\s*[:.]?\s*([+-]\d{3,5})\b/i.exec(text);
  const totalOddsMatch =
    momiosFooterMatch ??
    /(?:cuota\s+total|total\s+odds|combinada|acumulador|parlay|same\s+game\s+parlay|sgp|crear\s+apuesta|creador\s+de\s+apuestas)[^\n]{0,28}(?:[@©0OQ]\s*)?([+-]\d{3,4})/i.exec(
      text,
    );
  const americanMatch = totalOddsMatch ?? /(?:^|[\s(@©0OQ])\s*([+-]\d{3,4})(?=\s|$|[,)])/.exec(text);
  if (americanMatch) {
    const val = Number(americanMatch[1]);
    if (Number.isFinite(val) && Math.abs(val) >= 100 && Math.abs(val) <= 50000) {
      out.odds = val;
      detectedFields.push('Odds');
    }
  } else {
    const decMatch =
      /(?:cuota\s+total|total\s+odds|odds|cuota|momios?|@)\s*[:.]?\s*(\d+[.,]\d{2})\b/i.exec(text) ??
      /\b([1-9]\.\d{2})\b/.exec(text);
    if (decMatch) {
      const dec = Number(decMatch[1].replace(',', '.'));
      if (Number.isFinite(dec) && dec >= 1.05 && dec <= 100) {
        out.odds = decimalToAmerican(dec);
        detectedFields.push('Odds');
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

  // Detect Soccer early when unambiguous soccer markets/clubs appear so NCAA mascots never hijack Soccer slips
  const isSoccerSlip = !out.league && SOCCER_CUE_RE.test(joinedText);
  if (isSoccerSlip) {
    const soccerLeague = canonicalizeLeague('Soccer', ref);
    if (soccerLeague) {
      out.league = soccerLeague;
      detectedFields.push('Liga');
    }
  }

  const leagueSearchOrder = out.league
    ? [out.league, ...Object.keys(ref.teamsByLeague).filter((l) => l !== out.league)]
    : Object.keys(ref.teamsByLeague);

  if (!isSoccerSlip) {
    // On single-selection Straight bets, match the picked selection FIRST so we never pick the opponent!
    const pickMatch =
      legs.length === 1
        ? findTeamInCatalog(legs[0].selection, leagueSearchOrder, ref.teamsByLeague, true, joinedText)
        : null;
    const fullMatch =
      pickMatch ?? findTeamInCatalog(joinedText, leagueSearchOrder, ref.teamsByLeague, true, joinedText);

    if (fullMatch) {
      // If the pick itself was an uncataloged team (e.g. "Utah Mammoth") against a cataloged opponent ("EDM Oilers"),
      // keep the league ("NHL") from the matchup while preserving the picked team name!
      if (!pickMatch && legs.length === 1) {
        const pickedClub = extractLeadingSoccerClubFromSelection(
          legs[0].selection,
          legs[0].matchup,
        );
        out.team = pickedClub ?? fullMatch.team;
      } else {
        out.team = fullMatch.team;
      }
      if (!out.league) {
        out.league = canonicalizeLeague(fullMatch.league, ref);
        detectedFields.push('Liga');
      }
      detectedFields.push('Equipo');
    }
  }

  // Straight-bet fallback: use the extracted single leg's picked club or matchup
  if (out.legs.length < 2 && legs.length === 1) {
    if (!out.team) {
      const pickedClub = extractLeadingSoccerClubFromSelection(legs[0].selection, legs[0].matchup);
      if (pickedClub) {
        out.team = pickedClub;
        detectedFields.push('Equipo');
      } else if (legs[0].matchup) {
        out.team = legs[0].matchup;
        detectedFields.push('Equipo');
      }
    }
    if (!out.description && legs[0].selection) {
      out.description = legs[0].selection;
    }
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
      const shortNames = uniqueMatchups
        .slice(0, 3)
        .map((m) => m.split(/\s+(?:@|vs\.?|v\.|-)\s+/i)[0].trim());
      const extra = uniqueMatchups.length > 3 ? ` +${uniqueMatchups.length - 3}` : '';
      out.team = `${shortNames.join(' · ')}${extra}`;
    } else {
      out.team = `Combinada (${out.legs.length} selecciones)`;
    }

    out.description = formatLegsSummary(out.legs);
  }

  // Enforce Firestore schema max length (`team` <= 100 chars, `description` <= 2000 chars)
  if (out.team && out.team.length > 100) {
    out.team = `${out.team.slice(0, 97).trimEnd()}...`;
  }
  if (out.description && out.description.length > 2000) {
    out.description = out.description.slice(0, 2000);
  }

  return out;
}
