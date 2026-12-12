import { useMemo, useState } from 'react';
import type { ComputedBet, RefData, TimeFrame } from '../types/bet';
import { buildComparisonTable, type CompMetricCell } from '../lib/analytics';
import { FilterSelect, Panel, SignedMoney, SignedPct } from '../components/ui';

interface ComparisonViewProps {
  mode: 'team' | 'tag';
  bets: ComputedBet[];
  refData: RefData;
}

const TIME_FRAMES: { value: TimeFrame; label: string }[] = [
  { value: 'All_Time', label: 'Todo' },
  { value: 'Last_30_Days', label: '30 días' },
  { value: 'Last_7_Days', label: '7 días' },
];

export function ComparisonView({ mode, bets, refData }: ComparisonViewProps) {
  const [league, setLeague] = useState('*');
  const [timeFrame, setTimeFrame] = useState<TimeFrame>('All_Time');

  const rows = useMemo(
    () => buildComparisonTable(bets, mode, league, timeFrame),
    [bets, mode, league, timeFrame],
  );

  const bestRow = rows.reduce(
    (best, r) => (r.overall.profit > (best?.overall.profit ?? -Infinity) ? r : best),
    null as (typeof rows)[number] | null,
  );
  const worstRow = rows.reduce(
    (worst, r) => (r.overall.profit < (worst?.overall.profit ?? Infinity) ? r : worst),
    null as (typeof rows)[number] | null,
  );
  const totalBets = rows.reduce((s, r) => s + r.overall.bets, 0);

  const entityLabel = mode === 'team' ? 'Team' : 'Tag';
  const title =
    mode === 'team' ? 'Comparativa de equipos (Team_Comp)' : 'Comparativa de tags (Tag_Comp)';

  return (
    <div className="space-y-5">
      {/* KPI Header Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {mode === 'team' ? 'Equipos evaluados' : 'Tags evaluados'}
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">{rows.length}</div>
          <div className="text-[11px] text-muted mt-0.5">{totalBets} apuestas en total</div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Más rentable
          </div>
          <div className="font-display text-lg font-bold text-ink mt-1 truncate">
            {bestRow?.key ?? '-'}
          </div>
          <div className="text-xs mt-0.5">
            {bestRow ? <SignedMoney value={bestRow.overall.profit} /> : '-'}
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Mayor pérdida
          </div>
          <div className="font-display text-lg font-bold text-ink mt-1 truncate">
            {worstRow && worstRow.overall.profit < 0 ? worstRow.key : '-'}
          </div>
          <div className="text-xs mt-0.5">
            {worstRow && worstRow.overall.profit < 0 ? (
              <SignedMoney value={worstRow.overall.profit} />
            ) : (
              <span className="text-muted">Sin pérdidas</span>
            )}
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Rentables
          </div>
          <div className="num text-2xl font-bold text-success mt-1">
            {rows.filter((r) => r.overall.profit > 0).length}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            de {rows.length} con profit positivo
          </div>
        </div>
      </div>

      {/* Filter Bar Card */}
      <div className="bj-card p-4 flex flex-wrap items-center justify-between gap-3">
        <FilterSelect
          label="Liga"
          value={league}
          onChange={setLeague}
          options={[
            { value: '*', label: 'Todas (*)' },
            ...refData.leagues.map((l) => ({ value: l, label: l })),
          ]}
        />
        <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
          {TIME_FRAMES.map((tf) => (
            <button
              key={tf.value}
              type="button"
              onClick={() => setTimeFrame(tf.value)}
              className={`px-3 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                timeFrame === tf.value ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      <Panel
        title={title}
        subtitle="Desglose Overall, Moneyline, Spread, Totals y Prop (Bets, Profit, ROI y CLV)"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse whitespace-nowrap">
            <thead>
              <tr className="bj-row-divider bg-paper-2/60 text-muted">
                <th rowSpan={2} className="text-left font-semibold px-5 py-2.5 border-r border-rule">
                  {entityLabel}
                </th>
                <th colSpan={4} className="text-center font-semibold px-2 py-2 border-r border-rule">
                  Overall
                </th>
                <th colSpan={4} className="text-center font-semibold px-2 py-2 border-r border-rule">
                  Moneyline
                </th>
                <th colSpan={4} className="text-center font-semibold px-2 py-2 border-r border-rule">
                  Spread
                </th>
                <th colSpan={4} className="text-center font-semibold px-2 py-2 border-r border-rule">
                  Totals
                </th>
                <th colSpan={4} className="text-center font-semibold px-2 py-2">
                  Prop
                </th>
              </tr>
              <tr className="bj-row-divider bg-paper-2/40 text-muted">
                {[0, 1, 2, 3, 4].map((i) => (
                  <SubHeaders key={i} border={i < 4} />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={21} className="px-6 py-8 text-center text-sm text-muted">
                    No hay apuestas con {mode === 'team' ? 'equipos' : 'tags'} en este filtro.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.key}
                    className="bj-row-divider hover:bg-paper-2/50 transition-colors"
                  >
                    <td className="px-5 py-2.5 font-semibold text-ink border-r border-rule">
                      {r.key}
                    </td>
                    <CellQuad cell={r.overall} border />
                    <CellQuad cell={r.moneyline} border />
                    <CellQuad cell={r.spread} border />
                    <CellQuad cell={r.totals} border />
                    <CellQuad cell={r.prop} />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function SubHeaders({ border }: { border?: boolean }) {
  return (
    <>
      <th className="text-right font-normal px-2 py-1.5">Bets</th>
      <th className="text-right font-normal px-2 py-1.5">Profit</th>
      <th className="text-right font-normal px-2 py-1.5">ROI</th>
      <th
        className={`text-right font-normal px-2 py-1.5 ${border ? 'border-r border-rule' : ''}`}
      >
        CLV
      </th>
    </>
  );
}

function CellQuad({ cell, border }: { cell: CompMetricCell; border?: boolean }) {
  const bdr = border ? 'border-r border-rule' : '';
  if (cell.bets === 0) {
    return (
      <>
        <td className="px-2 py-2.5 text-right num text-faint">0</td>
        <td className="px-2 py-2.5 text-right num text-faint">-</td>
        <td className="px-2 py-2.5 text-right num text-faint">-</td>
        <td className={`px-2 py-2.5 text-right num text-faint ${bdr}`}>-</td>
      </>
    );
  }
  return (
    <>
      <td className="px-2 py-2.5 text-right num text-ink-2">{cell.bets}</td>
      <td className="px-2 py-2.5 text-right">
        <SignedMoney value={cell.profit} />
      </td>
      <td className="px-2 py-2.5 text-right">
        <SignedPct value={cell.roi} />
      </td>
      <td className={`px-2 py-2.5 text-right ${bdr}`}>
        <SignedPct value={cell.clv} />
      </td>
    </>
  );
}
