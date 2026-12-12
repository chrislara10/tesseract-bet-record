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
import { CHART_COLORS, FilterSelect, Panel, TOOLTIP_STYLE } from '../components/ui';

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
    <div className="space-y-5">
      {/* Filter Bar Card */}
      <div className="bj-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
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
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
              {(['Profit', 'Risk', 'ROI', 'CLV'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  className={`px-2.5 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                    metric === m ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
              {(['Days', 'Weeks'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-2.5 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                    granularity === g ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
                  }`}
                >
                  {g === 'Days' ? 'Días' : 'Semanas'}
                </button>
              ))}
            </div>

            <input
              type="number"
              min={3}
              max={60}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 12))}
              className="bj-input num w-16 text-center"
              aria-label="Cantidad de periodos"
            />
          </div>
        </div>

        {/* Team selector chips */}
        <div className="pt-3 border-t border-rule flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-muted mr-1">
            Equipos ({activeTeams.length}/8):
          </span>
          {availableTeams.length === 0 ? (
            <span className="text-xs text-faint">Sin equipos registrados en esta liga.</span>
          ) : (
            availableTeams.map((tm) => {
              const on = activeTeams.includes(tm);
              return (
                <button
                  key={tm}
                  type="button"
                  data-active={on}
                  onClick={() => toggleTeam(tm)}
                  className="bj-chip"
                >
                  {tm}
                </button>
              );
            })
          )}
        </div>
      </div>

      <Panel
        title={`Evolución comparada de equipos (${metric})`}
        subtitle={`${granularity === 'Days' ? `Últimos ${count} días` : `Últimas ${count} semanas`} · Liga ${league === '*' ? 'Todas' : league}`}
      >
        <div className="p-5 h-80">
          {activeTeams.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted">
              Selecciona al menos un equipo para comparar.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={(d: string) => (d.length > 7 ? d.slice(5) : d)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                  tickFormatter={formatVal}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number, name: string) => [formatVal(v), name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {activeTeams.map((tm, i) => (
                  <Line
                    key={tm}
                    type="monotone"
                    dataKey={tm}
                    stroke={CHART_COLORS[i % CHART_COLORS.length]}
                    strokeWidth={2.2}
                    dot={{ r: 2.5 }}
                    activeDot={{ r: 5 }}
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
