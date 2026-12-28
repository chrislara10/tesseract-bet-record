import { useEffect, useMemo, useState } from 'react';
import { LayoutList, Pencil, Plus, Search, Share2, Table as TableIcon, Trash2, X } from 'lucide-react';
import type { Bet, BetResult, ComputedBet, RefData } from '../types/bet';
import { formatCurrency, formatOdds, formatPct } from '../lib/betMath';
import { FilterSelect, Panel, ResultBadge, SignedMoney, SignedPct } from '../components/ui';

interface BetLogViewProps {
  bets: ComputedBet[];
  refData: RefData;
  onAdd: () => void;
  onEdit: (bet: Bet) => void;
  onDelete: (id: string) => void;
  onQuickResult: (id: string, result: BetResult) => void;
  onShareBet?: (bet: ComputedBet) => void;
}

function formatDayHeading(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function BetLogView({
  bets,
  refData,
  onAdd,
  onEdit,
  onDelete,
  onQuickResult,
  onShareBet,
}: BetLogViewProps) {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [leagueFilter, setLeagueFilter] = useState('*');
  const [bookFilter, setBookFilter] = useState('*');
  const [resultFilter, setResultFilter] = useState('*');
  const [tagFilter, setTagFilter] = useState('*');
  const [newestFirst, setNewestFirst] = useState(true);

  useEffect(() => {
    if (!mobileDetailOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileDetailOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDetailOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bets.filter((b) => {
      if (leagueFilter !== '*' && b.league !== leagueFilter) return false;
      if (bookFilter !== '*' && b.sportsbook !== bookFilter) return false;
      if (resultFilter !== '*' && b.result !== resultFilter) return false;
      if (tagFilter !== '*' && (b.tag || '') !== tagFilter) return false;
      if (q) {
        const hay = `${b.team} ${b.league} ${b.sportsbook} ${b.player ?? ''} ${b.tag ?? ''} ${b.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return newestFirst ? [...list].reverse() : list;
  }, [bets, search, leagueFilter, bookFilter, resultFilter, tagFilter, newestFirst]);

  // Keep the rendered window bounded even when the entire history is loaded.
  const [page, setPage] = useState(0);
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  useEffect(() => setPage(0), [search, leagueFilter, bookFilter, resultFilter, tagFilter, newestFirst, viewMode]);
  const visible = useMemo(() => filtered.slice(current * pageSize, (current + 1) * pageSize), [filtered,current]);

  // Split Pending ("Abiertas") + Date-grouped settled bets for BetJournal Master-Detail view
  const { pendingBets, dayGroups } = useMemo(() => {
    const pending: ComputedBet[] = [];
    const byDate = new Map<string, ComputedBet[]>();
    for (const b of visible) {
      if (b.result === 'Pending') {
        pending.push(b);
      } else {
        const arr = byDate.get(b.betDate) ?? [];
        arr.push(b);
        byDate.set(b.betDate, arr);
      }
    }
    const groups = Array.from(byDate.entries()).map(([date, items]) => {
      const wins = items.filter((i) => i.result === 'Win').length;
      const net = items.reduce((s, i) => s + (i.profit ?? 0), 0);
      return { date, items, wins, net };
    });
    return { pendingBets: pending, dayGroups: groups };
  }, [visible]);

  const selectedBet = useMemo(
    () => visible.find((b) => b.id === selectedId) ?? visible[0] ?? null,
    [visible, selectedId],
  );

  const pendingRisk = pendingBets.reduce((s, b) => s + (b.isFreebet ? 0 : b.betAmount), 0);
  const pendingToWin = pendingBets.reduce((s, b) => s + b.toWin, 0);

  function selectBet(id: string) {
    setSelectedId(id);
    setMobileDetailOpen(true);
  }

  function renderDetailCard(onCloseMobile?: () => void) {
    if (!selectedBet) {
      return (
        <div className="bj-card p-8 text-center text-sm text-muted">
          Selecciona una apuesta para ver sus detalles.
        </div>
      );
    }
    return (
      <div className="bj-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-accent-hi">
              {selectedBet.league} · {selectedBet.betDate}
            </div>
            <h3 className="font-display text-lg font-bold text-ink truncate mt-0.5">
              {selectedBet.team || `${selectedBet.league} ${selectedBet.betType}`}
            </h3>
            {selectedBet.player && (
              <p className="text-xs text-muted">
                {selectedBet.player}
                {selectedBet.propTarget ? ` — ${selectedBet.propTarget}` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onShareBet && selectedBet.result !== 'Pending' && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onShareBet(selectedBet);
                }}
                aria-label="Compartir apuesta"
                className="p-2 rounded-xl border border-rule bg-paper-2 hover:bg-accent-soft text-accent-hi cursor-pointer"
                title="Compartir tarjeta PNG"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onEdit(selectedBet);
              }}
              aria-label="Editar apuesta"
              className="p-2 rounded-xl border border-rule bg-paper-2 hover:bg-paper-3 text-ink cursor-pointer"
              title="Editar apuesta"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onDelete(selectedBet.id);
              }}
              aria-label="Eliminar apuesta"
              className="p-2 rounded-xl border border-rule bg-paper-2 hover:bg-error-soft text-error cursor-pointer"
              title="Eliminar apuesta"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-2 rounded-xl border border-rule bg-paper-2 text-muted hover:text-ink cursor-pointer"
                aria-label="Cerrar detalle"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Quick 1-Click Result Settlement Pills */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-muted">Liquidar / Estado</div>
          <div className="grid grid-cols-4 gap-1.5">
            {refData.results.map((r) => {
              const active = selectedBet.result === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => onQuickResult(selectedBet.id, r)}
                  className={`py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? r === 'Win'
                        ? 'bg-success text-white border-success'
                        : r === 'Loss'
                          ? 'bg-error text-white border-error'
                          : r === 'Pending'
                            ? 'bg-pending text-white border-pending'
                            : 'bg-ink text-white border-ink'
                      : 'bg-paper-2 text-muted border-rule hover:text-ink'
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stacked BetJournal Metadata Pill Rows */}
        <div className="space-y-2 text-sm">
          <DetailRow label="Casa de apuestas" value={selectedBet.sportsbook} />
          <DetailRow
            label="Tipo / Categoría"
            value={
              <span className="inline-flex items-center gap-1.5">
                <span>{`${selectedBet.betType} · ${selectedBet.betCategory}`}</span>
                {selectedBet.isFreebet && (
                  <span className="px-2 py-0.5 rounded-pill bg-accent-soft text-accent-hi text-[10px] font-bold">
                    FREEBET
                  </span>
                )}
              </span>
            }
          />
          <DetailRow
            label="Cuota (Odds)"
            value={
              <span className="num font-bold text-ink">
                {formatOdds(selectedBet.odds)}
                {selectedBet.closingLine != null && (
                  <span className="text-xs text-muted font-normal ml-1.5">
                    (Cierre {formatOdds(selectedBet.closingLine)})
                  </span>
                )}
              </span>
            }
          />
          <DetailRow
            label="Importe (Risk)"
            value={<span className="num font-bold text-ink">{formatCurrency(selectedBet.betAmount)}</span>}
          />
          <DetailRow
            label="Por ganar (To Win)"
            value={<span className="num font-bold text-ink">{formatCurrency(selectedBet.toWin)}</span>}
          />
          <DetailRow
            label="Beneficio"
            value={
              selectedBet.result === 'Pending' ? (
                <ResultBadge result="Pending" />
              ) : (
                <SignedMoney value={selectedBet.profit} />
              )
            }
          />
          <DetailRow
            label="ROI / CLV"
            value={
              <span className="inline-flex items-center gap-2">
                <SignedPct value={selectedBet.roi} />
                <span className="text-faint">/</span>
                <SignedPct value={selectedBet.clv} decimals={2} />
              </span>
            }
          />
          {selectedBet.tag && <DetailRow label="Tag" value={selectedBet.tag} />}
        </div>

        {selectedBet.legs && selectedBet.legs.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-muted">
              Selecciones ({selectedBet.legs.length})
            </div>
            <div className="space-y-1.5">
              {selectedBet.legs.map((leg, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-paper-2 border border-rule px-3 py-2 text-xs space-y-1"
                >
                  {leg.matchup && <div className="font-semibold text-ink">{leg.matchup}</div>}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-accent font-medium truncate">
                      {leg.selection || 'Selección'}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {leg.odds != null && (
                        <span className="num font-semibold text-ink">
                          {formatOdds(leg.odds)}
                        </span>
                      )}
                      {leg.result && <ResultBadge result={leg.result} />}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedBet.description && (
          <div className="rounded-xl bg-paper-2 border border-rule p-3 text-xs text-ink-2">
            <div className="font-semibold text-muted mb-1">Notas</div>
            {selectedBet.description}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Filter + View Mode Toggle Bar */}
      <div className="bj-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar equipo, jugador o tag"
              className="bj-input w-full pl-10"
            />
          </div>
          <FilterSelect
            label="Liga"
            value={leagueFilter}
            onChange={setLeagueFilter}
            options={[
              { value: '*', label: 'Todas' },
              ...refData.leagues.map((l) => ({ value: l, label: l })),
            ]}
          />
          <FilterSelect
            label="Casa"
            value={bookFilter}
            onChange={setBookFilter}
            options={[
              { value: '*', label: 'Todas' },
              ...refData.sportsbooks.map((s) => ({ value: s.name, label: s.name })),
            ]}
          />
          <FilterSelect
            label="Estado"
            value={resultFilter}
            onChange={setResultFilter}
            options={[
              { value: '*', label: 'Todos' },
              ...refData.results.map((r) => ({ value: r, label: r })),
            ]}
          />
          <FilterSelect
            label="Tag"
            value={tagFilter}
            onChange={setTagFilter}
            options={[
              { value: '*', label: 'Todos' },
              ...refData.tags.map((t) => ({ value: t, label: t })),
            ]}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex bg-paper-2 p-1 rounded-xl border border-rule text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer ${
                viewMode === 'cards' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
              Tarjetas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer ${
                viewMode === 'table' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              Tabla Excel
            </button>
          </div>
          <button
            type="button"
            onClick={() => setNewestFirst((v) => !v)}
            className="bj-btn-secondary text-xs"
          >
            {newestFirst ? 'Recientes' : 'Antiguas'}
          </button>
        </div>
      </div>

      {pageCount > 1 && (
        <nav aria-label="Páginas del Bet Log" className="flex items-center justify-between gap-2 text-sm">
          <button className="bj-btn-secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</button>
          <span aria-live="polite">Página {current + 1} de {pageCount} · {filtered.length} apuestas</span>
          <button className="bj-btn-secondary" disabled={current + 1 === pageCount} onClick={() => setPage(current + 1)}>Siguiente</button>
        </nav>
      )}
      {/* BETJOURNAL MASTER-DETAIL CARDS VIEW */}
      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Timeline Column */}
          <div className="lg:col-span-7 space-y-4">
            {/* Abiertas (Pending) Amber Group */}
            {pendingBets.length > 0 && (
              <div className="bj-card overflow-hidden">
                <div className="px-4 py-3 bg-pending-soft border-b border-pending/20 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-bold text-sm text-ink">Abiertas{pageCount > 1 ? ' en esta página' : ''}</div>
                    <div className="text-xs text-pending font-medium">
                      {pendingBets.length} apuesta(s) · {formatCurrency(pendingRisk)} en juego
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-semibold text-pending">Por ganar</div>
                    <div className="num text-sm font-bold text-ink">
                      {formatCurrency(pendingToWin)}
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-paper-3">
                  {pendingBets.map((b) => (
                    <BetTimelineRow
                      key={b.id}
                      bet={b}
                      selected={selectedBet?.id === b.id}
                      onSelect={() => selectBet(b.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Day-Grouped Settled Bets */}
            {dayGroups.length === 0 && pendingBets.length === 0 ? (
              <div className="bj-card p-10 text-center space-y-3">
                <p className="text-sm text-muted">No hay apuestas que coincidan con los filtros.</p>
                <button type="button" onClick={onAdd} className="bj-btn-primary">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Registrar primera apuesta</span>
                </button>
              </div>
            ) : (
              dayGroups.map((group) => (
                <div key={group.date} className="bj-card overflow-hidden">
                  <div
                    className={`px-4 py-2.5 flex items-center justify-between gap-2 border-b ${
                      group.net >= 0
                        ? 'bg-success-soft border-success/20'
                        : 'bg-error-soft/80 border-error/20'
                    }`}
                  >
                    <div>
                      <div className="font-display font-bold text-sm text-ink capitalize">
                        {formatDayHeading(group.date)}
                      </div>
                      <div className="text-xs text-muted">
                        {pageCount > 1 ? 'En esta página · ' : ''}{group.items.length} apuesta(s) · {group.wins} ganada(s)
                      </div>
                    </div>
                    <div className="num text-sm font-bold">
                      <SignedMoney value={group.net} />
                    </div>
                  </div>
                  <div className="divide-y divide-paper-3">
                    {group.items.map((b) => (
                      <BetTimelineRow
                        key={b.id}
                        bet={b}
                        selected={selectedBet?.id === b.id}
                        onSelect={() => selectBet(b.id)}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Right BetJournal Detail Panel (Desktop only; mobile uses bottom sheet below) */}
          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20">
            {renderDetailCard()}
          </div>

          {/* Mobile Bottom Sheet Detail Drawer */}
          {mobileDetailOpen && selectedBet && (
            <div
              className="lg:hidden fixed inset-0 z-50 flex items-end bj-backdrop"
              onClick={() => setMobileDetailOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Detalle de apuesta"
            >
              <div
                className="w-full max-h-[88vh] overflow-y-auto bg-paper rounded-t-3xl p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="w-10 h-1 rounded-full bg-rule mx-auto mb-3" />
                {renderDetailCard(() => setMobileDetailOpen(false))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* FULL EXCEL-PARITY TABLE VIEW */
        <Panel
          title={`Bet Log (${filtered.length} de ${bets.length})`}
          subtitle="Vista de hoja completa con todas las columnas calculadas del Excel"
          action={
            <button type="button" onClick={onAdd} className="bj-btn-primary">
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Nueva apuesta</span>
            </button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse whitespace-nowrap">
              <thead>
                <tr className="bj-row-divider bg-paper-2/60 text-muted">
                  <th className="text-left font-semibold px-4 py-3">#</th>
                  <th className="text-left font-semibold px-3 py-3">Fecha</th>
                  <th className="text-left font-semibold px-3 py-3">Sportsbook</th>
                  <th className="text-left font-semibold px-3 py-3">Liga</th>
                  <th className="text-left font-semibold px-3 py-3">Tipo</th>
                  <th className="text-left font-semibold px-3 py-3">Equipo / Prop</th>
                  <th className="text-right font-semibold px-3 py-3">Risk</th>
                  <th className="text-right font-semibold px-3 py-3">Odds</th>
                  <th className="text-right font-semibold px-3 py-3">Close</th>
                  <th className="text-left font-semibold px-3 py-3">Result</th>
                  <th className="text-right font-semibold px-3 py-3">To Win</th>
                  <th className="text-right font-semibold px-3 py-3">Profit/Loss</th>
                  <th className="text-right font-semibold px-3 py-3">ROI</th>
                  <th className="text-right font-semibold px-3 py-3">CLV</th>
                  <th className="text-right font-semibold px-3 py-3">Bankroll</th>
                  <th className="text-left font-semibold px-3 py-3">Tag</th>
                  <th className="text-right font-semibold px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((b) => (
                  <tr
                    key={b.id}
                    className={`bj-row-divider hover:bg-paper-2/50 transition-colors ${
                      b.result === 'Pending' ? 'bg-pending-soft/40' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 num text-muted">{b.betId}</td>
                    <td className="px-3 py-2.5 num text-ink-2">{b.betDate}</td>
                    <td className="px-3 py-2.5 text-ink-2">{b.sportsbook}</td>
                    <td className="px-3 py-2.5 font-semibold text-ink">{b.league}</td>
                    <td className="px-3 py-2.5 text-muted">
                      {b.betType}
                      {b.spread != null && (
                        <span className="num ml-1 text-ink">
                          ({b.spread > 0 ? `+${b.spread}` : b.spread})
                        </span>
                      )}
                      {b.total != null && (
                        <span className="num ml-1 text-ink">
                          ({b.overUnder?.[0] ?? ''} {b.total})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-ink">{b.team || '-'}</div>
                      {b.player && (
                        <div className="text-muted">
                          {b.player}
                          {b.propTarget ? `, ${b.propTarget}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right num text-ink-2">
                      {formatCurrency(b.betAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right num text-ink">{formatOdds(b.odds)}</td>
                    <td className="px-3 py-2.5 text-right num text-muted">
                      {formatOdds(b.closingLine)}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`Cambiar resultado de apuesta ${b.betId}`}
                        value={b.result}
                        onChange={(e) => onQuickResult(b.id, e.target.value as BetResult)}
                        className="bg-transparent border-0 text-xs font-semibold text-ink cursor-pointer"
                      >
                        {refData.results.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right num text-muted">
                      {formatCurrency(b.toWin)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {b.result === 'Pending' ? (
                        <ResultBadge result="Pending" />
                      ) : (
                        <SignedMoney value={b.profit} />
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <SignedPct value={b.roi} />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <SignedPct value={b.clv} decimals={2} />
                    </td>
                    <td className="px-3 py-2.5 text-right num text-ink">
                      {formatCurrency(b.endingBankroll)}
                    </td>
                    <td className="px-3 py-2.5">
                      {b.tag ? (
                        <span className="px-2 py-0.5 rounded-pill bg-paper-2 border border-rule text-ink-2">
                          {b.tag}
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(b)}
                          aria-label={`Editar apuesta ${b.betId}`}
                          className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(b.id)}
                          aria-label={`Eliminar apuesta ${b.betId}`}
                          className="p-1.5 rounded-lg text-muted hover:text-error hover:bg-error-soft cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

function BetTimelineRow({
  bet,
  selected,
  onSelect,
}: {
  bet: ComputedBet;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
        selected ? 'bg-accent-soft/60' : 'hover:bg-paper-2/60'
      }`}
    >
      <div className="min-w-0 space-y-1">
        <div className="font-semibold text-sm text-ink truncate">
          {bet.team || `${bet.league} ${bet.betType}`}
          {bet.spread != null && (
            <span className="num ml-1.5 text-xs text-muted">
              {bet.spread > 0 ? `+${bet.spread}` : bet.spread}
            </span>
          )}
          {bet.total != null && (
            <span className="num ml-1.5 text-xs text-muted">
              {bet.overUnder} {bet.total}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded-pill bg-paper-2 border border-rule font-semibold text-ink-2">
            {bet.league}
          </span>
          <span className="px-2 py-0.5 rounded-pill bg-paper-2 border border-rule text-muted">
            {bet.betType}
          </span>
          {bet.isFreebet && (
            <span className="px-2 py-0.5 rounded-pill bg-accent-soft text-accent-hi font-bold">
              Freebet
            </span>
          )}
          {bet.legs && bet.legs.length > 1 && (
            <span className="px-2 py-0.5 rounded-pill bg-accent-soft text-accent font-semibold">
              {bet.legs.length} selecciones
            </span>
          )}
          <span className="num px-2 py-0.5 rounded-pill bg-paper-2 border border-rule text-ink">
            @ {formatOdds(bet.odds)}
          </span>
          <span className="text-muted">{bet.sportsbook}</span>
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className="num text-sm font-bold">
          {bet.result === 'Pending' ? (
            <span className="text-ink">{formatCurrency(bet.toWin)}</span>
          ) : (
            <SignedMoney value={bet.profit} />
          )}
        </div>
        <div className="num text-[11px] text-muted">
          {bet.result} · {formatCurrency(bet.betAmount)}
        </div>
      </div>
    </button>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-paper-2/70 border border-rule/70">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-xs font-semibold text-ink text-right">{value}</span>
    </div>
  );
}
