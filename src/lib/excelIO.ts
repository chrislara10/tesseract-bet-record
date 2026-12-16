import * as XLSX from 'xlsx';
import type {
  AppState,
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
  if (isoMatch) return isoMatch[0];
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
    if (!Array.isArray(parsed)) return undefined;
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
    return clean.length > 0 ? clean : undefined;
  } catch {
    return undefined;
  }
}

export function parseWorkbookBuffer(buffer: ArrayBuffer, fallbackRef: RefData): AppState {
  const wb = XLSX.read(buffer, { type: 'array' });
  const betSheetName =
    wb.SheetNames.find((n) => n.toLowerCase() === 'bet log') ?? wb.SheetNames[0];
  const betSheet = wb.Sheets[betSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(betSheet, { defval: '' });

  const bets: Bet[] = [];
  rows.slice(0, MAX_IMPORT_ROWS).forEach((r, idx) => {
    const betDate = excelSerialToIso(r['BetDateTime'] ?? r['BetDate'] ?? r['Date']);
    const sportsbook = capString(r['Sportsbook'], 60);
    const league = capString(r['League'], 40);
    const betAmount = toNum(r['Bet Amount'] ?? r['Risk'] ?? r['Amount']);
    if (!betDate || !sportsbook || betAmount == null || betAmount <= 0) return;

    const ouRaw = String(r['O/U'] ?? '').trim();
    const overUnder = ouRaw === 'Over' || ouRaw === 'Under' ? ouRaw : null;

    const legs = parseLegsColumn(r['Legs']);
    const bankrollIdRaw = capString(r['BankrollId'], 60);

    bets.push({
      id: `imp-${Date.now()}-${idx}`,
      ...(bankrollIdRaw ? { bankrollId: bankrollIdRaw } : {}),
      betDate,
      sportsbook,
      league: league || 'Other',
      betType: capString(r['Bet Type'] ?? 'Moneyline', 40) || 'Moneyline',
      team: capString(r['Team'], 100),
      betAmount,
      odds: toNum(r['Odds']) ?? -110,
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

  // Merge REF if present in uploaded workbook
  const ref: RefData = JSON.parse(JSON.stringify(fallbackRef)) as RefData;
  const refSheetName = wb.SheetNames.find((n) => n.toLowerCase() === 'ref');
  if (refSheetName) {
    const refRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[refSheetName], {
      defval: '',
    });
    const parsedBooks: SportsbookRef[] = [];
    for (const r of refRows) {
      const sb = String(r['Sportsbook'] ?? '').trim();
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
    if (parsedBooks.length > 0) ref.sportsbooks = parsedBooks;
  }

  // Merge Transactions if present in uploaded workbook
  const txSheetName = wb.SheetNames.find((n) => n.toLowerCase() === 'transactions');
  if (txSheetName) {
    const txRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[txSheetName], {
      defval: '',
    });
    const parsedTxs: BankrollTransaction[] = [];
    txRows.slice(0, 500).forEach((r, idx) => {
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
      if (!date || !sportsbook || amount == null || amount <= 0) return;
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
    if (parsedTxs.length > 0) ref.transactions = parsedTxs;
  }

  return { bets, ref };
}

export function buildWorkbook(state: AppState): XLSX.WorkBook {
  const computed = computeBets(state.bets, state.ref);
  const betRows = computed.map((b) => ({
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

  const refRows = state.ref.sportsbooks.map((sb, i) => ({
    SportsbookId: i + 1,
    Sportsbook: sanitizeSpreadsheetCell(sb.name),
    'Starting Account Balance': sb.startingBalance,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(betRows), 'Bet Log');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(refRows), 'REF');
  if (state.ref.transactions && state.ref.transactions.length > 0) {
    const txRows = state.ref.transactions.map((tx) => ({
      Date: sanitizeSpreadsheetCell(tx.date),
      Sportsbook: sanitizeSpreadsheetCell(tx.sportsbook),
      Type: tx.type,
      Amount: tx.amount,
      BankrollId: sanitizeSpreadsheetCell(tx.bankrollId ?? 'default'),
      Note: sanitizeSpreadsheetCell(tx.note),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Transactions');
  }
  return wb;
}

export function exportToXlsx(state: AppState): void {
  const wb = buildWorkbook(state);
  XLSX.writeFile(wb, `bet-tracker-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportToCsv(state: AppState): void {
  const computed = computeBets(state.bets, state.ref);
  const ws = XLSX.utils.json_to_sheet(
    computed.map((b) => ({
      BetDateTime: sanitizeSpreadsheetCell(b.betDate),
      Sportsbook: sanitizeSpreadsheetCell(b.sportsbook),
      League: sanitizeSpreadsheetCell(b.league),
      'Bet Type': sanitizeSpreadsheetCell(b.betType),
      Team: sanitizeSpreadsheetCell(b.team),
      'Bet Amount': b.betAmount,
      Odds: b.odds,
      Result: b.result,
      'Closing Line': b.closingLine ?? '',
      Tag: sanitizeSpreadsheetCell(b.tag),
      'To Win': b.toWin.toFixed(2),
      CLV: b.clv != null ? (b.clv * 100).toFixed(2) + '%' : '',
      'Profit/Loss': b.profit != null ? b.profit.toFixed(2) : '',
      ROI: b.roi != null ? (b.roi * 100).toFixed(2) + '%' : '',
    })),
  );
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bet-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
