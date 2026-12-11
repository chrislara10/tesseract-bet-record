import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedBet, MetricKey, RefData } from '../types/bet';
import { buildLeagueTrend } from '../lib/analytics';
import { DUSK_TOOLTIP_STYLE, FilterSelect, Panel } from '../components/ui';

interface LeagueTrendedViewProps {
  bets: ComputedBet[];
  refData: RefData;
}

const METRICS: { value: MetricKey; label: string }[] = [
  { value: 'Profit', label: 'Profit ($)' },
  { value: 'Risk', label: 'Risk ($)' },
  { value: 'ROI', label: 'ROI (%)' },
  { value: 'CLV', label: 'CLV (%)' },
];

export function LeagueTrendedView({ bets, refData }: LeagueTrendedViewProps) {
  const [league, setLeague] = useState('*');
  const [team, setTeam] = useState('*');
  const [metric, setMetric] = useState<MetricKey>('Profit');
  const [daysCount, setDaysCount] = useState(30);
  const [weeksCount, setWeeksCount] = useState(12);

  const teamOptions = useMemo(() => {
    const active = Array.from(
      new Set(
        bets
          .filter((b) => league === '*' || b.league === league)
          .map((b) => b.team)
          .filter(Boolean),
      ),
    ).sort();
    return [{ value: '*', label: 'Todos (*)' }, ...active.map((t) => ({ value: t, label: t }))];
  }, [bets, league]);

  const dailyData = useMemo(
    () => buildLeagueTrend(bets, league, team, metric, 'Days', daysCount),
    [bets, league, team, metric, daysCount],
  );
  const weeklyData = useMemo(
    () => buildLeagueTrend(bets, league, team, metric, 'Weeks', weeksCount),
    [bets, league, team, metric, weeksCount],
  );

  const isPct = metric === 'ROI' || metric === 'CLV';
  const formatVal = (v: number) => (isPct ? `${v.toFixed(1)}%` : `$${v.toFixed(2)}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-rule">
        <FilterSelect
          label="Liga"
          value={league}
          onChange={(v) => {
            setLeague(v);
            setTeam('*');
          }}
          options={[
            { value: '*', label: 'Todas (*)' },
            ...refData.leagues.map((l) => ({ value: l, label: l })),
          ]}
        />
        <FilterSelect label="Team" value={team} onChange={setTeam} options={teamOptions} />
        <FilterSelect
          label="Métrica"
          value={metric}
          onChange={(v) => setMetric(v as MetricKey)}
          options={METRICS}
        />
        <label className="inline-flex items-center gap-2 text-sm text-muted">
          <span>Días</span>
          <input
            type="number"
            min={5}
            max={365}
            value={daysCount}
            onChange={(e) => setDaysCount(Math.max(1, Number(e.target.value) || 30))}
            className="dusk-input num w-16"
          />
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-muted">
          <span>Semanas</span>
          <input
            type="number"
            min={2}
            max={52}
            value={weeksCount}
            onChange={(e) => setWeeksCount(Math.max(1, Number(e.target.value) || 12))}
            className="dusk-input num w-16"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel
          title={`${metric}, últimos ${daysCount} días`}
          subtitle={`Liga: ${league}, equipo: ${team}`}
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={formatVal} />
                <Tooltip
                  formatter={(v: number) => [formatVal(v), metric]}
                  contentStyle={DUSK_TOOLTIP_STYLE}
                />
                <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                  {dailyData.map((d) => (
                    <Cell
                      key={d.label}
                      fill={
                        metric === 'Risk'
                          ? 'var(--color-accent)'
                          : d.value >= 0
                            ? 'var(--color-accent)'
                            : 'var(--color-accent-2)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title={`${metric}, últimas ${weeksCount} semanas`}
          subtitle={`Liga: ${league}, equipo: ${team}`}
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--color-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={formatVal} />
                <Tooltip
                  formatter={(v: number) => [formatVal(v), metric]}
                  contentStyle={DUSK_TOOLTIP_STYLE}
                />
                <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                  {weeklyData.map((d) => (
                    <Cell
                      key={d.label}
                      fill={
                        metric === 'Risk'
                          ? 'var(--color-accent)'
                          : d.value >= 0
                            ? 'var(--color-accent)'
                            : 'var(--color-accent-2)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </div>
  );
}
