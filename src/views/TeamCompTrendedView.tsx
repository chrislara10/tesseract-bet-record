import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedBet, MetricKey, RefData, TrendGranularity } from '../types/bet';
import { buildTeamCompTrended } from '../lib/analytics';
import { CHART_COLORS, DUSK_TOOLTIP_STYLE, FilterSelect, Panel } from '../components/ui';

interface TeamCompTrendedViewProps {
  bets: ComputedBet[];
  refData: RefData;
}

export function TeamCompTrendedView({ bets, refData }: TeamCompTrendedViewProps) {
  const [league, setLeague] = useState('NBA');
  const [betType, setBetType] = useState('*');
  const [tag, setTag] = useState('*');
  const [granularity, setGranularity] = useState<TrendGranularity>('Weeks');
  const [count, setCount] = useState(12);
  const [metric, setMetric] = useState<MetricKey>('Profit');

  const availableTeams = useMemo(() => {
    return Array.from(
      new Set(
        bets
          .filter((b) => league === '*' || b.league === league)
          .map((b) => b.team)
          .filter(Boolean),
      ),
    ).sort();
  }, [bets, league]);

  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);

  const activeTeams = useMemo(() => {
    const valid = selectedTeams.filter((t) => availableTeams.includes(t));
    if (valid.length > 0) return valid;
    return availableTeams.slice(0, 5);
  }, [selectedTeams, availableTeams]);

  const data = useMemo(
    () => buildTeamCompTrended(bets, league, betType, tag, activeTeams, metric, granularity, count),
    [bets, league, betType, tag, activeTeams, metric, granularity, count],
  );

  function toggleTeam(team: string) {
    setSelectedTeams(() => {
      const current = activeTeams;
      if (current.includes(team)) {
        return current.length > 1 ? current.filter((x) => x !== team) : current;
      }
      return [...current, team].slice(0, 8);
    });
  }

  const isPct = metric === 'ROI' || metric === 'CLV';
  const formatVal = (v: number) => (isPct ? `${v.toFixed(1)}%` : `$${v.toFixed(2)}`);

  return (
    <div className="space-y-6">
      <div className="space-y-4 pb-4 border-b border-rule">
        <div className="flex flex-wrap items-center gap-4">
          <FilterSelect
            label="Liga"
            value={league}
            onChange={(v) => {
              setLeague(v);
              setSelectedTeams([]);
            }}
            options={[
              { value: '*', label: 'Todas (*)' },
              ...refData.leagues.map((l) => ({ value: l, label: l })),
            ]}
          />
          <FilterSelect
            label="Bet Type"
            value={betType}
            onChange={setBetType}
            options={[
              { value: '*', label: 'Todos (*)' },
              ...refData.betTypes.map((bt) => ({ value: bt, label: bt })),
            ]}
          />
          <FilterSelect
            label="Tag"
            value={tag}
            onChange={setTag}
            options={[
              { value: '*', label: 'Todos (*)' },
              ...refData.tags.map((t) => ({ value: t, label: t })),
            ]}
          />
          <FilterSelect
            label="Métrica"
            value={metric}
            onChange={(v) => setMetric(v as MetricKey)}
            options={[
              { value: 'Profit', label: 'Profit ($)' },
              { value: 'Risk', label: 'Risk ($)' },
              { value: 'ROI', label: 'ROI (%)' },
              { value: 'CLV', label: 'CLV (%)' },
            ]}
          />
          <FilterSelect
            label="Periodo"
            value={granularity}
            onChange={(v) => setGranularity(v as TrendGranularity)}
            options={[
              { value: 'Days', label: 'Días' },
              { value: 'Weeks', label: 'Semanas' },
            ]}
          />
          <label className="inline-flex items-center gap-2 text-sm text-muted">
            <span>Last X</span>
            <input
              type="number"
              min={3}
              max={120}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 12))}
              className="dusk-input num w-16"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Equipos a comparar (máx. 8):</span>
          {availableTeams.length === 0 ? (
            <span className="text-xs text-muted">Sin equipos en esta liga.</span>
          ) : (
            availableTeams.map((tm) => {
              const on = activeTeams.includes(tm);
              return (
                <button
                  key={tm}
                  type="button"
                  data-active={on}
                  onClick={() => toggleTeam(tm)}
                  className="dusk-chip"
                >
                  {tm}
                </button>
              );
            })
          )}
        </div>
      </div>

      <Panel
        title={`Comparativa temporal por equipo (${metric})`}
        subtitle="Equivalente interactivo de Team_Comp_Trended"
      >
        <div className="p-5 h-80">
          {activeTeams.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted">
              Selecciona al menos un equipo para graficar.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--color-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--color-muted)' }} tickFormatter={formatVal} />
                <Tooltip
                  formatter={(val: number, name: string) => [formatVal(val), name]}
                  contentStyle={DUSK_TOOLTIP_STYLE}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--color-ink-2)' }} />
                {activeTeams.map((tm, idx) => (
                  <Line
                    key={tm}
                    type="monotone"
                    dataKey={tm}
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </Panel>
    </div>
  );
}
