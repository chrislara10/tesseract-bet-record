import {
  computeBets,
  getCurrentWinStreak,
  type CoreBet,
  type CoreBetResult,
  type CoreComputedBet,
  type CoreCurrencyCode,
  type CoreRefData,
} from './betMathCore';

export const PUBLIC_HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,22}[a-z0-9])$/;

export const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'auth',
  'ayuda',
  'bankroll',
  'bet',
  'bet365',
  'betano',
  'betjournal',
  'blog',
  'caliente',
  'codere',
  'demo',
  'docs',
  'draftea',
  'draftkings',
  'fanduel',
  'help',
  'home',
  'index',
  'legal',
  'login',
  'metodologia',
  'novibet',
  'oficial',
  'official',
  'planes',
  'playdoit',
  'pricing',
  'privacidad',
  'privacy',
  'pro',
  'public',
  'registro',
  'robots',
  'settings',
  'signup',
  'sitemap',
  'soporte',
  'stake',
  'status',
  'support',
  'terminos',
  'terms',
  'vaultkeeper',
  'verificado',
  'verified',
  'www',
]);

export function validatePublicHandle(
  raw: string | null | undefined,
): { ok: true; handle: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Escribe un alias para tu enlace público.' };
  }
  const clean = raw.trim().toLowerCase().replace(/^@+/, '');
  if (clean.length < 3 || clean.length > 24) {
    return { ok: false, error: 'El alias debe tener entre 3 y 24 caracteres.' };
  }
  if (!PUBLIC_HANDLE_REGEX.test(clean) || clean.includes('--')) {
    return {
      ok: false,
      error: 'Usa solo letras minúsculas, números y guiones simples (sin guiones al inicio o final).',
    };
  }
  if (RESERVED_HANDLES.has(clean) || clean.startsWith('calculadora-')) {
    return { ok: false, error: 'Ese alias está reservado. Elige otro.' };
  }
  return { ok: true, handle: clean };
}

export interface PublicBucketSummary {
  totalBets: number;
  settledBets: number;
  wins: number;
  losses: number;
  pushes: number;
  pending: number;
  roi: number | null;
  winRate: number | null;
  avgClv: number | null;
  aiScannedCount: number;
  netUnits: number;
  // Monetary fields exist ONLY when unitsOnly === false
  netProfit?: number;
  totalRisk?: number;
}

export interface PublicCurvePoint {
  date: string;
  value: number; // cumulative units if unitsOnly, else cumulative profit
}

export interface PublicCalendarDay {
  date: string;
  value: number; // daily units if unitsOnly, else daily profit
  count: number;
}

export interface PublicPickLeg {
  matchup: string;
  selection: string;
  odds?: number | null;
  result?: CoreBetResult;
}

export interface PublicPick {
  id: string;
  betDate: string;
  sportsbook: string;
  league: string;
  betType: string;
  betCategory: string;
  team: string;
  odds: number;
  result: CoreBetResult;
  isFreebet: boolean;
  aiVerified: boolean;
  postStrict: boolean;
  stakeUnits: number;
  profitUnits: number | null;
  legs?: PublicPickLeg[];
  // Monetary fields exist ONLY when unitsOnly === false
  betAmount?: number;
  profit?: number | null;
}

export interface PublicBankrollSnapshot {
  status: 'active' | 'private';
  handle: string;
  displayName: string;
  bankrollName: string;
  strictMode: boolean;
  strictLockedAt: string | null;
  unitsOnly: boolean;
  currency?: CoreCurrencyCode;
  updatedAt: string;
  latestBetDate: string | null;
  winStreak: number;
  preStrictCount: number;
  strictPicksCount: number;
  summary: {
    allTime: PublicBucketSummary;
    last30Days: PublicBucketSummary;
    last7Days: PublicBucketSummary;
  };
  equityCurve: PublicCurvePoint[];
  monthlyCalendar: PublicCalendarDay[];
  recentPicks: PublicPick[];
}

export interface BuildPublicProjectionParams {
  handle: string;
  displayName: string;
  bankrollName: string;
  strictMode: boolean;
  strictLockedAt?: string | null;
  unitsOnly: boolean;
  unitValue: number;
  currency: CoreCurrencyCode;
  bets: CoreBet[];
  ref: CoreRefData;
  nowIso?: string;
}

