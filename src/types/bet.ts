export type BetResult = 'Win' | 'Loss' | 'Push' | 'Pending';
export type TimeFrame = 'Last_7_Days' | 'Last_30_Days' | 'All_Time';
export type MetricKey = 'Risk' | 'Profit' | 'ROI' | 'CLV';
export type TrendGranularity = 'Days' | 'Weeks';
export type UserPlan = 'free' | 'pro';
export type CurrencyCode = 'MXN' | 'USD' | 'EUR';
export type TransactionType = 'deposit' | 'withdrawal' | 'bonus';

export interface BankrollTransaction {
  id: string;
  bankrollId?: string; // defaults to 'default'
  date: string; // YYYY-MM-DD
  sportsbook: string;
  type: TransactionType;
  amount: number; // positive amount; sign determined by type
  note?: string;
}

export interface BankrollProfile {
  id: string;
  name: string;
  createdAt: string;
  sportsbooks?: SportsbookRef[];
  publicHandle?: string;
  publicEnabled?: boolean;
  publicUnitsOnly?: boolean;
  strictMode?: boolean;
  strictLockedAt?: string;
}

export interface BetLeg {
  matchup: string;
  selection: string;
  odds?: number | null;
  result?: BetResult;
}

export interface Bet {
  id: string;
  bankrollId?: string; // defaults to 'default' for backwards compatibility
  betDate: string; // YYYY-MM-DD
  sportsbook: string;
  league: string;
  betType: string;
  team: string;
  betAmount: number;
  odds: number; // American odds, e.g., -110, +130
  result: BetResult;
  gameState: string; // Pregame | Live
  betCategory: string; // Straight | Parlay | Teaser | Robin
  opponentOdds?: number | null;
  spread?: number | null;
  total?: number | null;
  overUnder?: 'Over' | 'Under' | null;
  closingLine?: number | null;
  closingTotal?: number | null;
  closingSpread?: number | null;
  opponent?: string;
  gameDate?: string;
  player?: string;
  propTarget?: string;
  tag?: string;
  description?: string;
  legs?: BetLeg[];
  isFreebet?: boolean;
  aiVerified?: boolean;
  createdAt?: string;
  scanReceiptId?: string;
}

export interface ComputedBet extends Bet {
  betId: number;
  toWin: number;
  potentialReturn: number;
  betBE: number | null;
  opponentBE: number | null;
  closingBE: number | null;
  clv: number | null;
  holdPct: number | null;
  profit: number | null; // null when Pending
  roi: number | null; // null when Pending
  cumulativeProfit: number;
  cumulativeRisk: number;
  startingBankroll: number;
  endingBankroll: number;
  pctOfBankroll: number | null;
  inLast7Days: boolean;
  inLast30Days: boolean;
  isoWeek: number;
  isoYear: number;
}

export interface SportsbookRef {
  name: string;
  startingBalance: number;
}

export interface BankrollPrefs {
  unitPct: number;
  basis: 'total' | 'sportsbook';
  defaultStrategy: 'flat' | 'kelly';
}

export interface RefData {
  sportsbooks: SportsbookRef[];
  leagues: string[];
  betTypes: string[];
  gameStates: string[];
  results: BetResult[];
  betCategories: string[];
  tags: string[];
  teamsByLeague: Record<string, string[]>;
  bankrolls?: BankrollProfile[];
  onboarded?: boolean;
  preferredSportsbook?: string;
  bankrollPrefs?: BankrollPrefs;
  currency?: CurrencyCode;
  transactions?: BankrollTransaction[];
}

export interface AppState {
  bets: Bet[];
  ref: RefData;
}
