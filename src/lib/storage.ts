import seedData from '../data/seedData.json';
import type { AppState } from '../types/bet';

const STORAGE_KEY = 'sportsbookscout_bet_tracker_v1';
const PREFERRED_BOOK_KEY = 'bettracker.preferred_sportsbook';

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
