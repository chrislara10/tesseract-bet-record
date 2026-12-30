import type { Bet, ComputedBet, CurrencyCode, RefData } from '../types/bet';
import {
  addDays,
  calcCLV,
  calcFlatUnitStake,
  calcHold,
  calcKellyStake,
  calcToWin,
  computeBets as computeBetsCore,
  currencySymbolFor,
  diffDays,
  formatIsoDate,
  formatOdds,
  formatPct,
  getCurrentWinStreak,
  getIsoWeek,
  getStartingBankroll,
  impliedProbability,
  parseIsoDate,
  type KellyRecommendation,
} from '../../functions/src/shared/betMathCore';

export {
  addDays,
  calcCLV,
  calcFlatUnitStake,
  calcHold,
  calcKellyStake,
  calcToWin,
  currencySymbolFor,
  diffDays,
  formatIsoDate,
  formatOdds,
  formatPct,
  getCurrentWinStreak,
  getIsoWeek,
  getStartingBankroll,
  impliedProbability,
  parseIsoDate,
  type KellyRecommendation,
};

/**
 * Enriches raw Bet[] with every calculated Excel column (X..AU).
 * Delegates directly to `functions/src/shared/betMathCore.ts` for single-source-of-truth parity.
 */
export function computeBets(bets: Bet[], ref: RefData): ComputedBet[] {
  return computeBetsCore(bets, ref) as ComputedBet[];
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

export type { CurrencyCode };
