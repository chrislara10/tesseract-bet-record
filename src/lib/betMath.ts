import type { Bet, ComputedBet, CurrencyCode, RefData } from '../types/bet';

/**
 * American odds to implied break-even probability (Excel AG/AH/AI formula).
 * Returns null for invalid odds (0 or between -100 and 100 exclusive).
 */
export function impliedProbability(odds: number | null | undefined): number | null {
  if (odds == null || !Number.isFinite(odds) || odds === 0) return null;
  if (odds >= 100) return 100 / (100 + odds);
  if (odds <= -100) return Math.abs(odds) / (100 + Math.abs(odds));
  // Handle non-standard American odds like +50 or -50 gracefully without NaN/Infinity
  return odds > 0 ? 100 / (100 + odds) : Math.abs(odds) / (100 + Math.abs(odds));
}

/**
 * Potential profit ("To Win", Excel column X).
 */
export function calcToWin(betAmount: number, odds: number): number {
  if (!Number.isFinite(betAmount) || betAmount <= 0 || !Number.isFinite(odds) || odds === 0) {
    return 0;
  }
  return odds > 0 ? odds * (betAmount / 100) : (100 / Math.abs(odds)) * betAmount;
}

/**
 * Closing Line Value (Excel column Z): (ClosingBE - BetBE) / BetBE.
 */
export function calcCLV(odds: number, closingLine: number | null | undefined): number | null {
  const betBE = impliedProbability(odds);
  const closingBE = impliedProbability(closingLine);
  if (betBE == null || closingBE == null || betBE === 0) return null;
  return (closingBE - betBE) / betBE;
}

/**
 * Sportsbook Hold % (Excel column AJ): 1 - 1 / (BetBE + OpponentBE).
 */
export function calcHold(odds: number, opponentOdds: number | null | undefined): number | null {
  const betBE = impliedProbability(odds);
  const oppBE = impliedProbability(opponentOdds);
  if (betBE == null || oppBE == null || betBE + oppBE === 0) return null;
  return 1 - 1 / (betBE + oppBE);
}

/**
 * ISO 8601 week number & week-year matching Excel ISOWEEKNUM.
 */
export function getIsoWeek(dateStr: string): { week: number; year: number } {
  const d = parseIsoDate(dateStr);
  if (!d) return { week: 0, year: 0 };
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return { week, year: tmp.getUTCFullYear() };
}

export function parseIsoDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr: string, days: number): string {
  const d = parseIsoDate(dateStr);
  if (!d) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return formatIsoDate(d);
}

export function diffDays(a: string, b: string): number {
  const da = parseIsoDate(a);
  const db = parseIsoDate(b);
  if (!da || !db) return 0;
  return Math.round((da.getTime() - db.getTime()) / 86400000);
}

export function getStartingBankroll(ref: RefData): number {
  return ref.sportsbooks.reduce((sum, sb) => sum + (Number(sb.startingBalance) || 0), 0);
}

/**
 * Enriches raw Bet[] with every calculated Excel column (X..AU).
 * Anchors Last_7_Days and Last_30_Days to the latest betDate in the log (Excel MAX(Days)).
 */
export function computeBets(bets: Bet[], ref: RefData): ComputedBet[] {
  const initialBankroll = getStartingBankroll(ref);
  let maxDate = '';
  for (const b of bets) {
    if (b.betDate && b.betDate > maxDate) maxDate = b.betDate;
  }

  let cumProfit = 0;
  let cumRisk = 0;
  let runningBankroll = initialBankroll;

  return bets.map((bet, idx) => {
    const isFreebet = Boolean(bet.isFreebet);
    const effectiveRisk = isFreebet ? 0 : bet.betAmount;
    const toWin = calcToWin(bet.betAmount, bet.odds);
    const potentialReturn = isFreebet ? toWin : bet.betAmount + toWin;
    const betBE = impliedProbability(bet.odds);
    const opponentBE = impliedProbability(bet.opponentOdds);
    const closingBE = impliedProbability(bet.closingLine);
    const clv = calcCLV(bet.odds, bet.closingLine);
    const holdPct = calcHold(bet.odds, bet.opponentOdds);

    let profit: number | null = null;
    if (bet.result === 'Push') profit = 0;
    else if (bet.result === 'Win') profit = toWin;
    else if (bet.result === 'Loss') profit = isFreebet ? 0 : -bet.betAmount;

    const roi = profit != null && effectiveRisk > 0 ? profit / effectiveRisk : null;

    const startingBankroll = runningBankroll;
    const endingBankroll =
      bet.result === 'Pending'
        ? startingBankroll - effectiveRisk
        : startingBankroll + (profit ?? 0);

    cumProfit += profit ?? 0;
    cumRisk += effectiveRisk;
    runningBankroll = endingBankroll;

    const pctOfBankroll = startingBankroll > 0 ? effectiveRisk / startingBankroll : null;

    const daysFromMax = maxDate && bet.betDate ? diffDays(maxDate, bet.betDate) : Infinity;
    const inLast7Days = daysFromMax >= 0 && daysFromMax <= 6;
    const inLast30Days = daysFromMax >= 0 && daysFromMax <= 29;
    const { week: isoWeek, year: isoYear } = getIsoWeek(bet.betDate);

    return {
      ...bet,
      betId: idx + 1,
      toWin,
      potentialReturn,
      betBE,
      opponentBE,
      closingBE,
      clv,
      holdPct,
      profit,
      roi,
      cumulativeProfit: cumProfit,
      cumulativeRisk: cumRisk,
      startingBankroll,
      endingBankroll,
      pctOfBankroll,
      inLast7Days,
      inLast30Days,
      isoWeek,
      isoYear,
    };
  });
}

