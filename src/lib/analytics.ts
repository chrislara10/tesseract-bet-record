import type {
  BankrollTransaction,
  ComputedBet,
  MetricKey,
  RefData,
  TimeFrame,
  TrendGranularity,
} from '../types/bet';
import { addDays, getStartingBankroll } from './betMath';

export interface PerformanceBucket {
  label: string;
  totalBets: number;
  wins: number;
  losses: number;
  pushes: number;
  pending: number;
  winPct: number | null;
  risk: number;
  profit: number;
  roi: number | null;
  clv: number | null;
}

export interface SportsbookBalanceRow {
  sportsbook: string;
  startingBalance: number;
  deposits: number;
  withdrawals: number;
  bonuses: number;
  settledProfit: number;
  pendingRisk: number;
  currentBalance: number;
  pctTotal: number | null;
}

export function txSignedDelta(tx: BankrollTransaction): number {
  const amt = Math.max(0, Number(tx.amount) || 0);
  return tx.type === 'withdrawal' ? -amt : amt;
}

export interface CompMetricCell {
  bets: number;
  profit: number;
  roi: number | null;
  clv: number | null;
}

export interface CompRow {
  key: string;
  overall: CompMetricCell;
  moneyline: CompMetricCell;
  spread: CompMetricCell;
  totals: CompMetricCell;
  prop: CompMetricCell;
}

export function matchesTimeFrame(bet: ComputedBet, tf: TimeFrame): boolean {
  if (tf === 'All_Time') return true;
  if (tf === 'Last_7_Days') return bet.inLast7Days;
  return bet.inLast30Days;
}

export function aggregateBucket(label: string, bets: ComputedBet[]): PerformanceBucket {
  let wins = 0;
  let losses = 0;
  let pushes = 0;
  let pending = 0;
  let risk = 0;
  let profit = 0;
  let clvSum = 0;
  let clvCount = 0;

  for (const b of bets) {
    if (b.result === 'Win') wins++;
    else if (b.result === 'Loss') losses++;
    else if (b.result === 'Push') pushes++;
    else pending++;

    risk += b.isFreebet ? 0 : b.betAmount;
    if (b.profit != null) profit += b.profit;
    if (b.clv != null) {
      clvSum += b.clv;
      clvCount++;
    }
  }

  const totalBets = bets.length;
  const settled = totalBets - pending;
  return {
    label,
    totalBets,
    wins,
    losses,
    pushes,
    pending,
    winPct: settled > 0 ? wins / settled : null,
    risk,
    profit,
    roi: risk > 0 ? profit / risk : null,
    clv: clvCount > 0 ? clvSum / clvCount : null,
  };
}

export function buildSummaryByBetType(
  bets: ComputedBet[],
  ref: RefData,
  league: string,
  timeFrame: TimeFrame,
): { rows: PerformanceBucket[]; total: PerformanceBucket } {
  const filtered = bets.filter(
    (b) => (league === '*' || b.league === league) && matchesTimeFrame(b, timeFrame),
  );
  const rows = ref.betTypes.map((bt) =>
    aggregateBucket(
      bt,
      filtered.filter((b) => b.betType === bt),
    ),
  );
  const total = aggregateBucket('Total', filtered);
  return { rows, total };
}

export interface LeagueProfitMatrixRow {
  league: string;
  overall: { d7: number; d30: number; all: number };
  moneyline: { d7: number; d30: number; all: number };
  spread: { d7: number; d30: number; all: number };
  total: { d7: number; d30: number; all: number };
  prop: { d7: number; d30: number; all: number };
}

function sumProfit(bets: ComputedBet[]): number {
  return bets.reduce((s, b) => s + (b.profit ?? 0), 0);
}

