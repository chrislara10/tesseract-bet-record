import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState } from '../../types/bet';
import { parseWorkbookBuffer } from '../excelIO';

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
});