const MAX_RECENT_PICKS = 50;
const MAX_CURVE_POINTS = 90;
const MAX_CALENDAR_MONTHS = 4;
const MAX_LEGS_PER_PICK = 10;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function cleanStr(val: string | null | undefined, maxLen: number): string {
  return (val ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function aggregatePublicBucket(
  bets: CoreComputedBet[],
  unitsOnly: boolean,
  safeUnit: number,
): PublicBucketSummary {
  let wins = 0;
  let losses = 0;
  let pushes = 0;
  let pending = 0;
  let settledRisk = 0;
  let settledProfit = 0;
  let clvSum = 0;
  let clvCount = 0;
  let aiScannedCount = 0;

  for (const b of bets) {
    if (b.aiVerified) aiScannedCount++;
    if (b.result === 'Pending') {
      pending++;
      continue;
    }
    if (b.result === 'Win') wins++;
    else if (b.result === 'Loss') losses++;
    else if (b.result === 'Push') pushes++;

    const effectiveRisk = b.isFreebet ? 0 : b.betAmount;
    settledRisk += effectiveRisk;
    settledProfit += b.profit ?? 0;

    if (b.clv != null && Number.isFinite(b.clv)) {
      clvSum += b.clv;
      clvCount++;
    }
  }

  const settledBets = wins + losses + pushes;
  const decided = wins + losses;
  const roi = settledRisk > 0 ? round4(settledProfit / settledRisk) : null;
  const winRate = decided > 0 ? round4(wins / decided) : null;
  const avgClv = clvCount > 0 ? round4(clvSum / clvCount) : null;
  const netUnits = round2(settledProfit / safeUnit);

  const base: PublicBucketSummary = {
    totalBets: bets.length,
    settledBets,
    wins,
    losses,
    pushes,
    pending,
    roi,
    winRate,
    avgClv,
    aiScannedCount,
    netUnits,
  };

  if (!unitsOnly) {
    base.netProfit = round2(settledProfit);
    base.totalRisk = round2(settledRisk);
  }
  return base;
}

function isPostStrictPick(bet: CoreBet, strictLockedAt: string | null): boolean {
  if (!strictLockedAt) return false;
  if (bet.createdAt) return bet.createdAt >= strictLockedAt;
  const lockDate = strictLockedAt.slice(0, 10);
  return Boolean(bet.betDate && bet.betDate >= lockDate);
}

/**
 * Produces a strictly bounded (<40 KB), PII-free public bankroll projection.
 * When `unitsOnly === true`, ALL monetary keys (`betAmount`, `profit`, `netProfit`, `totalRisk`, `currency`)
 * are completely omitted at projection time so Firestore REST reads cannot leak real stakes.
 */
export function buildPublicBankrollSnapshot(
  params: BuildPublicProjectionParams,
): PublicBankrollSnapshot {
  const checked = validatePublicHandle(params.handle);
  if (!checked.ok) throw new Error(checked.error);

  const safeUnit = Number.isFinite(params.unitValue) && params.unitValue > 0 ? params.unitValue : 0;
  if (params.unitsOnly && safeUnit <= 0) {
    throw new Error('Configura tu valor de unidad (> 0) antes de publicar en modo Solo Unidades.');
  }
  const unitDivisor = safeUnit > 0 ? safeUnit : 1;

  // Sort chronologically by betDate ascending for exact Excel running balance / streak parity
  const sorted = [...params.bets].sort((a, b) => a.betDate.localeCompare(b.betDate));
  const computed = computeBets(sorted, params.ref);

  let latestBetDate: string | null = null;
  for (const b of computed) {
    if (b.betDate && (!latestBetDate || b.betDate > latestBetDate)) {
      latestBetDate = b.betDate;
    }
  }

  const strictLockedAt = params.strictMode ? (params.strictLockedAt ?? null) : null;
  let preStrictCount = 0;
  let strictPicksCount = 0;
  if (params.strictMode) {
    for (const b of computed) {
      if (isPostStrictPick(b, strictLockedAt)) strictPicksCount++;
      else preStrictCount++;
    }
  }

  const last30 = computed.filter((b) => b.inLast30Days);
  const last7 = computed.filter((b) => b.inLast7Days);

  // Daily settled aggregation for equity curve & monthly calendar
  const dailyMap = new Map<string, { profit: number; count: number }>();
  for (const b of computed) {
    if (b.result === 'Pending' || !b.betDate) continue;
    const prev = dailyMap.get(b.betDate) ?? { profit: 0, count: 0 };
    prev.profit += b.profit ?? 0;
    prev.count += 1;
    dailyMap.set(b.betDate, prev);
  }
  const dailyDates = [...dailyMap.keys()].sort();

  // Build full cumulative series, then downsample to <= MAX_CURVE_POINTS
  const fullCurve: PublicCurvePoint[] = [];
  let running = 0;
  for (const date of dailyDates) {
    running += dailyMap.get(date)!.profit;
    const value = params.unitsOnly ? round2(running / unitDivisor) : round2(running);
    fullCurve.push({ date, value });
  }

  let equityCurve: PublicCurvePoint[];
  if (fullCurve.length <= MAX_CURVE_POINTS) {
    equityCurve = fullCurve;
  } else {
    equityCurve = [];
    const step = (fullCurve.length - 1) / (MAX_CURVE_POINTS - 1);
    for (let i = 0; i < MAX_CURVE_POINTS; i++) {
      equityCurve.push(fullCurve[Math.round(i * step)]);
    }
  }

  // Monthly calendar capped to latest MAX_CALENDAR_MONTHS distinct YYYY-MM buckets
  const monthKeys = [...new Set(dailyDates.map((d) => d.slice(0, 7)))].sort();
  const keptMonths = new Set(monthKeys.slice(-MAX_CALENDAR_MONTHS));
  const monthlyCalendar: PublicCalendarDay[] = dailyDates
    .filter((d) => keptMonths.has(d.slice(0, 7)))
    .map((date) => {
      const entry = dailyMap.get(date)!;
      return {
        date,
        value: params.unitsOnly ? round2(entry.profit / unitDivisor) : round2(entry.profit),
        count: entry.count,
      };
    });

  // Latest MAX_RECENT_PICKS picks (newest first, allowlist fields only)
  const recentPicks: PublicPick[] = computed
    .slice(-MAX_RECENT_PICKS)
    .reverse()
    .map((b) => {
      const pick: PublicPick = {
        id: cleanStr(b.id, 64),
        betDate: cleanStr(b.betDate, 20),
        sportsbook: cleanStr(b.sportsbook, 40),
        league: cleanStr(b.league, 32),
        betType: cleanStr(b.betType, 32),
        betCategory: cleanStr(b.betCategory || 'Straight', 24),
        team: cleanStr(b.team || `${b.league} ${b.betType}`, 90),
        odds: b.odds,
        result: b.result,
        isFreebet: Boolean(b.isFreebet),
        aiVerified: Boolean(b.aiVerified),
        postStrict: params.strictMode ? isPostStrictPick(b, strictLockedAt) : false,
        stakeUnits: round2(b.betAmount / unitDivisor),
        profitUnits: b.profit != null ? round2(b.profit / unitDivisor) : null,
      };
      if (b.legs && b.legs.length >= 2) {
        pick.legs = b.legs.slice(0, MAX_LEGS_PER_PICK).map((leg) => ({
          matchup: cleanStr(leg.matchup, 64),
          selection: cleanStr(leg.selection, 80),
          odds: leg.odds ?? null,
          result: leg.result,
        }));
      }
      if (!params.unitsOnly) {
        pick.betAmount = round2(b.betAmount);
        pick.profit = b.profit != null ? round2(b.profit) : null;
      }
      return pick;
    });

  const snapshot: PublicBankrollSnapshot = {
    status: 'active',
    handle: checked.handle,
    displayName: cleanStr(params.displayName || checked.handle, 50),
    bankrollName: cleanStr(params.bankrollName || 'Principal', 50),
    strictMode: Boolean(params.strictMode),
    strictLockedAt,
    unitsOnly: Boolean(params.unitsOnly),
    updatedAt: params.nowIso ?? new Date().toISOString(),
    latestBetDate,
    winStreak: getCurrentWinStreak(computed),
    preStrictCount,
    strictPicksCount,
    summary: {
      allTime: aggregatePublicBucket(computed, params.unitsOnly, unitDivisor),
      last30Days: aggregatePublicBucket(last30, params.unitsOnly, unitDivisor),
      last7Days: aggregatePublicBucket(last7, params.unitsOnly, unitDivisor),
    },
    equityCurve,
    monthlyCalendar,
    recentPicks,
  };

  if (!params.unitsOnly) {
    snapshot.currency = params.currency;
  }

  return snapshot;
}