export function buildLeagueProfitMatrix(bets: ComputedBet[]): {
  rows: LeagueProfitMatrixRow[];
  total: LeagueProfitMatrixRow;
} {
  const activeLeagues = Array.from(new Set(bets.map((b) => b.league).filter(Boolean)));
  const calcGroup = (subset: ComputedBet[]) => ({
    d7: sumProfit(subset.filter((b) => b.inLast7Days)),
    d30: sumProfit(subset.filter((b) => b.inLast30Days)),
    all: sumProfit(subset),
  });

  const makeRow = (league: string, subset: ComputedBet[]): LeagueProfitMatrixRow => ({
    league,
    overall: calcGroup(subset),
    moneyline: calcGroup(subset.filter((b) => b.betType === 'Moneyline')),
    spread: calcGroup(subset.filter((b) => b.betType === 'Spread')),
    total: calcGroup(subset.filter((b) => b.betType === 'Total')),
    prop: calcGroup(subset.filter((b) => b.betType === 'Prop')),
  });

  const rows = activeLeagues.map((lg) =>
    makeRow(
      lg,
      bets.filter((b) => b.league === lg),
    ),
  );
  const total = makeRow('Total', bets);
  return { rows, total };
}

export function buildBankrollBySportsbook(
  bets: ComputedBet[],
  ref: RefData,
  transactions: BankrollTransaction[] = [],
): {
  currentTotal: number;
  startingTotal: number;
  totalDeposits: number;
  totalWithdrawals: number;
  totalBonuses: number;
  rows: SportsbookBalanceRow[];
} {
  const startingTotal = getStartingBankroll(ref);
  const canonicalByKey = new Map<string, string>();
  for (const sb of ref.sportsbooks) {
    const k = sb.name.trim().toLowerCase();
    if (k && !canonicalByKey.has(k)) canonicalByKey.set(k, sb.name);
  }
  const extraBooks: string[] = [];
  for (const rawName of [
    ...bets.map((b) => b.sportsbook),
    ...transactions.map((t) => t.sportsbook),
  ]) {
    const trimmed = (rawName || '').trim();
    if (!trimmed) continue;
    const k = trimmed.toLowerCase();
    if (!canonicalByKey.has(k)) {
      canonicalByKey.set(k, trimmed);
      extraBooks.push(trimmed);
    }
  }

  const allBooks = [
    ...ref.sportsbooks,
    ...extraBooks.map((name) => ({ name, startingBalance: 0 })),
  ];

  const rowsRaw = allBooks.map((sb) => {
    const sbKey = sb.name.trim().toLowerCase();
    const sbBets = bets.filter((b) => b.sportsbook.trim().toLowerCase() === sbKey);
    const sbTxs = transactions.filter((t) => t.sportsbook.trim().toLowerCase() === sbKey);
    const deposits = sbTxs
      .filter((t) => t.type === 'deposit')
      .reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0);
    const withdrawals = sbTxs
      .filter((t) => t.type === 'withdrawal')
      .reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0);
    const bonuses = sbTxs
      .filter((t) => t.type === 'bonus')
      .reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0);
    const settledProfit = sbBets.reduce((s, b) => s + (b.profit ?? 0), 0);
    const pendingRisk = sbBets
      .filter((b) => b.result === 'Pending' && !b.isFreebet)
      .reduce((s, b) => s + b.betAmount, 0);
    const currentBalance =
      sb.startingBalance + deposits + bonuses - withdrawals + settledProfit - pendingRisk;
    return {
      sportsbook: sb.name,
      startingBalance: sb.startingBalance,
      deposits,
      withdrawals,
      bonuses,
      settledProfit,
      pendingRisk,
      currentBalance,
      pctTotal: null as number | null,
    };
  });

  const currentTotal = rowsRaw.reduce((s, r) => s + r.currentBalance, 0);
  const totalDeposits = rowsRaw.reduce((s, r) => s + r.deposits, 0);
  const totalWithdrawals = rowsRaw.reduce((s, r) => s + r.withdrawals, 0);
  const totalBonuses = rowsRaw.reduce((s, r) => s + r.bonuses, 0);
  const rows = rowsRaw.map((r) => ({
    ...r,
    pctTotal: currentTotal !== 0 ? r.currentBalance / currentTotal : null,
  }));

  return { currentTotal, startingTotal, totalDeposits, totalWithdrawals, totalBonuses, rows };
}

