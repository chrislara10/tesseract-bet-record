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
  { value: 'All_Time', label: 'All Time' },
  { value: 'Last_30_Days', label: 'Últimos 30 días' },
  { value: 'Last_7_Days', label: 'Últimos 7 días' },
];

export function ComparisonView({ mode, bets, refData }: ComparisonViewProps) {
  const [league, setLeague] = useState('*');
  const [timeFrame, setTimeFrame] = useState<TimeFrame>('All_Time');

  const rows = useMemo(
    () => buildComparisonTable(bets, mode, league, timeFrame),
    [bets, mode, league, timeFrame],
  );

  const entityLabel = mode === 'team' ? 'Team' : 'Tag';
  const title =
    mode === 'team' ? 'Comparativa de equipos (Team_Comp)' : 'Comparativa de tags (Tag_Comp)';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-rule">
        <FilterSelect
          label="Liga"
          value={league}
          onChange={setLeague}
          options={[
            { value: '*', label: 'Todas (*)' },
            ...refData.leagues.map((l) => ({ value: l, label: l })),
          ]}
        />
        <FilterSelect
          label="Periodo"
          value={timeFrame}
          onChange={(v) => setTimeFrame(v as TimeFrame)}
          options={TIME_FRAMES}
        />
      </div>

      <Panel
        title={title}
        subtitle="Desglose Overall, Moneyline, Spread, Totals y Prop (Bets, Profit, ROI y CLV)"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse whitespace-nowrap">
            <thead>
              <tr className="dusk-row-divider text-muted">
                <th rowSpan={2} className="text-left font-medium px-5 py-2.5 border-r border-rule">
                  {entityLabel}
                </th>
                <th colSpan={4} className="text-center font-medium px-2 py-2 border-r border-rule">
                  Overall
                </th>
                <th colSpan={4} className="text-center font-medium px-2 py-2 border-r border-rule">
                  Moneyline
                </th>
                <th colSpan={4} className="text-center font-medium px-2 py-2 border-r border-rule">
                  Spread
                </th>
                <th colSpan={4} className="text-center font-medium px-2 py-2 border-r border-rule">
                  Totals
                </th>
                <th colSpan={4} className="text-center font-medium px-2 py-2">
                  Prop
                </th>
              </tr>
              <tr className="dusk-row-divider text-muted">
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
                    className="dusk-row-divider hover:bg-paper-3/40 transition-colors"
                  >
                    <td className="px-5 py-2.5 font-medium text-ink border-r border-rule">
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
      <th className={`text-right font-normal px-2 py-1.5 ${border ? 'border-r border-rule' : ''}`}>
        CLV
      </th>
    </>
  );
}

function CellQuad({ cell, border }: { cell: CompMetricCell; border?: boolean }) {
  return (
    <>
      <td className="px-2 py-2.5 text-right num text-muted">{cell.bets}</td>
      <td className="px-2 py-2.5 text-right">
        {cell.bets > 0 ? <SignedMoney value={cell.profit} /> : <span className="num text-muted">-</span>}
      </td>
      <td className="px-2 py-2.5 text-right">
        <SignedPct value={cell.roi} />
      </td>
      <td className={`px-2 py-2.5 text-right ${border ? 'border-r border-rule' : ''}`}>
        <SignedPct value={cell.clv} decimals={2} />
      </td>
    </>
  );
}
