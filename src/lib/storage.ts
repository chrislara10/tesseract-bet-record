import seedData from '../data/seedData.json';
import type { AppState, BankrollPrefs } from '../types/bet';

export type { BankrollPrefs };

const STORAGE_KEY = 'sportsbookscout_bet_tracker_v1';
const PREFERRED_BOOK_KEY = 'bettracker.preferred_sportsbook';
const BANKROLL_PREFS_KEY = 'bettracker.bankroll_prefs';
const CURRENCY_KEY = 'bettracker.currency';

export type CurrencyCode = 'MXN' | 'USD' | 'EUR';

export function getCurrency(): CurrencyCode {
  try {
    const raw = localStorage.getItem(CURRENCY_KEY);
    if (raw === 'USD' || raw === 'EUR' || raw === 'MXN') return raw;
  } catch {
    // ignore storage errors
  }
  return 'MXN';
}

export function setCurrency(code: CurrencyCode): void {
  try {
    localStorage.setItem(CURRENCY_KEY, code);
  } catch {
    // ignore storage errors
  }
}

export function hasCustomLocalState(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

const DEFAULT_BANKROLL_PREFS: BankrollPrefs = {
  unitPct: 1,
  basis: 'total',
  defaultStrategy: 'flat',
};

export function getBankrollPrefs(): BankrollPrefs {
  try {
    const raw = localStorage.getItem(BANKROLL_PREFS_KEY);
    if (!raw) return DEFAULT_BANKROLL_PREFS;
    const parsed = JSON.parse(raw) as Partial<BankrollPrefs>;
    const unitPct =
      typeof parsed.unitPct === 'number' && Number.isFinite(parsed.unitPct) && parsed.unitPct > 0
        ? Math.min(25, parsed.unitPct)
        : 1;
    return {
      unitPct,
      basis: parsed.basis === 'sportsbook' ? 'sportsbook' : 'total',
      defaultStrategy: parsed.defaultStrategy === 'kelly' ? 'kelly' : 'flat',
    };
  } catch {
    return DEFAULT_BANKROLL_PREFS;
  }
}

export function saveBankrollPrefs(prefs: BankrollPrefs): void {
  try {
    localStorage.setItem(BANKROLL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function getPreferredSportsbook(): string {
  try {
    return localStorage.getItem(PREFERRED_BOOK_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setPreferredSportsbook(name: string): void {
  try {
    const clean = name.trim();
    if (clean) localStorage.setItem(PREFERRED_BOOK_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export function getSeedState(): AppState {
  // Deep clone so mutations never touch the imported JSON module
  return JSON.parse(JSON.stringify(seedData)) as AppState;
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getSeedState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!Array.isArray(parsed.bets) || !parsed.ref) {
      return getSeedState();
    }
    return {
      bets: parsed.bets,
      ref: {
        ...getSeedState().ref,
        ...parsed.ref,
      },
    };
  } catch {
    return getSeedState();
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in private browsing
  }
}

export function clearBetsOnly(state: AppState): AppState {
  return { ...state, bets: [] };
}