export interface BankrollTrendPoint {
  date: string;
  bankroll: number;
  dollarChange: number;
  pctChange: number | null;
  bySportsbook: Record<string, number>;
}

export function getLatestBetDate(
  bets: ComputedBet[],
  transactions: BankrollTransaction[] = [],
): string {
  let max = '';
  for (const b of bets) {
    if (b.betDate && b.betDate > max) max = b.betDate;
  }
  for (const t of transactions) {
    if (t.date && t.date > max) max = t.date;
  }
  return max || new Date().toISOString().slice(0, 10);
}

export function buildBankrollTrend(
  bets: ComputedBet[],
  ref: RefData,
  granularity: TrendGranularity,
  count: number,
  selectedBooks: string[],
  transactions: BankrollTransaction[] = [],
): BankrollTrendPoint[] {
  const safeCount = Math.max(1, Math.min(365, Math.floor(count || 30)));
  const anchorDate = getLatestBetDate(bets, transactions);
  const activeBooks =
    selectedBooks.length > 0 ? selectedBooks : ref.sportsbooks.map((s) => s.name);

  const startingMap = new Map<string, number>();
  for (const sb of ref.sportsbooks) {
    startingMap.set(sb.name.trim().toLowerCase(), sb.startingBalance);
  }

  const stepDays = granularity === 'Days' ? 1 : 7;
  const dates: string[] = [];
  for (let i = safeCount - 1; i >= 0; i--) {
    dates.push(addDays(anchorDate, -i * stepDays));
  }

  let prevTotal: number | null = null;
  return dates.map((d) => {
    const bySportsbook: Record<string, number> = {};
    let total = 0;

    for (const book of activeBooks) {
      const bookKey = book.trim().toLowerCase();
      const start = startingMap.get(bookKey) ?? 0;
      const upTo = bets.filter(
        (b) => b.sportsbook.trim().toLowerCase() === bookKey && b.betDate <= d,
      );
      const txDelta = transactions
        .filter((t) => t.sportsbook.trim().toLowerCase() === bookKey && t.date <= d)
        .reduce((s, t) => s + txSignedDelta(t), 0);
      const profit = upTo.reduce((s, b) => s + (b.profit ?? 0), 0);
      const pending = upTo
        .filter((b) => b.result === 'Pending' && !b.isFreebet)
        .reduce((s, b) => s + b.betAmount, 0);
      const val = start + txDelta + profit - pending;
      bySportsbook[book] = Number(val.toFixed(2));
      total += val;
    }

    const dollarChange = prevTotal == null ? 0 : total - prevTotal;
    const pctChange = prevTotal != null && prevTotal !== 0 ? dollarChange / prevTotal : null;
    prevTotal = total;

    return {
      date: d,
      bankroll: Number(total.toFixed(2)),
      dollarChange: Number(dollarChange.toFixed(2)),
      pctChange,
      bySportsbook,
    };
  });
}

export function computeMetric(bets: ComputedBet[], metric: MetricKey): number {
  if (bets.length === 0) return 0;
  if (metric === 'Risk') return bets.reduce((s, b) => s + (b.isFreebet ? 0 : b.betAmount), 0);
  if (metric === 'Profit') return bets.reduce((s, b) => s + (b.profit ?? 0), 0);
  if (metric === 'ROI') {
    const risk = bets.reduce((s, b) => s + (b.isFreebet ? 0 : b.betAmount), 0);
    const profit = bets.reduce((s, b) => s + (b.profit ?? 0), 0);
    return risk > 0 ? (profit / risk) * 100 : 0;
  }
  const withClv = bets.filter((b) => b.clv != null);
  if (withClv.length === 0) return 0;
  return (withClv.reduce((s, b) => s + (b.clv ?? 0), 0) / withClv.length) * 100;
}

export interface LeagueTrendPoint {
  label: string;
  value: number;
  bets: number;
}

