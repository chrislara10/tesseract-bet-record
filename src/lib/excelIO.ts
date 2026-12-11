import * as XLSX from 'xlsx';
import type { AppState, Bet, BetResult, RefData, SportsbookRef } from '../types/bet';
import { computeBets } from './betMath';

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

export function parseWorkbookBuffer(buffer: ArrayBuffer, fallbackRef: RefData): AppState {
  const wb = XLSX.read(buffer, { type: 'array' });
  const betSheetName =
    wb.SheetNames.find((n) => n.toLowerCase() === 'bet log') ?? wb.SheetNames[0];
  const betSheet = wb.Sheets[betSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(betSheet, { defval: '' });

  const bets: Bet[] = [];
  rows.forEach((r, idx) => {
    const betDate = excelSerialToIso(r['BetDateTime'] ?? r['BetDate'] ?? r['Date']);
    const sportsbook = String(r['Sportsbook'] ?? '').trim();
    const league = String(r['League'] ?? '').trim();
    const betAmount = toNum(r['Bet Amount'] ?? r['Risk'] ?? r['Amount']);
    if (!betDate || !sportsbook || betAmount == null) return;

    const ouRaw = String(r['O/U'] ?? '').trim();
    const overUnder = ouRaw === 'Over' || ouRaw === 'Under' ? ouRaw : null;

    bets.push({
      id: `imp-${Date.now()}-${idx}`,
      betDate,
      sportsbook,
      league: league || 'Other',
      betType: String(r['Bet Type'] ?? 'Moneyline').trim() || 'Moneyline',
      team: String(r['Team'] ?? '').trim(),
      betAmount,
      odds: toNum(r['Odds']) ?? -110,
      result: normalizeResult(r['Result']),
      gameState: String(r['Game State'] ?? 'Pregame').trim() || 'Pregame',
      betCategory: String(r['Bet Category'] ?? 'Straight').trim() || 'Straight',
      opponentOdds: toNum(r['Opponent Odds']),
      spread: toNum(r['Spread']),
      total: toNum(r['Total']),
      overUnder,
      closingLine: toNum(r['Closing Line']),
      closingTotal: toNum(r['Closing Total']),
      closingSpread: toNum(r['Closing Spread']),
      opponent: String(r['Opponent'] ?? '').trim(),
      gameDate: excelSerialToIso(r['GameDateTime']),
      player: String(r['Player'] ?? '').trim(),
      propTarget: String(r['Prop Target'] ?? '').trim(),
      tag: String(r['Tag'] ?? '').trim(),
      description: String(r['Description'] ?? '').trim(),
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

  return { bets, ref };
}

export function exportToXlsx(state: AppState): void {
  const computed = computeBets(state.bets, state.ref);
  const betRows = computed.map((b) => ({
    BetDateTime: b.betDate,
    Sportsbook: b.sportsbook,
    League: b.league,
    'Bet Type': b.betType,
    Team: b.team,
    'Bet Amount': b.betAmount,
    Odds: b.odds,
    Result: b.result,
    'Game State': b.gameState,
    'Bet Category': b.betCategory,
    'Opponent Odds': b.opponentOdds ?? '',
    Spread: b.spread ?? '',
    Total: b.total ?? '',
    'O/U': b.overUnder ?? '',
    'Closing Line': b.closingLine ?? '',
    'Closing Total': b.closingTotal ?? '',
    'Closing Spread': b.closingSpread ?? '',
    Opponent: b.opponent ?? '',
    GameDateTime: b.gameDate ?? '',
    Player: b.player ?? '',
    'Prop Target': b.propTarget ?? '',
    Tag: b.tag ?? '',
    Description: b.description ?? '',
    'To Win': Number(b.toWin.toFixed(2)),
    'Potential Return': Number(b.potentialReturn.toFixed(2)),
    CLV: b.clv != null ? Number(b.clv.toFixed(4)) : '',
    'Profit/Loss': b.profit != null ? Number(b.profit.toFixed(2)) : '',
    'Cumulative Profit/Loss': Number(b.cumulativeProfit.toFixed(2)),
    'Ending Total Bankroll': Number(b.endingBankroll.toFixed(2)),
    ROI: b.roi != null ? Number(b.roi.toFixed(4)) : '',
  }));

  const refRows = state.ref.sportsbooks.map((sb, i) => ({
    SportsbookId: i + 1,
    Sportsbook: sb.name,
    'Starting Account Balance': sb.startingBalance,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(betRows), 'Bet Log');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(refRows), 'REF');
  XLSX.writeFile(wb, `bet-tracker-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportToCsv(state: AppState): void {
  const computed = computeBets(state.bets, state.ref);
  const ws = XLSX.utils.json_to_sheet(
    computed.map((b) => ({
      BetDateTime: b.betDate,
      Sportsbook: b.sportsbook,
      League: b.league,
      'Bet Type': b.betType,
      Team: b.team,
      'Bet Amount': b.betAmount,
      Odds: b.odds,
      Result: b.result,
      'Closing Line': b.closingLine ?? '',
      Tag: b.tag ?? '',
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
