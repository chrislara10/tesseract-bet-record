import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { RefData } from '../types/bet';
import { formatCurrency } from '../lib/betMath';
import { Panel } from '../components/ui';

interface RefViewProps {
  refData: RefData;
  onChange: (next: RefData) => void;
}

export function RefView({ refData, onChange }: RefViewProps) {
  const [newBook, setNewBook] = useState('');
  const [newBalance, setNewBalance] = useState('100');
  const [newTag, setNewTag] = useState('');
  const [newLeague, setNewLeague] = useState('');
  const [selectedLeague, setSelectedLeague] = useState(refData.leagues[0] ?? 'NBA');
  const [newTeam, setNewTeam] = useState('');

  function addSportsbook(e: React.FormEvent) {
    e.preventDefault();
    const name = newBook.trim();
    if (!name || refData.sportsbooks.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      return;
    }
    onChange({
      ...refData,
      sportsbooks: [
        ...refData.sportsbooks,
        { name, startingBalance: Number(newBalance) || 0 },
      ],
    });
    setNewBook('');
    setNewBalance('100');
  }

  function updateBalance(name: string, val: string) {
    const num = Number(val);
    onChange({
      ...refData,
      sportsbooks: refData.sportsbooks.map((s) =>
        s.name === name ? { ...s, startingBalance: Number.isFinite(num) ? num : 0 } : s,
      ),
    });
  }

  function removeSportsbook(name: string) {
    onChange({
      ...refData,
      sportsbooks: refData.sportsbooks.filter((s) => s.name !== name),
    });
  }

  function addTag(e: React.FormEvent) {
    e.preventDefault();
    const t = newTag.trim();
    if (!t || refData.tags.includes(t)) return;
    onChange({ ...refData, tags: [...refData.tags, t] });
    setNewTag('');
  }

  function removeTag(t: string) {
    onChange({ ...refData, tags: refData.tags.filter((x) => x !== t) });
  }

  function addLeague(e: React.FormEvent) {
    e.preventDefault();
    const l = newLeague.trim();
    if (!l || refData.leagues.includes(l)) return;
    onChange({ ...refData, leagues: [...refData.leagues, l] });
    setNewLeague('');
  }

  function addTeam(e: React.FormEvent) {
    e.preventDefault();
    const tm = newTeam.trim();
    if (!tm) return;
    const existing = refData.teamsByLeague[selectedLeague] ?? [];
    if (existing.includes(tm)) return;
    onChange({
      ...refData,
      teamsByLeague: {
        ...refData.teamsByLeague,
        [selectedLeague]: [...existing, tm].sort(),
      },
    });
    setNewTeam('');
  }

  const totalStarting = refData.sportsbooks.reduce((s, b) => s + b.startingBalance, 0);
  const teamsInLeague = refData.teamsByLeague[selectedLeague] ?? [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Sportsbooks & Starting Balances */}
      <Panel
        title="Sportsbooks y Bankroll inicial"
        subtitle={`Total inicial: ${formatCurrency(totalStarting)} (recalcula Summary y Bankroll al instante)`}
        className="lg:col-span-6"
      >
        <div className="p-6 space-y-5">
          <form onSubmit={addSportsbook} className="flex flex-wrap gap-2.5">
            <input
              value={newBook}
              onChange={(e) => setNewBook(e.target.value)}
              placeholder="Nuevo sportsbook (ej. Bet365)"
              className="dusk-input flex-1 min-w-[160px]"
            />
            <input
              type="number"
              step="0.01"
              value={newBalance}
              onChange={(e) => setNewBalance(e.target.value)}
              placeholder="Balance inicial"
              className="dusk-input num w-28"
            />
            <button type="submit" className="dusk-btn-ghost">
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Agregar</span>
            </button>
          </form>

          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="dusk-row-divider text-xs text-muted">
                <th className="text-left font-medium py-2.5">Sportsbook</th>
                <th className="text-right font-medium py-2.5">Starting Balance ($)</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {refData.sportsbooks.map((sb) => (
                <tr key={sb.name} className="dusk-row-divider">
                  <td className="py-2.5 font-medium text-ink">{sb.name}</td>
                  <td className="py-2.5 text-right">
                    <input
                      type="number"
                      step="0.01"
                      aria-label={`Balance inicial de ${sb.name}`}
                      value={sb.startingBalance}
                      onChange={(e) => updateBalance(sb.name, e.target.value)}
                      className="dusk-input num w-28 text-right"
                    />
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => removeSportsbook(sb.name)}
                      className="p-1.5 rounded-pill text-muted hover:text-accent-2 hover:bg-paper-3 transition-colors cursor-pointer"
                      title="Eliminar sportsbook"
                      aria-label={`Eliminar ${sb.name}`}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Tags & Leagues */}
      <div className="lg:col-span-6 space-y-6">
        <Panel title="Tags (estrategias o tipsters)" subtitle="Usados en Bet Log y Tag_Comp">
          <div className="p-6 space-y-4">
            <form onSubmit={addTag} className="flex gap-2.5">
              <input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Nuevo tag (ej. LiveValue, 1Q)"
                className="dusk-input flex-1"
              />
              <button type="submit" className="dusk-btn-ghost">
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Agregar</span>
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {refData.tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-pill border border-rule bg-paper-3 text-xs font-medium text-ink-2"
                >
                  {t}
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    className="text-muted hover:text-accent-2 transition-colors cursor-pointer"
                    aria-label={`Eliminar tag ${t}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        </Panel>

        <Panel title="Ligas y Equipos" subtitle="Catálogo precargado desde la pestaña REF del Excel">
          <div className="p-6 space-y-4">
            <form onSubmit={addLeague} className="flex gap-2.5">
              <input
                value={newLeague}
                onChange={(e) => setNewLeague(e.target.value)}
                placeholder="Nueva liga (ej. LigaMX, F1)"
                className="dusk-input flex-1"
              />
              <button type="submit" className="dusk-btn-ghost">
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Agregar liga</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-rule">
              <select
                value={selectedLeague}
                onChange={(e) => setSelectedLeague(e.target.value)}
                className="dusk-input font-medium"
              >
                {refData.leagues.map((lg) => (
                  <option key={lg} value={lg}>
                    {lg} ({(refData.teamsByLeague[lg] ?? []).length})
                  </option>
                ))}
              </select>
              <form onSubmit={addTeam} className="flex flex-1 gap-2.5">
                <input
                  value={newTeam}
                  onChange={(e) => setNewTeam(e.target.value)}
                  placeholder={`Agregar equipo a ${selectedLeague}`}
                  className="dusk-input flex-1"
                />
                <button type="submit" className="dusk-btn-ghost">
                  Agregar
                </button>
              </form>
            </div>

            <div className="max-h-44 overflow-y-auto border border-rule rounded-inner p-3 bg-paper text-xs text-muted leading-relaxed">
              {teamsInLeague.length === 0
                ? 'Sin equipos registrados en esta liga.'
                : teamsInLeague.join(', ')}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