export function buildLeagueTrend(
  bets: ComputedBet[],
  league: string,
  team: string,
  metric: MetricKey,
  granularity: TrendGranularity,
  count: number,
): LeagueTrendPoint[] {
  const safeCount = Math.max(1, Math.min(365, Math.floor(count || 30)));
  const anchorDate = getLatestBetDate(bets);
  const filtered = bets.filter(
    (b) => (league === '*' || b.league === league) && (team === '*' || b.team === team),
  );

  const stepDays = granularity === 'Days' ? 1 : 7;
  const points: LeagueTrendPoint[] = [];

  for (let i = safeCount - 1; i >= 0; i--) {
    const endDate = addDays(anchorDate, -i * stepDays);
    const startDate = granularity === 'Days' ? endDate : addDays(endDate, -6);
    const slice = filtered.filter((b) => b.betDate >= startDate && b.betDate <= endDate);
    points.push({
      label: granularity === 'Days' ? endDate : `${startDate.slice(5)}–${endDate.slice(5)}`,
      value: Number(computeMetric(slice, metric).toFixed(2)),
      bets: slice.length,
    });
  }
  return points;
}

function makeCompCell(subset: ComputedBet[]): CompMetricCell {
  const bucket = aggregateBucket('', subset);
  return {
    bets: bucket.totalBets,
    profit: bucket.profit,
    roi: bucket.roi,
    clv: bucket.clv,
  };
}

export function buildComparisonTable(
  bets: ComputedBet[],
  groupBy: 'team' | 'tag',
  league: string,
  timeFrame: TimeFrame,
): CompRow[] {
  const filtered = bets.filter(
    (b) => (league === '*' || b.league === league) && matchesTimeFrame(b, timeFrame),
  );

  const keys = Array.from(
    new Set(
      filtered
        .map((b) => (groupBy === 'team' ? b.team : b.tag || ''))
        .filter((k) => k.trim().length > 0),
    ),
  );

  return keys
    .map((key) => {
      const subset = filtered.filter((b) =>
        groupBy === 'team' ? b.team === key : (b.tag || '') === key,
      );
      return {
        key,
        overall: makeCompCell(subset),
        moneyline: makeCompCell(subset.filter((b) => b.betType === 'Moneyline')),
        spread: makeCompCell(subset.filter((b) => b.betType === 'Spread')),
        totals: makeCompCell(subset.filter((b) => b.betType === 'Total')),
        prop: makeCompCell(subset.filter((b) => b.betType === 'Prop')),
      };
    })
    .sort((a, b) => b.overall.bets - a.overall.bets || b.overall.profit - a.overall.profit);
}

export interface MultiTeamTrendPoint {
  label: string;
  [team: string]: string | number;
}

export function buildTeamCompTrended(
  bets: ComputedBet[],
  league: string,
  betType: string,
  tag: string,
  teams: string[],
  metric: MetricKey,
  granularity: TrendGranularity,
  count: number,
): MultiTeamTrendPoint[] {
  const safeCount = Math.max(1, Math.min(365, Math.floor(count || 30)));
  const anchorDate = getLatestBetDate(bets);
  const filtered = bets.filter(
    (b) =>
      (league === '*' || b.league === league) &&
      (betType === '*' || b.betType === betType) &&
      (tag === '*' || (b.tag || '') === tag),
  );

  const stepDays = granularity === 'Days' ? 1 : 7;
  const rows: MultiTeamTrendPoint[] = [];

  for (let i = safeCount - 1; i >= 0; i--) {
    const endDate = addDays(anchorDate, -i * stepDays);
    const startDate = granularity === 'Days' ? endDate : addDays(endDate, -6);
    const label = granularity === 'Days' ? endDate : `${startDate.slice(5)}–${endDate.slice(5)}`;
    const row: MultiTeamTrendPoint = { label };

    for (const team of teams) {
      const slice = filtered.filter(
        (b) => b.team === team && b.betDate >= startDate && b.betDate <= endDate,
      );
      row[team] = Number(computeMetric(slice, metric).toFixed(2));
    }
    rows.push(row);
  }

  return rows;
}
