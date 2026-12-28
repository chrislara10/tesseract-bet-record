import type { AppState, BankrollProfile } from '../types/bet';

export function planImport(state: AppState, imported: AppState, profiles: BankrollProfile[], activeId: string, maxProfiles: number) {
  const backup = imported.ref.bankrolls;
  const incoming = backup ?? profiles.filter(p => p.id === activeId)
    .map(p => ({ ...p, sportsbooks: imported.ref.sportsbooks }));
  const targets = new Set(incoming.map(p => p.id));
  const targetFor = (row: { bankrollId?: string }) => {
    const id = backup ? row.bankrollId ?? 'default' : activeId;
    if (!targets.has(id)) throw new Error('Hay registros sin un Bankroll válido.');
    return id;
  };
  if (!backup && new Set([...imported.bets, ...(imported.ref.transactions ?? [])].map(b => b.bankrollId ?? 'default')).size > 1) {
    throw new Error('El archivo combina varios Bankrolls sin sus perfiles. Importa uno por vez.');
  }
  const belongs = (row: {bankrollId?: string}) => targets.has(row.bankrollId ?? 'default');
  const old = state.bets.filter(belongs);
  const bets = imported.bets.map(b => ({ ...b, bankrollId: targetFor(b) }));
  if (!bets.length || incoming.some(p => !bets.some(b => b.bankrollId === p.id) && old.some(b => b.bankrollId === p.id))) {
    throw new Error('El archivo dejaría un Bankroll sin apuestas.');
  }
  const bankrolls = profiles.map(p => incoming.find(b => b.id === p.id) ?? p);
  bankrolls.push(...incoming.filter(p => !profiles.some(b => b.id === p.id)));
  if (bankrolls.length > maxProfiles) throw new Error('El respaldo supera los Bankrolls disponibles en tu plan.');
  const tx = imported.ref.transactions;
  const transactions = tx ? [
    ...(state.ref.transactions ?? []).filter(t => !belongs(t)),
    ...tx.map(t => ({ ...t, bankrollId: targetFor(t) })),
  ] : state.ref.transactions;
  if ((transactions?.length ?? 0) > 500) throw new Error('Se superarían los 500 movimientos.');
  const ref = {
    ...state.ref,
    leagues: imported.ref.leagues,
    tags: imported.ref.tags,
    sportsbooks: incoming.find(p => p.id === 'default')?.sportsbooks ?? state.ref.sportsbooks,
    transactions,
    bankrolls,
  };
  const next = { bets: [...state.bets.filter(b => !belongs(b)), ...bets], ref };
  const message = incoming.map(p => p.name).join(', ') + '. ' + bets.length +
    ' apuestas válidas, 0 descartadas. Se reemplazarán ' + old.length + ' apuestas y los saldos iniciales.' +
    (tx ? ' Movimientos de reemplazo: ' + tx.length : ' Se conservarán los movimientos.');
  return { next, bets, old, message };
}
