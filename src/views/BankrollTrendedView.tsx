import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Gift, Plus, Trash2 } from 'lucide-react';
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
import type {
  BankrollTransaction,
  ComputedBet,
  RefData,
  TransactionType,
  TrendGranularity,
} from '../types/bet';
import { buildBankrollBySportsbook, buildBankrollTrend } from '../lib/analytics';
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
  transactions?: BankrollTransaction[];
  onAddTransaction?: (tx: Omit<BankrollTransaction, 'id' | 'bankrollId'>) => boolean;
  onDeleteTransaction?: (id: string) => void;
}

const TX_META: Record<
  TransactionType,
  { label: string; sign: string; colorClass: string; badgeClass: string }
> = {
  deposit: {
    label: 'Depósito',
    sign: '+',
    colorClass: 'text-success',
    badgeClass: 'bg-success-soft text-success border-success/30',
  },
  withdrawal: {
    label: 'Retiro',
    sign: '-',
    colorClass: 'text-error',
    badgeClass: 'bg-error-soft text-error border-error/30',
  },
  bonus: {
    label: 'Bono',
    sign: '+',
    colorClass: 'text-accent-hi',
    badgeClass: 'bg-accent-soft text-accent-hi border-accent/35',
  },
};

export function BankrollTrendedView({
  bets,
  refData,
  transactions = [],
  onAddTransaction,
  onDeleteTransaction,
}: BankrollTrendedViewProps) {
  const [granularity, setGranularity] = useState<TrendGranularity>('Days');
  const [count, setCount] = useState(30);
  const [selectedBooks, setSelectedBooks] = useState<string[]>(() =>
    refData.sportsbooks.map((s) => s.name),
  );

  // Auto-select any newly added sportsbook (e.g. after scanning a ticket from a new house)
  useEffect(() => {
    const names = refData.sportsbooks.map((s) => s.name);
    setSelectedBooks((prev) => {
      const missing = names.filter((n) => !prev.includes(n));
      return missing.length > 0 ? [...prev, ...missing] : prev;
    });
  }, [refData.sportsbooks]);

  // Cashflow form state
  const [txType, setTxType] = useState<TransactionType>('deposit');
  const [txBook, setTxBook] = useState<string>(
    () => refData.preferredSportsbook || refData.sportsbooks[0]?.name || '',
  );
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txNote, setTxNote] = useState('');

  const activeBooks = useMemo(() => {
    const valid = selectedBooks.filter((b) => refData.sportsbooks.some((s) => s.name === b));
    return valid.length > 0 ? valid : refData.sportsbooks.map((s) => s.name);
  }, [selectedBooks, refData.sportsbooks]);

  const summary = useMemo(
    () => buildBankrollBySportsbook(bets, refData, transactions),
    [bets, refData, transactions],
  );

  const trend = useMemo(
    () => buildBankrollTrend(bets, refData, granularity, count, activeBooks, transactions),
    [bets, refData, granularity, count, activeBooks, transactions],
  );

  const sortedTxs = useMemo(
    () => [...transactions].sort((a, b) => b.date.localeCompare(a.date)),
    [transactions],
  );

  function handleTxSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(txAmount);
    const book = txBook || refData.sportsbooks[0]?.name || '';
    if (!book || !Number.isFinite(amount) || amount <= 0) return;
    const accepted = onAddTransaction?.({
      date: txDate || new Date().toISOString().slice(0, 10),
      sportsbook: book,
      type: txType,
      amount: Number(amount.toFixed(2)),
      ...(txNote.trim() ? { note: txNote.trim() } : {}),
    });
    if (!accepted) return;
    setTxAmount('');
    setTxNote('');
  }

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

      {/* Movimientos de Caja (Depósitos, Retiros y Bonos) */}
      <Panel
        title="Movimientos de Caja (Depósitos · Retiros · Bonos)"
        subtitle="Actualiza tu saldo real en cada casa sin distorsionar tu Profit ni tu ROI de apuestas"
        action={
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="px-2.5 py-1 rounded-pill bg-success-soft text-success num">
              Depósitos: +{formatCurrency(summary.totalDeposits)}
            </span>
            <span className="px-2.5 py-1 rounded-pill bg-error-soft text-error num">
              Retiros: -{formatCurrency(summary.totalWithdrawals)}
            </span>
            <span className="px-2.5 py-1 rounded-pill bg-accent-soft text-accent-hi num">
              Bonos: +{formatCurrency(summary.totalBonuses)}
            </span>
          </div>
        }
      >
        <div className="p-5 space-y-4">
          {onAddTransaction && (
            <form onSubmit={handleTxSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] font-semibold text-muted">Tipo</label>
                <div className="grid grid-cols-3 bg-paper-2 p-1 rounded-xl border border-rule">
                  {(
                    [
                      { id: 'deposit', label: 'Depósito', Icon: ArrowDownLeft },
                      { id: 'withdrawal', label: 'Retiro', Icon: ArrowUpRight },
                      { id: 'bonus', label: 'Bono', Icon: Gift },
                    ] as const
                  ).map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTxType(id)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        txType === id
                          ? id === 'withdrawal'
                            ? 'bg-error text-white'
                            : id === 'bonus'
                              ? 'bg-accent text-white'
                              : 'bg-success text-white'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-muted">Casa</label>
                <select
                  value={txBook || refData.sportsbooks[0]?.name || ''}
                  onChange={(e) => setTxBook(e.target.value)}
                  className="bj-input w-full text-xs font-semibold"
                >
                  {refData.sportsbooks.map((sb) => (
                    <option key={sb.name} value={sb.name}>
                      {sb.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-muted">Monto ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="500.00"
                  className="bj-input num w-full text-right font-bold"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-muted">Fecha</label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="bj-input num w-full text-xs"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-muted">Nota (opcional)</label>
                <input
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="SPEI, bono bienvenida..."
                  maxLength={80}
                  className="bj-input w-full text-xs"
                />
              </div>

              <div className="md:col-span-1">
                <button
                  type="submit"
                  aria-label="Registrar movimiento"
                  className="bj-btn-primary w-full px-3"
                  title="Registrar movimiento"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="md:hidden">Registrar</span>
                </button>
              </div>
            </form>
          )}

          {sortedTxs.length === 0 ? (
            <div className="rounded-xl bg-paper-2/50 border border-rule px-4 py-3 text-xs text-muted">
              Aún no registras depósitos, retiros ni bonos en este bankroll. Cuando recargues o retires dinero de tu casa, regístralo aquí para mantener tu saldo exacto.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bj-row-divider text-muted">
                    <th className="text-left font-semibold py-2 px-2">Fecha</th>
                    <th className="text-left font-semibold py-2 px-2">Tipo</th>
                    <th className="text-left font-semibold py-2 px-2">Casa</th>
                    <th className="text-left font-semibold py-2 px-2">Nota</th>
                    <th className="text-right font-semibold py-2 px-2">Monto</th>
                    {onDeleteTransaction && <th className="w-8" />}
                  </tr>
                </thead>
                <tbody>
                  {sortedTxs.map((tx) => {
                    const meta = TX_META[tx.type];
                    return (
                      <tr key={tx.id} className="bj-row-divider">
                        <td className="py-2 px-2 num text-muted">{tx.date}</td>
                        <td className="py-2 px-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-pill border text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-semibold text-ink">{tx.sportsbook}</td>
                        <td className="py-2 px-2 text-muted">{tx.note || '—'}</td>
                        <td className={`py-2 px-2 text-right num font-bold ${meta.colorClass}`}>
                          {meta.sign}
                          {formatCurrency(tx.amount)}
                        </td>
                        {onDeleteTransaction && (
                          <td className="py-2 px-1 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx.id)}
                              className="p-1 rounded-lg text-muted hover:text-error hover:bg-error-soft/60 cursor-pointer"
                              title="Eliminar movimiento"
                              aria-label="Eliminar movimiento"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>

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
        subtitle="Saldo acumulado, cambio en monto y variación porcentual por intervalo"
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
