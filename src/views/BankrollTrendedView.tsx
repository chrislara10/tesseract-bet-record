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
  DUSK_TOOLTIP_STYLE,
  FilterSelect,
  Panel,
  SignedMoney,
  SignedPct,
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

  function toggleBook(name: string) {
    setSelectedBooks((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((x) => x !== name) : prev;
      }
      return [...prev, name];
    });
  }

  return (
    <div className="space-y-6">
      {/* Inline Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-rule">
        <div className="flex flex-wrap items-center gap-4">
          <FilterSelect
            label="Granularidad"
            value={granularity}
            onChange={(v) => {
              const g = v as TrendGranularity;
              setGranularity(g);
              setCount(g === 'Days' ? 30 : 12);
            }}
            options={[
              { value: 'Days', label: 'Últimos X días' },
              { value: 'Weeks', label: 'Últimas X semanas' },
            ]}
          />
          <label className="inline-flex items-center gap-2 text-sm text-muted">
            <span>Cantidad</span>
            <input
              type="number"
              min={3}
              max={365}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
              className="dusk-input num w-20"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Sportsbooks:</span>
          {refData.sportsbooks.map((sb) => {
            const on = activeBooks.includes(sb.name);
            return (
              <button
                key={sb.name}
                type="button"
                data-active={on}
                onClick={() => toggleBook(sb.name)}
                className="dusk-chip"
              >
                {sb.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel
          title="Evolución del Bankroll Total"
          subtitle={`${granularity === 'Days' ? `Últimos ${count} días` : `Últimas ${count} semanas`} (sportsbooks seleccionados)`}
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(v) => `$${v}`}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  formatter={(val: number) => [formatCurrency(val), 'Bankroll']}
                  contentStyle={DUSK_TOOLTIP_STYLE}
                />
                <Line
                  type="monotone"
                  dataKey="bankroll"
                  stroke="var(--color-accent)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: 'var(--color-accent)', stroke: 'var(--color-ink)', strokeWidth: 1.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Distribución por Sportsbook"
          subtitle="Saldo acumulado por casa de apuestas"
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stackedData} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(val: number, name: string) => [formatCurrency(val), name]}
                  contentStyle={DUSK_TOOLTIP_STYLE}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--color-ink-2)' }} />
                {activeBooks.map((book, idx) => (
                  <Area
                    key={book}
                    type="monotone"
                    dataKey={book}
                    stackId="1"
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    fill={CHART_COLORS[idx % CHART_COLORS.length]}
                    fillOpacity={0.18}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Table matching Bankroll_Trended sheet */}
      <Panel title="Detalle de variación del Bankroll">
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-paper-2 dusk-row-divider text-muted">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Fecha</th>
                <th className="text-right font-medium px-3 py-2.5">Bankroll</th>
                <th className="text-right font-medium px-3 py-2.5">Bankroll $ Chg</th>
                <th className="text-right font-medium px-3 py-2.5">Bankroll % Chg</th>
                {activeBooks.map((sb) => (
                  <th key={sb} className="text-right font-medium px-3 py-2.5">
                    {sb}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...trend].reverse().map((p) => (
                <tr key={p.date} className="dusk-row-divider hover:bg-paper-3/30 transition-colors">
                  <td className="px-5 py-2.5 num text-ink-2">{p.date}</td>
                  <td className="px-3 py-2.5 text-right num font-medium text-ink">
                    {formatCurrency(p.bankroll)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <SignedMoney value={p.dollarChange} />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <SignedPct value={p.pctChange} decimals={2} />
                  </td>
                  {activeBooks.map((sb) => (
                    <td key={sb} className="px-3 py-2.5 text-right num text-muted">
                      {formatCurrency(p.bySportsbook[sb])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
