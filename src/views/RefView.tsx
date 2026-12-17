import { useState } from 'react';
import { Info, Plus, Shield, Star, Trash2 } from 'lucide-react';
import type { RefData } from '../types/bet';
import { formatCurrency } from '../lib/betMath';
import { MEXICO_SPORTSBOOKS } from '../lib/ocrParser';
import {
  getBankrollPrefs,
  getCurrency,
  getPreferredSportsbook,
  saveBankrollPrefs,
  setCurrency,
  setPreferredSportsbook,
  type BankrollPrefs,
  type CurrencyCode,
} from '../lib/storage';
import { UNIT_PCT_GUIDES } from '../components/OnboardingModal';
import { Panel } from '../components/ui';

interface RefViewProps {
  refData: RefData;
  onChange: (next: RefData) => void;
  currentBankroll?: number;
  sportsbookBalances?: Record<string, number>;
  isAdmin?: boolean;
  onSaveGlobalCatalog?: (
    leagues: string[],
    teamsByLeague: Record<string, string[]>,
  ) => Promise<void> | void;
}

export function RefView({
  refData,
  onChange,
  currentBankroll,
  sportsbookBalances,
  isAdmin = false,
  onSaveGlobalCatalog,
}: RefViewProps) {
  const [newBook, setNewBook] = useState('');
  const [newBalance, setNewBalance] = useState('100');
  const [newTag, setNewTag] = useState('');
  const [newLeague, setNewLeague] = useState('');
  const [selectedLeague, setSelectedLeague] = useState(refData.leagues[0] ?? 'NBA');
  const [newTeam, setNewTeam] = useState('');
  const [preferredBook, setPreferredBookState] = useState(
    () => refData.preferredSportsbook || getPreferredSportsbook() || refData.sportsbooks[0]?.name || '',
  );
  const [bankrollPrefs, setBankrollPrefs] = useState<BankrollPrefs>(
    () => refData.bankrollPrefs ?? getBankrollPrefs(),
  );
  const [currency, setCurrencyState] = useState<CurrencyCode>(
    () => refData.currency ?? getCurrency(),
  );

  function updateCurrency(next: CurrencyCode) {
    setCurrency(next);
    setCurrencyState(next);
    onChange({ ...refData, currency: next });
  }

  function updatePrefs(patch: Partial<BankrollPrefs>) {
    setBankrollPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveBankrollPrefs(next);
      onChange({ ...refData, bankrollPrefs: next });
      return next;
    });
  }

  function markPrimaryBook(name: string) {
    setPreferredSportsbook(name);
    setPreferredBookState(name);
    const target = refData.sportsbooks.find(
      (s) => s.name.toLowerCase() === name.toLowerCase(),
    );
    if (target) {
      const rest = refData.sportsbooks.filter(
        (s) => s.name.toLowerCase() !== name.toLowerCase(),
      );
      onChange({ ...refData, sportsbooks: [target, ...rest], preferredSportsbook: name });
    }
  }

  function addBookByName(nameRaw: string, balanceVal: number) {
    const name = nameRaw.trim();
    if (!name || refData.sportsbooks.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      return;
    }
    const nextList = [{ name, startingBalance: balanceVal }, ...refData.sportsbooks];
    setPreferredSportsbook(name);
    setPreferredBookState(name);
    onChange({
      ...refData,
      sportsbooks: nextList,
    });
  }

  function addSportsbook(e: React.FormEvent) {
    e.preventDefault();
    addBookByName(newBook, Number(newBalance) || 0);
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
    if (!isAdmin) return;
    const l = newLeague.trim();
    if (!l || refData.leagues.includes(l)) return;
    const nextLeagues = [...refData.leagues, l];
    onChange({ ...refData, leagues: nextLeagues });
    void onSaveGlobalCatalog?.(nextLeagues, refData.teamsByLeague);
    setNewLeague('');
  }

  function addTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    const tm = newTeam.trim();
    if (!tm) return;
    const existing = refData.teamsByLeague[selectedLeague] ?? [];
    if (existing.includes(tm)) return;
    const nextTeamsByLeague = {
      ...refData.teamsByLeague,
      [selectedLeague]: [...existing, tm].sort(),
    };
    onChange({
      ...refData,
      teamsByLeague: nextTeamsByLeague,
    });
    void onSaveGlobalCatalog?.(refData.leagues, nextTeamsByLeague);
    setNewTeam('');
  }

  const totalStarting = refData.sportsbooks.reduce((s, b) => s + b.startingBalance, 0);
  const primaryBookObj =
    refData.sportsbooks.find((s) => s.name.toLowerCase() === preferredBook.toLowerCase()) ??
    refData.sportsbooks[0];
  const liveTotal = typeof currentBankroll === 'number' ? currentBankroll : totalStarting;
  const liveBookBalance = primaryBookObj
    ? (sportsbookBalances?.[primaryBookObj.name] ?? primaryBookObj.startingBalance)
    : 0;
  const unitBaseAmount =
    bankrollPrefs.basis === 'sportsbook' ? liveBookBalance : liveTotal;
  const unitGuide = UNIT_PCT_GUIDES[bankrollPrefs.unitPct];
  const teamsInLeague = refData.teamsByLeague[selectedLeague] ?? [];
  const totalTeams = Object.values(refData.teamsByLeague).reduce((s, arr) => s + arr.length, 0);

  return (
    <div className="space-y-5">
      {/* KPI Header Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Bankroll inicial total
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">
            {formatCurrency(totalStarting)}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {refData.sportsbooks.length} casas configuradas
          </div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Tags activos
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">{refData.tags.length}</div>
          <div className="text-[11px] text-muted mt-0.5">Estrategias y tipsters</div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Ligas
          </div>
          <div className="num text-2xl font-bold text-ink mt-1">{refData.leagues.length}</div>
          <div className="text-[11px] text-muted mt-0.5">Catálogo global activo</div>
        </div>
        <div className="bj-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Equipos precargados
          </div>
          <div className="num text-2xl font-bold text-accent mt-1">
            {totalTeams.toLocaleString('es-MX')}
          </div>
          <div className="text-[11px] text-muted mt-0.5">Autocompletado y OCR</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sportsbooks & Starting Balances */}
        <Panel
          title="Casas de apuestas y Bankroll inicial"
          subtitle="Edita el saldo inicial de cada casa (recalcula Summary y Bankroll al instante)"
          className="lg:col-span-6"
        >
          <div className="p-5 space-y-5">
            {/* Populares en México quick-add */}
            <div className="rounded-xl bg-paper-2/70 border border-rule p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Populares en México (clic para agregar)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MEXICO_SPORTSBOOKS.map((book) => {
                  const exists = refData.sportsbooks.some(
                    (s) => s.name.toLowerCase() === book.toLowerCase(),
                  );
                  return (
                    <button
                      key={book}
                      type="button"
                      disabled={exists}
                      onClick={() => addBookByName(book, 0)}
                      className={`px-2.5 py-1 rounded-pill text-xs font-semibold border transition-colors ${
                        exists
                          ? 'bg-accent-soft text-accent border-accent/30 cursor-default'
                          : 'bg-card text-ink-2 border-rule hover:border-accent hover:text-accent cursor-pointer'
                      }`}
                    >
                      {exists ? `✓ ${book}` : `+ ${book}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={addSportsbook} className="flex flex-wrap gap-2">
              <input
                value={newBook}
                onChange={(e) => setNewBook(e.target.value)}
                placeholder="Otra casa (ej. Pinnacle)"
                className="bj-input flex-1 min-w-[160px]"
              />
              <input
                type="number"
                step="0.01"
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                placeholder="Saldo inicial"
                className="bj-input num w-28 text-right"
              />
              <button type="submit" className="bj-btn-primary">
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Agregar</span>
              </button>
            </form>

            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bj-row-divider text-xs text-muted">
                  <th className="text-left font-semibold py-2.5">Sportsbook</th>
                  <th className="text-right font-semibold py-2.5">Starting Balance ($)</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {refData.sportsbooks.map((sb, idx) => {
                  const isPrimary = preferredBook
                    ? sb.name.toLowerCase() === preferredBook.toLowerCase()
                    : idx === 0;
                  return (
                    <tr key={sb.name} className="bj-row-divider">
                      <td className="py-2.5 font-semibold text-ink">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => markPrimaryBook(sb.name)}
                            aria-label={
                              isPrimary
                                ? `${sb.name} es tu casa principal`
                                : `Marcar ${sb.name} como casa principal`
                            }
                            title={isPrimary ? 'Casa principal' : 'Marcar como casa principal'}
                            className={`p-1 rounded-lg transition-colors cursor-pointer ${
                              isPrimary
                                ? 'text-pending'
                                : 'text-faint hover:text-pending'
                            }`}
                          >
                            <Star
                              className="w-4 h-4"
                              fill={isPrimary ? 'currentColor' : 'none'}
                              aria-hidden="true"
                            />
                          </button>
                          <span>{sb.name}</span>
                          {isPrimary && (
                            <span className="px-2 py-0.5 rounded-pill text-[10px] font-semibold bg-accent-soft text-accent-hi">
                              Principal
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          aria-label={`Balance inicial de ${sb.name}`}
                          value={sb.startingBalance}
                          onChange={(e) => updateBalance(sb.name, e.target.value)}
                          className="bj-input num w-28 text-right"
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeSportsbook(sb.name)}
                          className="p-1.5 rounded-pill text-muted hover:text-error hover:bg-error-soft/60 transition-colors cursor-pointer"
                          title="Eliminar sportsbook"
                          aria-label={`Eliminar ${sb.name}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Tags & Leagues */}
        <div className="lg:col-span-6 space-y-5">
          {/* Gestión de Bankroll (Preferencias de sugerencia) */}
          <Panel
            title="Gestión de Bankroll (Referencia)"
            subtitle="Solo informativo para sugerirte importes al crear apuestas — nunca bloquea tus jugadas"
          >
            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">Unidad base (Flat Unit)</span>
                  <span className="num text-accent-hi font-bold">
                    {bankrollPrefs.unitPct}%{' '}
                    {bankrollPrefs.basis === 'sportsbook' && primaryBookObj
                      ? `(${primaryBookObj.name}) `
                      : ''}
                    = {formatCurrency((unitBaseAmount * bankrollPrefs.unitPct) / 100)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[0.5, 1, 2, 3].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      data-active={bankrollPrefs.unitPct === pct}
                      onClick={() => updatePrefs({ unitPct: pct })}
                      className="bj-chip num"
                    >
                      {pct}%
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted ml-auto">
                    <span>Otro %</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0.1"
                      max="25"
                      value={bankrollPrefs.unitPct}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0 && v <= 25) updatePrefs({ unitPct: v });
                      }}
                      className="bj-input num w-20 text-center"
                    />
                  </label>
                </div>
                {unitGuide && (
                  <div className="flex items-start gap-2 rounded-xl bg-paper-2/70 border border-rule px-3 py-2 text-[11px] text-ink-2">
                    <Info className="w-3.5 h-3.5 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-ink">{unitGuide.label}:</strong> {unitGuide.desc}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-rule">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-ink">Calcular unidad sobre</div>
                  <div className="grid grid-cols-2 bg-paper-2 p-1 rounded-pill border border-rule">
                    <button
                      type="button"
                      onClick={() => updatePrefs({ basis: 'total' })}
                      className={`py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                        bankrollPrefs.basis === 'total'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Bankroll total
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePrefs({ basis: 'sportsbook' })}
                      className={`py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                        bankrollPrefs.basis === 'sportsbook'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Saldo de casa
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-ink">Método por defecto</div>
                  <div className="grid grid-cols-2 bg-paper-2 p-1 rounded-pill border border-rule">
                    <button
                      type="button"
                      onClick={() => updatePrefs({ defaultStrategy: 'flat' })}
                      className={`py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                        bankrollPrefs.defaultStrategy === 'flat'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Flat Units
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePrefs({ defaultStrategy: 'kelly' })}
                      className={`py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                        bankrollPrefs.defaultStrategy === 'kelly'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Kelly 0.25×
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-muted leading-relaxed">
                {bankrollPrefs.basis === 'total' ? (
                  <>
                    <strong className="text-ink">Sobre Bankroll total:</strong> usa tu capital actual total ({formatCurrency(liveTotal)}). Ideal si manejas todo tu dinero como un solo fondo.
                  </>
                ) : (
                  <>
                    <strong className="text-ink">Sobre Saldo de casa:</strong> calcula la unidad solo sobre el saldo actual de la casa elegida (ej. {primaryBookObj?.name ?? 'tu casa'}: {formatCurrency(liveBookBalance)}). Ideal si separas presupuestos por casa.
                  </>
                )}
              </p>

              <div className="pt-3 border-t border-rule flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-ink">Moneda de visualización</div>
                  <div className="text-[11px] text-muted">Símbolo usado en tarjetas, tablas y gráficas</div>
                </div>
                <div className="inline-flex bg-paper-2 p-1 rounded-pill border border-rule">
                  {(
                    [
                      { code: 'MXN', label: 'MXN ($)' },
                      { code: 'USD', label: 'USD (US$)' },
                      { code: 'EUR', label: 'EUR (€)' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => updateCurrency(c.code)}
                      className={`px-2.5 py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                        currency === c.code
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Tags (estrategias o tipsters)" subtitle="Usados en Bet Log y Tags">
            <div className="p-5 space-y-4">
              <form onSubmit={addTag} className="flex gap-2">
                <input
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="Nuevo tag (ej. LiveValue, 1Q)"
                  className="bj-input flex-1"
                />
                <button type="submit" className="bj-btn-secondary">
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Agregar</span>
                </button>
              </form>
              <div className="flex flex-wrap gap-2">
                {refData.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-pill border border-rule bg-paper-2 text-xs font-semibold text-ink-2"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => removeTag(t)}
                      className="text-muted hover:text-error transition-colors cursor-pointer"
                      aria-label={`Eliminar tag ${t}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </Panel>

          {isAdmin && (
            <Panel
              title="Catálogo Global de Ligas y Equipos (Admin)"
              subtitle="Solo visible para administradores — los cambios se sincronizan al instante para todos los usuarios"
              action={
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-pill bg-accent-soft text-accent-hi text-[11px] font-semibold">
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  Admin
                </span>
              }
            >
              <div className="p-5 space-y-4">
                <form onSubmit={addLeague} className="flex gap-2">
                  <input
                    value={newLeague}
                    onChange={(e) => setNewLeague(e.target.value)}
                    placeholder="Nueva liga global (ej. LigaMX, F1)"
                    className="bj-input flex-1"
                  />
                  <button type="submit" className="bj-btn-secondary">
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Agregar liga</span>
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-rule">
                  <select
                    value={selectedLeague}
                    onChange={(e) => setSelectedLeague(e.target.value)}
                    className="bj-input font-semibold"
                  >
                    {refData.leagues.map((lg) => (
                      <option key={lg} value={lg}>
                        {lg} ({(refData.teamsByLeague[lg] ?? []).length})
                      </option>
                    ))}
                  </select>
                  <form onSubmit={addTeam} className="flex flex-1 gap-2">
                    <input
                      value={newTeam}
                      onChange={(e) => setNewTeam(e.target.value)}
                      placeholder={`Agregar equipo a ${selectedLeague}`}
                      className="bj-input flex-1"
                    />
                    <button type="submit" className="bj-btn-secondary">
                      Agregar
                    </button>
                  </form>
                </div>

                <div className="max-h-44 overflow-y-auto border border-rule rounded-xl p-3 bg-paper-2/60 text-xs text-muted leading-relaxed">
                  {teamsInLeague.length === 0
                    ? 'Sin equipos registrados en esta liga.'
                    : teamsInLeague.join(', ')}
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
