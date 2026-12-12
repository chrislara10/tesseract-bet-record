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
import { FilterSelect, Panel, TOOLTIP_STYLE } from '../components/ui';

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

  const activeDaily = dailyData.filter((d) => d.value !== 0);
  const bestDay = activeDaily.reduce(
    (best, cur) => (cur.value > (best?.value ?? -Infinity) ? cur : best),
    null as (typeof dailyData)[number] | null,
  );
  const worstDay = activeDaily.reduce(
    (worst, cur) => (cur.value < (worst?.value ?? Infinity) ? cur : worst),
    null as (typeof dailyData)[number] | null,
  );
  const positiveDays = activeDaily.filter((d) => d.value > 0).length;

  return (
    <div className="space-y-5">
      {/* KPI Header Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Filtro activo
          </div>
          <div className="font-display text-xl font-bold text-ink mt-1 truncate">
            {league === '*' ? 'Todas las ligas' : league}
          </div>
          <div className="text-[11px] text-muted mt-0.5 truncate">
            {team === '*' ? 'Todos los equipos' : team}
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Días activos ({daysCount}d)
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">{activeDaily.length}</div>
          <div className="text-[11px] text-success font-medium mt-0.5">
            {positiveDays} positivos
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Mejor día ({metric})
          </div>
          <div className="num text-2xl font-bold text-success mt-1">
            {bestDay ? formatVal(bestDay.value) : '-'}
          </div>
          <div className="num text-[11px] text-muted mt-0.5">{bestDay?.label ?? '-'}</div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Peor día ({metric})
          </div>
          <div className="num text-2xl font-bold text-error mt-1">
            {worstDay ? formatVal(worstDay.value) : '-'}
          </div>
          <div className="num text-[11px] text-muted mt-0.5">{worstDay?.label ?? '-'}</div>
        </div>
      </div>

      {/* Filter Bar Card */}
      <div className="bj-card p-4 flex flex-wrap items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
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
          <FilterSelect label="Equipo" value={team} onChange={setTeam} options={teamOptions} />

          <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
            {METRICS.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMetric(m.value)}
                className={`px-2.5 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                  metric === m.value ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                {m.value}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
            <span>Días</span>
            <input
              type="number"
              min={5}
              max={365}
              value={daysCount}
              onChange={(e) => setDaysCount(Math.max(1, Number(e.target.value) || 30))}
              className="bj-input num w-16 text-center"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
            <span>Semanas</span>
            <input
              type="number"
              min={2}
              max={52}
              value={weeksCount}
              onChange={(e) => setWeeksCount(Math.max(1, Number(e.target.value) || 12))}
              className="bj-input num w-16 text-center"
            />
          </label>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Panel
          title={`${metric} · últimos ${daysCount} días`}
          subtitle={`Liga: ${league === '*' ? 'Todas' : league} · Equipo: ${team === '*' ? 'Todos' : team}`}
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
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={formatVal}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number) => [formatVal(v), metric]}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {dailyData.map((d) => (
                    <Cell
                      key={d.label}
                      fill={
                        metric === 'Risk'
                          ? 'var(--color-accent)'
                          : d.value >= 0
                            ? 'var(--color-success)'
                            : 'var(--color-error)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title={`${metric} · últimas ${weeksCount} semanas`}
          subtitle="Agrupado por semana ISO (lunes a domingo)"
        >
          <div className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={formatVal}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number) => [formatVal(v), metric]}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {weeklyData.map((d) => (
                    <Cell
                      key={d.label}
                      fill={
                        metric === 'Risk'
                          ? 'var(--color-accent)'
                          : d.value >= 0
                            ? 'var(--color-success)'
                            : 'var(--color-error)'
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
