import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart2,
  Calendar as CalendarIcon,
  Camera,
  ChevronLeft,
  ChevronRight,
  Share2,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type { BankrollTransaction, ComputedBet, RefData, TimeFrame } from '../types/bet';
import {
  buildBankrollBySportsbook,
  buildLeagueProfitMatrix,
  buildSummaryByBetType,
  getLatestBetDate,
  txSignedDelta,
} from '../lib/analytics';
import { formatCurrency, formatOdds, formatPct, getCurrentWinStreak } from '../lib/betMath';
import type { CalendarShareInput, StreakShareInput } from '../lib/shareCard';
import {
  TOOLTIP_STYLE,
  FilterSelect,
  Panel,
  SignedMoney,
  SignedPct,
} from '../components/ui';

interface SummaryViewProps {
  bets: ComputedBet[];
  refData: RefData;
  transactions?: BankrollTransaction[];
  onOpenScan?: () => void;
  onAddBet?: () => void;
  onShareCalendar?: (input: Omit<CalendarShareInput, 'bankrollName' | 'unitValue'>) => void;
  onShareStreak?: (input: Omit<StreakShareInput, 'bankrollName' | 'unitValue'>) => void;
}

const TIME_FRAMES: { value: TimeFrame; label: string }[] = [
  { value: 'All_Time', label: 'Todo el tiempo' },
  { value: 'Last_30_Days', label: 'Últimos 30 días' },
  { value: 'Last_7_Days', label: 'Últimos 7 días' },
];

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

type ChartMode = 'acumulado' | 'diario' | 'calendario';

function oddsBracketLabel(odds: number): string {
  if (odds <= -200) return 'Favorito fuerte (≤ -200)';
  if (odds <= -110) return 'Favorito (-199 a -110)';
  if (odds < 150) return 'Parejo (-109 a +149)';
  return 'Underdog (≥ +150)';
}