export function currencySymbolFor(code?: CurrencyCode | string | null): string {
  if (code === 'EUR') return '€';
  if (code === 'USD') return 'US$';
  return '$';
}

function getActiveCurrencySymbol(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const code = localStorage.getItem('bettracker.currency');
      return currencySymbolFor(code);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return '$';
}

export function formatCurrency(
  value: number | null | undefined,
  signed = false,
  symbol = getActiveCurrencySymbol(),
): string {
  if (value == null || !Number.isFinite(value)) return '-';
  const abs = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < 0) return `-${symbol}${abs}`;
  if (signed && value > 0) return `+${symbol}${abs}`;
  return `${symbol}${abs}`;
}

export function formatPct(value: number | null | undefined, decimals = 1, signed = false): string {
  if (value == null || !Number.isFinite(value)) return '-';
  const pct = (value * 100).toFixed(decimals);
  if (signed && value > 0) return `+${pct}%`;
  return `${pct}%`;
}

export function formatOdds(odds: number | null | undefined): string {
  if (odds == null || !Number.isFinite(odds)) return '-';
  return odds > 0 ? `+${odds}` : `${odds}`;
}

/**
 * Recommended stake using Flat Units (percentage of active bankroll).
 */
export function calcFlatUnitStake(bankroll: number, unitPct: number): number {
  if (!Number.isFinite(bankroll) || bankroll <= 0 || !Number.isFinite(unitPct) || unitPct <= 0) {
    return 0;
  }
  return Math.round(bankroll * (unitPct / 100) * 100) / 100;
}

export interface KellyRecommendation {
  stake: number;
  bankrollPct: number; // 0..100
  impliedProb: number | null; // 0..1
  edge: number | null; // estimatedProb - impliedProb
}

/**
 * Fractional Kelly Criterion (defaults to 0.25x Quarter Kelly for healthy variance control).
 * Never blocks or forces a stake — purely informational for the user.
 */
export function calcKellyStake(
  bankroll: number,
  odds: number,
  winProbPct: number,
  fraction = 0.25,
): KellyRecommendation {
  const impliedProb = impliedProbability(odds);
  if (
    !Number.isFinite(bankroll) ||
    bankroll <= 0 ||
    impliedProb == null ||
    !Number.isFinite(winProbPct) ||
    winProbPct <= 0 ||
    winProbPct >= 100
  ) {
    return { stake: 0, bankrollPct: 0, impliedProb, edge: null };
  }

  const p = winProbPct / 100;
  const q = 1 - p;
  const b = odds > 0 ? odds / 100 : 100 / Math.abs(odds);
  const fullKelly = (b * p - q) / b;
  const edge = p - impliedProb;

  if (fullKelly <= 0) {
    return { stake: 0, bankrollPct: 0, impliedProb, edge };
  }

  const adjustedFraction = fullKelly * fraction;
  const stake = Math.round(bankroll * adjustedFraction * 100) / 100;
  return {
    stake,
    bankrollPct: adjustedFraction * 100,
    impliedProb,
    edge,
  };
}

/**
 * Counts consecutive settled Wins from the end of the bet history (ignores Pending and Push).
 */
export function getCurrentWinStreak(bets: ReadonlyArray<Pick<Bet, 'result'>>): number {
  let streak = 0;
  for (let i = bets.length - 1; i >= 0; i--) {
    const r = bets[i].result;
    if (r === 'Pending' || r === 'Push') continue;
    if (r === 'Win') streak++;
    else break;
  }
  return streak;
}
