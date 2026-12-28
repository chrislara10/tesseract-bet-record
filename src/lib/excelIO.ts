import * as XLSX from 'xlsx';
import type {
  AppState,
  BankrollProfile,
  BankrollTransaction,
  Bet,
  BetLeg,
  BetResult,
  RefData,
  SportsbookRef,
  TransactionType,
} from '../types/bet';
import { computeBets } from './betMath';

const MAX_IMPORT_ROWS = 10_000;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/XLSX) on free-text string cells
 * while leaving numbers and safe strings untouched.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? '');
  if (!str) return '';
  return FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
}

function capString(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function excelSerialToIso(val: unknown): string {
  if (val == null || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (isoMatch) {
    const date = new Date(isoMatch[0]);
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(isoMatch[0]) ? isoMatch[0] : '';
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

function toNum(val: unknown): number | null {
  if (val == null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeResult(val: unknown): BetResult {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'win' || s === 'w') return 'Win';
  if (s === 'loss' || s === 'l') return 'Loss';
  if (s === 'push' || s === 'p') return 'Push';
  return 'Pending';
}

function parseLegsColumn(raw: unknown): BetLeg[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length > 25) return undefined;
    const clean: BetLeg[] = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 25)
      .map((item) => ({
        matchup: capString(item.matchup, 120),
        selection: capString(item.selection, 200),
        odds: toNum(item.odds),
        result: normalizeResult(item.result),
      }))
      .filter((l) => Boolean(l.selection || l.matchup));
    return clean.length && clean.length === parsed.length ? clean : undefined;
  } catch {
    return undefined;
  }
}

export function parseWorkbookBuffer(buffer: ArrayBuffer, fallbackRef: RefData): AppState {
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const betSheetName =
    wb.SheetNames.find((n) => n.toLowerCase() === 'bet log') ?? wb.SheetNames[0];
  const betSheet = wb.Sheets[betSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(betSheet, { defval: '' });

  const bets: Bet[] = [];
  rows.forEach((r, idx) => {
    // The original template contains thousands of empty formula rows.
    if (!['BetDateTime','BetDate','Date','Sportsbook','Bet Amount','Risk','Amount','Odds']
      .some(key => String(r[key] ?? '').trim())) return;
    if (bets.length >= MAX_IMPORT_ROWS) throw new Error('Máximo 10 000 apuestas. No se importó ninguna.');
    const odds = toNum(r['Odds']);
    const betDate = excelSerialToIso(r['BetDateTime'] ?? r['BetDate'] ?? r['Date']);
    const sportsbook = capString(r['Sportsbook'], 60);
    const league = capString(r['League'], 40);
    const betAmount = toNum(r['Bet Amount'] ?? r['Risk'] ?? r['Amount']);
    if (!betDate || !sportsbook || betAmount == null || betAmount <= 0 || betAmount > 10_000_000 ||
        !odds || Math.abs(odds) > 1_000_000 ||
        !/^(win|w|loss|l|push|p|pending)?$/i.test(String(r['Result'] ?? '').trim())) {
      throw new Error('Apuesta inválida en la fila ' + (idx + 2) + '. Revisa fecha, casa, monto, Odds y resultado.');
    }

    const ouRaw = String(r['O/U'] ?? '').trim();
    const overUnder = ouRaw === 'Over' || ouRaw === 'Under' ? ouRaw : null;

    const legs = parseLegsColumn(r['Legs']);
    if (r['Legs'] && !legs) throw new Error('Selecciones inválidas en la fila ' + (idx + 2));
    const bankrollIdRaw = capString(r['BankrollId'], 60);

    const promo = String(r['Freebet'] ?? '').trim().toLowerCase();
    if (!['','true','false','1','0','sí','si','no'].includes(promo)) throw new Error('Freebet inválida.');
    bets.push({
      isFreebet: ['true','1','sí','si'].includes(promo),
      id: `imp-${Date.now()}-${idx}`,
      ...(bankrollIdRaw ? { bankrollId: bankrollIdRaw } : {}),
      betDate,
      sportsbook,
      league: league || 'Other',
      betType: capString(r['Bet Type'] ?? 'Moneyline', 40) || 'Moneyline',
      team: capString(r['Team'], 100),
      betAmount,
      odds,
      result: normalizeResult(r['Result']),
      gameState: capString(r['Game State'] ?? 'Pregame', 40) || 'Pregame',
      betCategory: capString(r['Bet Category'] ?? 'Straight', 40) || 'Straight',
      opponentOdds: toNum(r['Opponent Odds']),
      spread: toNum(r['Spread']),
      total: toNum(r['Total']),
      overUnder,
      closingLine: toNum(r['Closing Line']),
      closingTotal: toNum(r['Closing Total']),
      closingSpread: toNum(r['Closing Spread']),
      opponent: capString(r['Opponent'], 100),
      gameDate: excelSerialToIso(r['GameDateTime']),
      player: capString(r['Player'], 100),
      propTarget: capString(r['Prop Target'], 100),
      tag: capString(r['Tag'], 60),
      description: capString(r['Description'], 2000),
      ...(legs ? { legs } : {}),
    });
  });

  if (!bets.length) throw new Error('El archivo no contiene apuestas válidas.');

  // Merge REF if present in uploaded workbook
  const ref: RefData = { ...fallbackRef, leagues: [...fallbackRef.leagues], tags: [...fallbackRef.tags] };
  delete ref.bankrolls;
  delete ref.transactions;
  const refSheetName = wb.SheetNames.find((n) => n.toLowerCase() === 'ref');
  if (refSheetName) {
    const refRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[refSheetName], {
      defval: '',
    });
    const profiles = new Map<string, BankrollProfile>();
    const parsedBooks: SportsbookRef[] = [];
    for (const r of refRows) {
      const sb = String(r['Sportsbook'] ?? '').trim();
      if (r['BankrollId']) {
        const id = capString(r['BankrollId'], 60);
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('BankrollId inválido.');
        const profile: BankrollProfile = profiles.get(id) ?? {
          id, name: capString(r['Bankroll'], 40), createdAt: excelSerialToIso(r['CreatedAt']), sportsbooks: [],
        };
        if (!profile.name || !profile.createdAt) throw new Error('Perfil incompleto.');
        if (sb) {
          const startingBalance = toNum(r['Starting Account Balance']);
          if (startingBalance == null) throw new Error('Saldo inicial inválido.');
          profile.sportsbooks!.push({ name: sb, startingBalance });
        }
        profiles.set(id, profile);
        continue;
      }
      if (sb && !parsedBooks.some((b) => b.name === sb)) {
        parsedBooks.push({
          name: sb,
          startingBalance: toNum(r['Starting Account Balance']) ?? 0,
        });
      }
      const lg = String(r['League'] ?? '').trim();
      if (lg && lg !== '*' && !ref.leagues.includes(lg)) ref.leagues.push(lg);
      const tg = String(r['Tag'] ?? '').trim();
      if (tg && tg !== '*' && !ref.tags.includes(tg)) ref.tags.push(tg);
    }
    if (profiles.size) {
      ref.bankrolls = [...profiles.values()];
      ref.sportsbooks = profiles.get('default')?.sportsbooks ?? ref.sportsbooks;
    }
    if (parsedBooks.length > 0) ref.sportsbooks = parsedBooks;
  }

  // Merge Transactions if present in uploaded workbook
  const txSheetName = wb.SheetNames.find((n) => n.toLowerCase() === 'transactions');
  if (txSheetName) {
    const txRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[txSheetName], {
      defval: '',
    });
    const parsedTxs: BankrollTransaction[] = [];
    if (txRows.length > 500) throw new Error('El archivo supera los 500 movimientos.');
    txRows.forEach((r, idx) => {
      const date = excelSerialToIso(r['Date'] ?? r['Fecha']);
      const sportsbook = capString(r['Sportsbook'], 60);
      const amount = toNum(r['Amount'] ?? r['Monto']);
      const rawType = String(r['Type'] ?? r['Tipo'] ?? '').trim().toLowerCase();
      const type: TransactionType =
        rawType === 'withdrawal' || rawType === 'retiro'
          ? 'withdrawal'
          : rawType === 'bonus' || rawType === 'bono'
            ? 'bonus'
            : 'deposit';
      if (!date || !sportsbook || amount == null || amount <= 0 ||
          !['withdrawal','retiro','bonus','bono','deposit','depósito','deposito'].includes(rawType)) {
        throw new Error('Movimiento inválido en la fila ' + (idx + 2));
      }
      const bankrollId = capString(r['BankrollId'], 60) || 'default';
      const note = capString(r['Note'] ?? r['Nota'], 80);
      parsedTxs.push({
        id: `tx-imp-${Date.now()}-${idx}`,
        bankrollId,
        date,
        sportsbook,
        type,
        amount,
        ...(note ? { note } : {}),
      });
    });
    if (parsedTxs.length || ref.bankrolls) ref.transactions = parsedTxs;
  }

  return { bets, ref };
}

function exportRows(state: AppState) {
  const groups = new Map<string, Bet[]>();
  for (const b of state.bets) {
    const id = b.bankrollId ?? 'default';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(b);
  }
  const computed = [...groups].flatMap(([id, bets]) => {
    const sportsbooks = state.ref.bankrolls?.find(p => p.id === id)?.sportsbooks ?? state.ref.sportsbooks;
    return computeBets(bets, { ...state.ref, sportsbooks });
  });
  const betRows = computed.map((b) => ({
    Freebet: b.isFreebet ? 1 : 0,
    BetDateTime: sanitizeSpreadsheetCell(b.betDate),
    Sportsbook: sanitizeSpreadsheetCell(b.sportsbook),
    League: sanitizeSpreadsheetCell(b.league),
    'Bet Type': sanitizeSpreadsheetCell(b.betType),
    Team: sanitizeSpreadsheetCell(b.team),
    'Bet Amount': b.betAmount,
    Odds: b.odds,
    Result: b.result,
    'Game State': sanitizeSpreadsheetCell(b.gameState),
    'Bet Category': sanitizeSpreadsheetCell(b.betCategory),
    'Opponent Odds': b.opponentOdds ?? '',
    Spread: b.spread ?? '',
    Total: b.total ?? '',
    'O/U': b.overUnder ?? '',
    'Closing Line': b.closingLine ?? '',
    'Closing Total': b.closingTotal ?? '',
    'Closing Spread': b.closingSpread ?? '',
    Opponent: sanitizeSpreadsheetCell(b.opponent),
    GameDateTime: sanitizeSpreadsheetCell(b.gameDate),
    Player: sanitizeSpreadsheetCell(b.player),
    'Prop Target': sanitizeSpreadsheetCell(b.propTarget),
    Tag: sanitizeSpreadsheetCell(b.tag),
    Description: sanitizeSpreadsheetCell(b.description),
    'To Win': Number(b.toWin.toFixed(2)),
    'Potential Return': Number(b.potentialReturn.toFixed(2)),
    CLV: b.clv != null ? Number(b.clv.toFixed(4)) : '',
    'Profit/Loss': b.profit != null ? Number(b.profit.toFixed(2)) : '',
    'Cumulative Profit/Loss': Number(b.cumulativeProfit.toFixed(2)),
    'Ending Total Bankroll': Number(b.endingBankroll.toFixed(2)),
    ROI: b.roi != null ? Number(b.roi.toFixed(4)) : '',
    BankrollId: sanitizeSpreadsheetCell(b.bankrollId ?? 'default'),
    Legs: b.legs && b.legs.length > 0 ? JSON.stringify(b.legs) : '',
  }));

  return { computed, betRows };
}

export function buildWorkbook(state: AppState): XLSX.WorkBook {
  const { computed, betRows } = exportRows(state);
  const profiles = state.ref.bankrolls?.length ? state.ref.bankrolls :
    [...new Set(state.bets.map(b => b.bankrollId ?? 'default'))].map(id =>
      ({ id, name: id === 'default' ? 'Principal' : id, createdAt: '2026-01-01', sportsbooks: state.ref.sportsbooks }));
  const refRows = profiles.flatMap(p => {
    const books = p.sportsbooks ?? state.ref.sportsbooks;
    return (books.length ? books : [{ name: '', startingBalance: 0 }]).map((sb, i) => ({
      BankrollId: sanitizeSpreadsheetCell(p.id),
      Bankroll: sanitizeSpreadsheetCell(p.name),
      CreatedAt: p.createdAt,
      SportsbookId: i + 1,
      Sportsbook: sanitizeSpreadsheetCell(sb.name),
      'Starting Account Balance': sb.startingBalance,
    }));
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(betRows), 'Bet Log');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(refRows), 'REF');
  // Static Excel reports derived from the same per-profile computations as the UI.
  const reports = {
    Summary: [],
    Bankroll_Trended: ['betDate'],
    League_Trended: ['league','betDate'],
    Team_Comp: ['team'],
    Tag_Comp: ['tag'],
    Team_Comp_Trended: ['team','betDate'],
  } as const;
  for (const [name, keys] of Object.entries(reports)) {
    const totals = new Map<string, Record<string, string | number>>();
    for (const b of computed) {
      const dimensions = { BankrollId: sanitizeSpreadsheetCell(b.bankrollId ?? 'default'),
        ...Object.fromEntries(keys.map(k => [k, sanitizeSpreadsheetCell(b[k])])) };
      const key = JSON.stringify(dimensions);
      const row: Record<string, string | number> = totals.get(key) ??
        { ...dimensions, Apuestas: 0, 'Profit/Loss': 0 };
      row.Apuestas = Number(row.Apuestas) + 1;
      row['Profit/Loss'] = Number(row['Profit/Loss']) + (b.profit ?? 0);
      if (name === 'Bankroll_Trended') row.Bankroll = b.endingBankroll;
      totals.set(key, row);
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...totals.values()]), name);
  }
  {
    const txRows = (state.ref.transactions ?? []).map((tx) => ({
      Date: sanitizeSpreadsheetCell(tx.date),
      Sportsbook: sanitizeSpreadsheetCell(tx.sportsbook),
      Type: tx.type,
      Amount: tx.amount,
      BankrollId: sanitizeSpreadsheetCell(tx.bankrollId ?? 'default'),
      Note: sanitizeSpreadsheetCell(tx.note),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows, { header: ['Date','Sportsbook','Type','Amount','BankrollId','Note'] }), 'Transactions');
  }
  return wb;
}