export function SummaryView({
  bets,
  refData,
  transactions = [],
  onOpenScan,
  onAddBet,
  onShareCalendar,
  onShareStreak,
}: SummaryViewProps) {
  const [league, setLeague] = useState('*');
  const [timeFrame, setTimeFrame] = useState<TimeFrame>('All_Time');
  const [chartMode, setChartMode] = useState<ChartMode>('calendario');

  const latestDate = useMemo(() => getLatestBetDate(bets, transactions), [bets, transactions]);
  const [calYear, setCalYear] = useState(() => Number(latestDate.slice(0, 4)) || 2021);
  const [calMonth, setCalMonth] = useState(() => (Number(latestDate.slice(5, 7)) || 1) - 1);

  useEffect(() => {
    const nextYear = Number(latestDate.slice(0, 4));
    const nextMonth = Number(latestDate.slice(5, 7)) - 1;
    if (Number.isFinite(nextYear) && nextYear > 0 && Number.isFinite(nextMonth) && nextMonth >= 0) {
      setCalYear(nextYear);
      setCalMonth(nextMonth);
    }
  }, [latestDate]);

  const summary = useMemo(
    () => buildSummaryByBetType(bets, refData, league, timeFrame),
    [bets, refData, league, timeFrame],
  );
  const bankroll = useMemo(
    () => buildBankrollBySportsbook(bets, refData, transactions),
    [bets, refData, transactions],
  );
  const leagueMatrix = useMemo(() => buildLeagueProfitMatrix(bets), [bets]);

  const leagueOptions = useMemo(
    () => [
      { value: '*', label: 'Todas las ligas' },
      ...refData.leagues.map((lg) => ({ value: lg, label: lg })),
    ],
    [refData.leagues],
  );

  // Destacados (BetJournal highlights: biggest win, best odds bracket, median stake)
  const highlights = useMemo(() => {
    const settled = bets.filter((b) => b.profit != null);
    let maxWin = 0;
    let maxWinTeam = '';
    for (const b of settled) {
      if ((b.profit ?? 0) > maxWin) {
        maxWin = b.profit ?? 0;
        maxWinTeam = b.team || b.league;
      }
    }

    const bracketMap = new Map<string, number>();
    for (const b of settled) {
      const k = oddsBracketLabel(b.odds);
      bracketMap.set(k, (bracketMap.get(k) ?? 0) + (b.profit ?? 0));
    }
    let bestBracket = 'Sin datos';
    let bestBracketProfit = -Infinity;
    for (const [k, v] of bracketMap.entries()) {
      if (v > bestBracketProfit) {
        bestBracketProfit = v;
        bestBracket = k;
      }
    }

    const stakes = bets.map((b) => b.betAmount).sort((a, b) => a - b);
    const medianStake =
      stakes.length === 0
        ? 0
        : stakes.length % 2 === 1
          ? stakes[Math.floor(stakes.length / 2)]
          : (stakes[stakes.length / 2 - 1] + stakes[stakes.length / 2]) / 2;

    return {
      maxWin,
      maxWinTeam,
      bestBracket,
      bestBracketProfit: bestBracketProfit === -Infinity ? 0 : bestBracketProfit,
      medianStake,
    };
  }, [bets]);

  // Daily P&L map + Cumulative curve (includes cashflow transactions in bankroll curve)
  const { dailyProfitMap, cumulativeSeries, dailySeries } = useMemo(() => {
    const map = new Map<string, { profit: number; count: number; pending: number }>();
    for (const b of bets) {
      if (!b.betDate) continue;
      const cur = map.get(b.betDate) ?? { profit: 0, count: 0, pending: 0 };
      if (b.result === 'Pending') cur.pending += 1;
      else cur.profit += b.profit ?? 0;
      cur.count += 1;
      map.set(b.betDate, cur);
    }

    const txByDate = new Map<string, number>();
    for (const t of transactions) {
      if (!t.date) continue;
      txByDate.set(t.date, (txByDate.get(t.date) ?? 0) + txSignedDelta(t));
    }

    const sortedDates = Array.from(new Set([...map.keys(), ...txByDate.keys()])).sort();
    let running = bankroll.startingTotal;
    const cum: { date: string; balance: number }[] = [];
    const daily: { date: string; profit: number }[] = [];
    for (const d of sortedDates) {
      const item = map.get(d);
      const betProfit = item?.profit ?? 0;
      const cashDelta = txByDate.get(d) ?? 0;
      running += betProfit + cashDelta;
      cum.push({ date: d.slice(5), balance: Number(running.toFixed(2)) });
      if (item && item.count > item.pending) {
        daily.push({ date: d.slice(5), profit: Number(betProfit.toFixed(2)) });
      }
    }
    return { dailyProfitMap: map, cumulativeSeries: cum, dailySeries: daily };
  }, [bets, transactions, bankroll.startingTotal]);

  // Monthly calendar rows with weekly totals (SEM.) + MES / DÍAS / MEJOR / PEOR
  const monthCalendar = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const startWeekday = (firstDay.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const cells: ({ day: number; iso: string; profit: number; count: number; pending: number } | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);

    let monthNet = 0;
    let monthRisk = 0;
    let settledCount = 0;
    let winDays = 0;
    let lossDays = 0;
    let bestDay = 0;
    let worstDay = 0;

    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    for (const b of bets) {
      if (b.betDate.startsWith(monthPrefix) && b.result !== 'Pending') {
        monthRisk += b.betAmount;
        settledCount += 1;
      }
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const info = dailyProfitMap.get(iso);
      const profit = info?.profit ?? 0;
      const count = info?.count ?? 0;
      const pending = info?.pending ?? 0;
      if (count > 0 && count > pending) {
        monthNet += profit;
        if (profit > 0) winDays++;
        else if (profit < 0) lossDays++;
        if (profit > bestDay) bestDay = profit;
        if (profit < worstDay) worstDay = profit;
      }
      cells.push({ day: d, iso, profit, count, pending });
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: {
      days: typeof cells;
      weekTotal: number;
      hasActivity: boolean;
    }[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      const weekTotal = slice.reduce((s, c) => s + (c ? c.profit : 0), 0);
      const hasActivity = slice.some((c) => c != null && c.count > 0);
      weeks.push({ days: slice, weekTotal, hasActivity });
    }

    const monthRoi = monthRisk > 0 ? monthNet / monthRisk : null;
    return {
      weeks,
      monthNet,
      winDays,
      lossDays,
      bestDay,
      worstDay,
      settledCount,
      monthRoi,
    };
  }, [calYear, calMonth, dailyProfitMap, bets]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(next.getUTCFullYear());
    setCalMonth(next.getUTCMonth());
  }

  const netProfit = summary.total.profit;
  const streakSnapshot = useMemo(() => {
    const winStreak = getCurrentWinStreak(bets);
    let streakProfit = 0;
    const recentWins: string[] = [];
    for (let i = bets.length - 1; i >= 0; i--) {
      const b = bets[i];
      if (b.result === 'Pending' || b.result === 'Push') continue;
      if (b.result === 'Win') {
        streakProfit += b.profit ?? 0;
        if (recentWins.length < 3) {
          recentWins.push(`${b.team || `${b.league} ${b.betType}`} (${formatOdds(b.odds)})`);
        }
      } else {
        break;
      }
    }
    return { winStreak, streakProfit, recentWins };
  }, [bets]);
  const chartData = leagueMatrix.rows.map((r) => ({
    league: r.league,
    profit: Number(r.overall.all.toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      {bets.length === 0 && (onOpenScan || onAddBet) && (
        <div className="bj-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-accent/30 bg-accent-soft/20">
          <div className="space-y-1">
            <h2 className="font-display text-base sm:text-lg font-bold text-ink">
              Tu diario está listo — registra tu primera apuesta
            </h2>
            <p className="text-xs text-muted">
              Sube una captura de tu boleto para llenado automático con IA Visión o ingrésala manualmente en segundos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenScan && (
              <button type="button" onClick={onOpenScan} className="bj-btn-primary">
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Escanear boleto</span>
              </button>
            )}
            {onAddBet && (
              <button type="button" onClick={onAddBet} className="bj-btn-secondary">
                <span>Registrar manual</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Filters + Share Streak + Quick Scan */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <FilterSelect label="Liga" value={league} onChange={setLeague} options={leagueOptions} />
          <FilterSelect
            label="Periodo"
            value={timeFrame}
            onChange={(v) => setTimeFrame(v as TimeFrame)}
            options={TIME_FRAMES}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onShareStreak && (summary.total.wins + summary.total.losses > 0) && (
            <button
              type="button"
              onClick={() =>
                onShareStreak({
                  kind: 'streak',
                  winStreak: streakSnapshot.winStreak,
                  streakProfit: streakSnapshot.streakProfit,
                  totalProfit: summary.total.profit,
                  wins: summary.total.wins,
                  losses: summary.total.losses,
                  roi: summary.total.roi,
                  recentWins: streakSnapshot.recentWins,
                })
              }
              className="bj-btn-secondary text-xs"
              title="Generar tarjeta de racha / desempeño para Instagram Stories o WhatsApp"
            >
              <Share2 className="w-3.5 h-3.5 text-accent-hi" aria-hidden="true" />
              <span>
                {streakSnapshot.winStreak >= 2
                  ? `Compartir racha (${streakSnapshot.winStreak}W)`
                  : 'Compartir desempeño'}
              </span>
            </button>
          )}
          {onOpenScan && (
            <button type="button" onClick={onOpenScan} className="bj-btn-primary">
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>Escanear boleto</span>
            </button>
          )}
        </div>
      </div>

      {/* BetJournal 2-Column Hero: Left Balance + 3-Tab Ganancia/Calendar | Right Destacados + KPIs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Column: Balance Card + 3-Tab Acumulado / Diario / Calendario */}
        <div className="xl:col-span-7 space-y-6">
          {/* Signature Digital Banking Gradient Account Balance Card */}
          <div className="nb-account-card p-5 sm:p-6">
            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div className="sm:border-r border-white/20 sm:pr-3">
                <div className="text-[11px] font-semibold tracking-wider text-white/75">SALDO TOTAL</div>
                <div className="num text-xl sm:text-2xl font-bold text-white mt-1">
                  {formatCurrency(bankroll.currentTotal)}
                </div>
                <div className="num text-[11px] text-white/70 mt-0.5">
                  desde {formatCurrency(bankroll.startingTotal)}
                </div>
              </div>
              <div className="sm:border-r border-white/20 sm:pr-3 pt-2 sm:pt-0 border-t sm:border-t-0">
                <div className="text-[11px] font-semibold tracking-wider text-white/75">BENEFICIO</div>
                <div
                  className={`num text-xl sm:text-2xl font-bold mt-1 ${
                    netProfit >= 0 ? 'text-[#79f2c0]' : 'text-[#ffbdad]'
                  }`}
                >
                  {formatCurrency(netProfit, true)}
                </div>
                <div className="num text-[11px] text-white/70 mt-0.5">
                  {summary.total.totalBets} apuestas
                </div>
              </div>
              <div className="pt-2 sm:pt-0 border-t sm:border-t-0 border-white/20">
                <div className="text-[11px] font-semibold tracking-wider text-white/75">ROI / CLV</div>
                <div
                  className={`num text-xl sm:text-2xl font-bold mt-1 ${
                    (summary.total.roi ?? 0) >= 0 ? 'text-[#79f2c0]' : 'text-[#ffbdad]'
                  }`}
                >
                  {formatPct(summary.total.roi, 1, true)}
                </div>
                <div className="num text-[11px] text-white/75 mt-0.5">
                  CLV {formatPct(summary.total.clv, 2, true)}
                </div>
              </div>
            </div>
          </div>

          {/* 3-Tab Interactive Ganancia Card: Acumulado | Diario | Calendario */}
          <div className="bj-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  {chartMode === 'calendario'
                    ? `Ganancia · ${MONTH_NAMES[calMonth]} de ${calYear}`
                    : chartMode === 'acumulado'
                      ? 'Evolución acumulada del bankroll'
                      : 'Beneficio diario liquidado'}
                </h2>
                <p className="text-xs text-muted">
                  Solo apuestas liquidadas; las pendientes se muestran con indicador ámbar.
                </p>
              </div>

              {chartMode === 'calendario' && (
                <div className="inline-flex items-center gap-1.5">
                  {onShareCalendar && (
                    <button
                      type="button"
                      disabled={monthCalendar.settledCount === 0}
                      onClick={() =>
                        onShareCalendar({
                          kind: 'calendar',
                          monthLabel: MONTH_NAMES[calMonth],
                          year: calYear,
                          monthNet: monthCalendar.monthNet,
                          winDays: monthCalendar.winDays,
                          lossDays: monthCalendar.lossDays,
                          bestDay: monthCalendar.bestDay,
                          worstDay: monthCalendar.worstDay,
                          roi: monthCalendar.monthRoi,
                          settledCount: monthCalendar.settledCount,
                        })
                      }
                      title={
                        monthCalendar.settledCount === 0
                          ? 'Registra al menos 1 apuesta liquidada en este mes'
                          : 'Compartir resumen del mes'
                      }
                      aria-label="Compartir resumen del mes"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-xs font-semibold text-accent-hi cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Compartir</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    className="p-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 cursor-pointer"
                    aria-label="Mes anterior"
                  >
                    <ChevronLeft className="w-4 h-4 text-ink" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    className="p-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 cursor-pointer"
                    aria-label="Mes siguiente"
                  >
                    <ChevronRight className="w-4 h-4 text-ink" />
                  </button>
                </div>
              )}
            </div>

            {/* Segmented Switcher */}
            <div className="grid grid-cols-3 bg-paper-2 p-1 rounded-xl border border-rule text-xs font-semibold">
              <button
                type="button"
                onClick={() => setChartMode('acumulado')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                  chartMode === 'acumulado' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                Acumulado
              </button>
              <button
                type="button"
                onClick={() => setChartMode('diario')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                  chartMode === 'diario' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                Diario
              </button>
              <button
                type="button"
                onClick={() => setChartMode('calendario')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                  chartMode === 'calendario' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" aria-hidden="true" />
                Calendario
              </button>
            </div>

            {chartMode === 'calendario' ? (
              <div className="space-y-4">
                {/* BetJournal Monthly Summary Strip: MES | DÍAS | MEJOR | PEOR */}
                <div className="grid grid-cols-4 gap-2 py-2 border-y border-rule text-xs">
                  <div>
                    <div className="text-[10px] font-semibold text-muted">MES</div>
                    <div
                      className={`num font-bold text-sm mt-0.5 ${
                        monthCalendar.monthNet >= 0 ? 'text-success' : 'text-error'
                      }`}
                    >
                      {formatCurrency(monthCalendar.monthNet, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-muted">DÍAS</div>
                    <div className="num font-bold text-sm mt-0.5">
                      <span className="text-success">{monthCalendar.winDays}G</span>
                      <span className="text-faint mx-1">·</span>
                      <span className="text-error">{monthCalendar.lossDays}P</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-muted">MEJOR</div>
                    <div className="num font-bold text-sm text-success mt-0.5">
                      {formatCurrency(monthCalendar.bestDay, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-muted">PEOR</div>
                    <div className="num font-bold text-sm text-error mt-0.5">
                      {formatCurrency(monthCalendar.worstDay, true)}
                    </div>
                  </div>
                </div>

                {/* Calendar Grid with SEM. column */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-8 gap-1.5 text-center text-[10px] font-semibold text-muted">
                    {['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM', 'SEM.'].map((d) => (
                      <div key={d}>{d}</div>
                    ))}
                  </div>
                  {monthCalendar.weeks.map((week, wi) => (
                    <div key={wi} className="grid grid-cols-8 gap-1.5 items-center">
                      {week.days.map((cell, di) => {
                        if (!cell) {
                          return <div key={`e-${wi}-${di}`} className="h-10 rounded-lg bg-paper-2/40" />;
                        }
                        const settled = cell.count > cell.pending;
                        const style = !settled
                          ? cell.pending > 0
                            ? 'bg-pending-soft border-pending/40 text-pending'
                            : 'bg-paper-2/60 border-transparent text-faint'
                          : cell.profit > 0
                            ? 'bg-success-soft border-success/30 text-success font-bold'
                            : cell.profit < 0
                              ? 'bg-error-soft border-error/30 text-error font-bold'
                              : 'bg-paper-2 border-rule text-muted';
                        return (
                          <div
                            key={cell.iso}
                            title={
                              cell.count > 0
                                ? `${cell.iso}: ${cell.count} apuesta(s), ${formatCurrency(cell.profit, true)}`
                                : cell.iso
                            }
                            className={`h-10 rounded-lg border flex flex-col items-center justify-center leading-tight ${style}`}
                          >
                            <span className="text-[11px]">{cell.day}</span>
                            {settled && (
                              <span className="num text-[9px]">
                                {cell.profit >= 0 ? `+$${Math.round(cell.profit)}` : `-$${Math.round(Math.abs(cell.profit))}`}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      <div className="text-right num text-[11px] font-bold pr-1">
                        {week.hasActivity ? (
                          <span className={week.weekTotal >= 0 ? 'text-success' : 'text-error'}>
                            {formatCurrency(week.weekTotal, true)}
                          </span>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : chartMode === 'acumulado' ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={cumulativeSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="bjTealFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4c9aff" stopOpacity={0.34} />
                        <stop offset="95%" stopColor="#4c9aff" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={(v) => `$${v}`} domain={['auto', 'auto']} />
                    <Tooltip
                      formatter={(v: number) => [formatCurrency(v), 'Saldo']}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Area
                      type="monotone"
                      dataKey="balance"
                      stroke="#4c9aff"
                      strokeWidth={2.5}
                      fill="url(#bjTealFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      formatter={(v: number) => [formatCurrency(v, true), 'Profit']}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Bar dataKey="profit" radius={[6, 6, 0, 0]}>
                      {dailySeries.map((d) => (
                        <Cell key={d.date} fill={d.profit >= 0 ? '#36b37e' : '#ff5630'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Destacados + Compact KPIs + Bankroll by Sportsbook */}
        <div className="xl:col-span-5 space-y-6">
          {/* Destacados (BetJournal highlight cards) */}
          <div className="bj-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-ink">Destacados</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-2.5">
              <div className="flex items-center gap-3 rounded-xl border border-rule bg-paper-2/50 p-3">
                <div className="w-10 h-10 rounded-xl bg-pending-soft text-pending flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-muted">Mayor beneficio</div>
                  <div className="num text-base font-bold text-ink">
                    {formatCurrency(highlights.maxWin, true)}
                  </div>
                  {highlights.maxWinTeam && (
                    <div className="text-[11px] text-muted truncate">{highlights.maxWinTeam}</div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-rule bg-paper-2/50 p-3">
                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent-hi flex items-center justify-center shrink-0">
                  <Target className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-muted">Mejor rango de cuotas</div>
                  <div className="text-sm font-bold text-ink truncate">
                    {highlights.bestBracket}
                  </div>
                  <div className="num text-[11px] text-success font-semibold">
                    Beneficio: {formatCurrency(highlights.bestBracketProfit, true)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-rule bg-paper-2/50 p-3">
                <div className="w-10 h-10 rounded-xl bg-success-soft text-success flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-muted">Apuesta mediana / Win %</div>
                  <div className="num text-base font-bold text-ink">
                    {formatCurrency(highlights.medianStake)}{' '}
                    <span className="text-xs font-semibold text-accent-hi">
                      ({formatPct(summary.total.winPct, 1)} acierto)
                    </span>
                  </div>
                  <div className="num text-[11px] text-muted">
                    {summary.total.wins}W · {summary.total.losses}L · {summary.total.pending} pendientes
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bankroll by Sportsbook */}
          <Panel
            title="Bankroll por Sportsbook"
            subtitle="Saldo actual (Inicial + Profit − Risk pendiente)"
          >
            <div className="divide-y divide-paper-3">
              {bankroll.rows.map((r) => (
                <div
                  key={r.sportsbook}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-paper-2/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-accent-soft text-accent-hi border border-accent/20 flex items-center justify-center text-xs font-bold shrink-0"
                    >
                      {r.sportsbook.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{r.sportsbook}</div>
                      <div className="w-28 bg-paper-3 h-1.5 rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-accent rounded-full"
                          style={{ width: `${Math.max(0, Math.min(100, (r.pctTotal ?? 0) * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-sm font-bold text-ink">
                      {formatCurrency(r.currentBalance)}
                    </div>
                    <div className="num text-[11px] text-muted">
                      {formatPct(r.pctTotal, 1)}
                      {r.pendingRisk > 0 ? ` · ${formatCurrency(r.pendingRisk)} abierto` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* Bet Type Table */}
      <Panel
        title="Rendimiento por Bet Type"
        subtitle="Desglose completo de apuestas, Win %, Risk, Profit, ROI y CLV"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bj-row-divider bg-paper-2/60 text-xs text-muted">
                <th className="text-left font-semibold px-5 py-3">Bet Type</th>
                <th className="text-right font-semibold px-3 py-3">Bets</th>
                <th className="text-right font-semibold px-3 py-3">Win</th>
                <th className="text-right font-semibold px-3 py-3">Loss</th>
                <th className="text-right font-semibold px-3 py-3">Push</th>
                <th className="text-right font-semibold px-3 py-3">Pending</th>
                <th className="text-right font-semibold px-3 py-3">Win %</th>
                <th className="text-right font-semibold px-3 py-3">Risk</th>
                <th className="text-right font-semibold px-3 py-3">Profit</th>
                <th className="text-right font-semibold px-3 py-3">ROI</th>
                <th className="text-right font-semibold px-5 py-3">CLV</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((r) => (
                <tr key={r.label} className="bj-row-divider hover:bg-paper-2/50 transition-colors">
                  <td className="px-5 py-3 font-semibold text-ink">{r.label}</td>
                  <td className="px-3 py-3 text-right num text-ink-2">{r.totalBets}</td>
                  <td className="px-3 py-3 text-right num text-success font-medium">{r.wins}</td>
                  <td className="px-3 py-3 text-right num text-error font-medium">{r.losses}</td>
                  <td className="px-3 py-3 text-right num text-muted">{r.pushes}</td>
                  <td className="px-3 py-3 text-right num text-pending font-medium">{r.pending}</td>
                  <td className="px-3 py-3 text-right num text-ink-2">{formatPct(r.winPct, 1)}</td>
                  <td className="px-3 py-3 text-right num text-ink-2">{formatCurrency(r.risk)}</td>
                  <td className="px-3 py-3 text-right">
                    <SignedMoney value={r.profit} />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <SignedPct value={r.roi} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <SignedPct value={r.clv} decimals={2} />
                  </td>
                </tr>
              ))}
              <tr className="bg-paper-2 font-bold">
                <td className="px-5 py-3.5 text-ink">Total</td>
                <td className="px-3 py-3.5 text-right num text-ink">{summary.total.totalBets}</td>
                <td className="px-3 py-3.5 text-right num text-success">{summary.total.wins}</td>
                <td className="px-3 py-3.5 text-right num text-error">{summary.total.losses}</td>
                <td className="px-3 py-3.5 text-right num text-muted">{summary.total.pushes}</td>
                <td className="px-3 py-3.5 text-right num text-pending">{summary.total.pending}</td>
                <td className="px-3 py-3.5 text-right num text-ink">
                  {formatPct(summary.total.winPct, 1)}
                </td>
                <td className="px-3 py-3.5 text-right num text-ink">
                  {formatCurrency(summary.total.risk)}
                </td>
                <td className="px-3 py-3.5 text-right">
                  <SignedMoney value={summary.total.profit} />
                </td>
                <td className="px-3 py-3.5 text-right">
                  <SignedPct value={summary.total.roi} />
                </td>
                <td className="px-5 py-3.5 text-right">
                  <SignedPct value={summary.total.clv} decimals={2} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      {/* League Profit Matrix + Bar Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Panel
          title="Profit por Liga y Bet Type"
          subtitle="Comparativa 7D, 30D y All Time"
          className="xl:col-span-8"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bj-row-divider bg-paper-2/60 text-muted">
                  <th rowSpan={2} className="text-left font-semibold px-5 py-2.5 border-r border-rule">
                    League
                  </th>
                  <th colSpan={3} className="text-center font-semibold px-2 py-2 border-r border-rule">
                    Overall
                  </th>
                  <th colSpan={3} className="text-center font-semibold px-2 py-2 border-r border-rule">
                    Moneyline
                  </th>
                  <th colSpan={3} className="text-center font-semibold px-2 py-2 border-r border-rule">
                    Spread
                  </th>
                  <th colSpan={3} className="text-center font-semibold px-2 py-2">
                    Total
                  </th>
                </tr>
                <tr className="bj-row-divider bg-paper-2/60 text-muted">
                  {['Overall', 'ML', 'Spread', 'Total'].map((g, gi) => (
                    <FragmentHeaders key={g} last={gi === 3} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {leagueMatrix.rows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-6 py-8 text-center text-sm text-muted">
                      Sin apuestas registradas todavía.
                    </td>
                  </tr>
                ) : (
                  <>
                    {leagueMatrix.rows.map((r) => (
                      <tr key={r.league} className="bj-row-divider hover:bg-paper-2/50">
                        <td className="px-5 py-2.5 font-semibold text-ink border-r border-rule">
                          {r.league}
                        </td>
                        <ProfitTriplet data={r.overall} border />
                        <ProfitTriplet data={r.moneyline} border />
                        <ProfitTriplet data={r.spread} border />
                        <ProfitTriplet data={r.total} />
                      </tr>
                    ))}
                    <tr className="bg-paper-2 font-bold">
                      <td className="px-5 py-3 text-ink border-r border-rule">Total</td>
                      <ProfitTriplet data={leagueMatrix.total.overall} border />
                      <ProfitTriplet data={leagueMatrix.total.moneyline} border />
                      <ProfitTriplet data={leagueMatrix.total.spread} border />
                      <ProfitTriplet data={leagueMatrix.total.total} />
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Profit por liga (All Time)"
          subtitle="Comparativa visual por competición"
          className="xl:col-span-4"
        >
          <div className="p-5 h-64">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted">
                Sin datos para graficar.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                  <XAxis dataKey="league" tick={{ fontSize: 12, fill: 'var(--color-ink-2)', fontWeight: 600 }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(val: number) => [formatCurrency(val, true), 'Profit']}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Bar dataKey="profit" radius={[8, 8, 0, 0]}>
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.league}
                        fill={entry.profit >= 0 ? '#36b37e' : '#ff5630'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function FragmentHeaders({ last }: { last?: boolean }) {
  return (
    <>
      <th className="text-right font-normal px-2 py-1.5">7D</th>
      <th className="text-right font-normal px-2 py-1.5">30D</th>
      <th className={`text-right font-normal px-2 py-1.5 ${last ? '' : 'border-r border-rule'}`}>
        All
      </th>
    </>
  );
}

function ProfitTriplet({
  data,
  border,
}: {
  data: { d7: number; d30: number; all: number };
  border?: boolean;
}) {
  return (
    <>
      <td className="px-2 py-2.5 text-right">
        <SignedMoney value={data.d7} />
      </td>
      <td className="px-2 py-2.5 text-right">
        <SignedMoney value={data.d30} />
      </td>
      <td className={`px-2 py-2.5 text-right ${border ? 'border-r border-rule' : ''}`}>
        <SignedMoney value={data.all} />
      </td>
    </>
  );
}
