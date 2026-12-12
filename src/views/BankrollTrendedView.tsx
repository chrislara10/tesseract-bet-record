import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedBet, RefData, TrendGranularity } from '../types/bet';
import { buildBankrollTrend } from '../lib/analytics';
import { formatCurrency } from '../lib/betMath';
import {
  CHART_COLORS,
  Panel,
  SignedMoney,
  SignedPct,
  TOOLTIP_STYLE,
} from '../components/ui';

interface BankrollTrendedViewProps {
  bets: ComputedBet[];
  refData: RefData;
}

export function BankrollTrendedView({ bets, refData }: BankrollTrendedViewProps) {
  const [granularity, setGranularity] = useState<TrendGranularity>('Days');
  const [count, setCount] = useState(30);
  const [selectedBooks, setSelectedBooks] = useState<string[]>(() =>
    refData.sportsbooks.map((s) => s.name),
  );

  const activeBooks = useMemo(() => {
    const valid = selectedBooks.filter((b) => refData.sportsbooks.some((s) => s.name === b));
    return valid.length > 0 ? valid : refData.sportsbooks.map((s) => s.name);
  }, [selectedBooks, refData.sportsbooks]);

  const trend = useMemo(
    () => buildBankrollTrend(bets, refData, granularity, count, activeBooks),
    [bets, refData, granularity, count, activeBooks],
  );

  const stackedData = useMemo(
    () =>
      trend.map((p) => ({
        date: p.date,
        ...p.bySportsbook,
      })),
    [trend],
  );

  const latest = trend[trend.length - 1];
  const first = trend[0];
  const periodChange =
    latest && first ? latest.bankroll - first.bankroll : 0;
  const peakBankroll = trend.reduce((max, p) => Math.max(max, p.bankroll), 0);
  const periodPctChange =
    first && first.bankroll > 0 ? periodChange / first.bankroll : null;

  function toggleBook(name: string) {
    setSelectedBooks((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((x) => x !== name) : prev;
      }
      return [...prev, name];
    });
  }

  return (
    <div className="space-y-5">
      {/* KPI Header Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Bankroll actual
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">
            {formatCurrency(latest?.bankroll ?? 0)}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {activeBooks.length} de {refData.sportsbooks.length} casas activas
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Cambio en periodo
          </div>
          <div className="text-2xl mt-1">
            <SignedMoney value={periodChange} />
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {granularity === 'Days' ? `Últimos ${count} días` : `Últimas ${count} semanas`}
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Variación %
          </div>
          <div className="text-2xl mt-1">
            <SignedPct value={periodPctChange} />
          </div>
          <div className="text-[11px] text-muted mt-0.5">Sobre saldo inicial del periodo</div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Máximo del periodo
          </div>
          <div className="num text-2xl font-bold text-accent mt-1">
            {formatCurrency(peakBankroll)}
          </div>
          <div className="text-[11px] text-muted mt-0.5">Pico alcanzado</div>
        </div>
      </div>

      {/* Filter Bar Card */}
      <div className="bj-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
            {(['Days', 'Weeks'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGranularity(g);
                  setCount(g === 'Days' ? 30 : 12);
                }}
                className={`px-3 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                  granularity === g ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                {g === 'Days' ? 'Días' : 'Semanas'}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-muted">
            <span>Ventana</span>
            <input
              type="number"
              min={3}
              max={365}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
              className="bj-input num w-20 text-center"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-muted mr-1">Sportsbooks:</span>
          {refData.sportsbooks.map((sb) => {
            const on = activeBooks.includes(sb.name);
            return (
              <button
                key={sb.name}
                type="button"
                data-active={on}
                onClick={() => toggleBook(sb.name)}
                className="bj-chip"
              >
                {sb.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Panel
          title="Evolución del Bankroll Total"
          subtitle={`${granularity === 'Days' ? `Últimos ${count} días` : `Últimas ${count} semanas`} · casas seleccionadas`}
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(v: number) => `$${v}`}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number) => [formatCurrency(v), 'Bankroll']}
                />
                <Line
                  type="monotone"
                  dataKey="bankroll"
                  stroke="var(--color-accent)"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: 'var(--color-accent)' }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Bankroll por Sportsbook"
          subtitle="Desglose acumulado por casa de apuestas"
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stackedData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(v: number) => `$${v}`}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number, name: string) => [formatCurrency(v), name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {activeBooks.map((sb, i) => (
                  <Area
                    key={sb}
                    type="monotone"
                    dataKey={sb}
                    stackId="1"
                    stroke={CHART_COLORS[i % CHART_COLORS.length]}
                    fill={CHART_COLORS[i % CHART_COLORS.length]}
                    fillOpacity={0.28}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Period Breakdown Table */}
      <Panel
        title="Detalle por periodo"
        subtitle="Saldo acumulado, cambio en dólares y variación porcentual por intervalo"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse whitespace-nowrap">
            <thead>
              <tr className="bj-row-divider bg-paper-2/60 text-muted">
                <th className="text-left font-semibold px-5 py-3">Fecha</th>
                <th className="text-right font-semibold px-3 py-3">Cambio ($)</th>
                <th className="text-right font-semibold px-3 py-3">Cambio (%)</th>
                <th className="text-right font-semibold px-5 py-3">Bankroll Total</th>
              </tr>
            </thead>
            <tbody>
              {[...trend].reverse().map((row) => (
                <tr key={row.date} className="bj-row-divider hover:bg-paper-2/50 transition-colors">
                  <td className="px-5 py-2.5 num font-medium text-ink">{row.date}</td>
                  <td className="px-3 py-2.5 text-right">
                    <SignedMoney value={row.dollarChange} />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <SignedPct value={row.pctChange} />
                  </td>
                  <td className="px-5 py-2.5 num text-right font-bold text-ink">
                    {formatCurrency(row.bankroll)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
