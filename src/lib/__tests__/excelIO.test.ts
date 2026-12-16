import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState } from '../../types/bet';
import { buildWorkbook, parseWorkbookBuffer, sanitizeSpreadsheetCell } from '../excelIO';

const seed = seedData as AppState;

describe('excelIO — real .xlsx import', () => {
  it('parses SportsbookScout Bet Tracker v10.xlsx with normalized ISO dates and REF balances', () => {
    const filePath = resolve(process.cwd(), 'SportsbookScout Bet Tracker v10.xlsx');
    const buf = readFileSync(filePath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

    const parsed = parseWorkbookBuffer(ab, seed.ref);
    expect(parsed.bets).toHaveLength(45);
    expect(parsed.bets[0].betDate).toBe('2020-06-26');
    expect(parsed.bets[0].team).toBe('Detroit Tigers');
    expect(parsed.bets[0].odds).toBe(130);
    expect(parsed.bets[44].betDate).toBe('2021-02-01');
    expect(parsed.ref.sportsbooks.find((s) => s.name === 'FanDuel')?.startingBalance).toBe(200);
  });

  it('neutralizes spreadsheet formula injection prefixes on free-text cells', () => {
    expect(sanitizeSpreadsheetCell('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('Detroit Tigers')).toBe('Detroit Tigers');
    expect(sanitizeSpreadsheetCell('')).toBe('');
  });

  it('round-trips BankrollId, Parlay legs, and Transactions sheet in Excel export/import', () => {
    const customState: AppState = {
      bets: [
        {
          id: 'p1',
          bankrollId: 'br-nba',
          betDate: '2026-12-10',
          sportsbook: 'Bet365',
          league: 'NBA',
          betType: 'Moneyline',
          team: 'BOS Celtics + DEN Nuggets',
          betAmount: 100,
          odds: 240,
          result: 'Win',
          gameState: 'Pregame',
          betCategory: 'Parlay',
          legs: [
            { matchup: 'BOS @ NYK', selection: 'BOS Celtics ML', odds: -120, result: 'Win' },
            { matchup: 'DEN @ LAL', selection: 'DEN Nuggets ML', odds: 110, result: 'Win' },
          ],
        },
      ],
      ref: {
        ...seed.ref,
        transactions: [
          {
            id: 'tx-1',
            bankrollId: 'br-nba',
            date: '2026-12-09',
            sportsbook: 'Bet365',
            type: 'deposit',
            amount: 500,
            note: 'SPEI inicial',
          },
        ],
      },
    };

    const wb = buildWorkbook(customState);
    const ab = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const restored = parseWorkbookBuffer(ab, seed.ref);

    expect(restored.bets).toHaveLength(1);
    expect(restored.bets[0].bankrollId).toBe('br-nba');
    expect(restored.bets[0].legs).toHaveLength(2);
    expect(restored.bets[0].legs?.[0].selection).toBe('BOS Celtics ML');
    expect(restored.ref.transactions).toHaveLength(1);
    expect(restored.ref.transactions?.[0].type).toBe('deposit');
    expect(restored.ref.transactions?.[0].amount).toBe(500);
    expect(restored.ref.transactions?.[0].bankrollId).toBe('br-nba');
  });
});
