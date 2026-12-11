import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState, Bet } from '../../types/bet';
import { calcCLV, calcHold, calcToWin, computeBets, impliedProbability } from '../betMath';
import {
  buildBankrollBySportsbook,
  buildBankrollTrend,
  buildComparisonTable,
  buildLeagueProfitMatrix,
  buildSummaryByBetType,
} from '../analytics';

const seed = seedData as AppState;

describe('betMath — exact parity with SportsbookScout Bet Tracker v10.xlsx', () => {
  it('computes Row 1 (Tigers +130 Win, $10, opp -150, close +120) identically to Excel', () => {
    const computed = computeBets(seed.bets, seed.ref);
    const r1 = computed[0];
    expect(r1.toWin).toBeCloseTo(13, 6);
    expect(r1.potentialReturn).toBeCloseTo(23, 6);
    expect(r1.clv).toBeCloseTo(0.04545454545, 6);
    expect(r1.profit).toBeCloseTo(13, 6);
    expect(r1.startingBankroll).toBeCloseTo(575, 6);
    expect(r1.endingBankroll).toBeCloseTo(588, 6);
    expect(r1.holdPct).toBeCloseTo(0.03361344538, 6);
    expect(r1.roi).toBeCloseTo(1.3, 6);
  });

  it('computes total and per-sportsbook current bankroll identically to Excel Summary', () => {
    const computed = computeBets(seed.bets, seed.ref);
    const br = buildBankrollBySportsbook(computed, seed.ref);
    expect(br.startingTotal).toBeCloseTo(575, 6);
    expect(br.currentTotal).toBeCloseTo(735.2727806, 4);

    const byName = Object.fromEntries(br.rows.map((r) => [r.sportsbook, r.currentBalance]));
    expect(byName['FanDuel']).toBeCloseTo(164.5568657, 4);
    expect(byName['DraftKings']).toBeCloseTo(144.0107837, 4);
    expect(byName['PointsBet']).toBeCloseTo(266.7051312, 4);
    expect(byName['William Hill']).toBeCloseTo(85, 4);
    expect(byName['SugarHouse']).toBeCloseTo(25, 4);
    expect(byName['Test']).toBeCloseTo(50, 4);
  });

  it('computes Tag_Comp All_Time identically to Excel (Jim, Bob, Joe)', () => {
    const computed = computeBets(seed.bets, seed.ref);
    const tags = buildComparisonTable(computed, 'tag', '*', 'All_Time');
    const jim = tags.find((t) => t.key === 'Jim')!;
    const bob = tags.find((t) => t.key === 'Bob')!;
    const joe = tags.find((t) => t.key === 'Joe')!;

    expect(jim.overall.bets).toBe(6);
    expect(jim.overall.profit).toBeCloseTo(41.048, 4);
    expect(bob.overall.bets).toBe(4);
    expect(bob.overall.profit).toBeCloseTo(-6.2, 4);
    expect(joe.overall.bets).toBe(3);
    expect(joe.overall.profit).toBeCloseTo(13.990909, 4);
  });

  it('handles edge cases: zero odds, pending bets, empty log', () => {
    expect(impliedProbability(0)).toBeNull();
    expect(calcToWin(10, 0)).toBe(0);
    expect(calcCLV(0, -110)).toBeNull();
    expect(calcHold(0, -110)).toBeNull();

    const emptyComputed = computeBets([], seed.ref);
    expect(buildSummaryByBetType(emptyComputed, seed.ref, '*', 'All_Time').total.winPct).toBeNull();
    expect(buildLeagueProfitMatrix(emptyComputed).rows).toHaveLength(0);
    expect(buildBankrollTrend(emptyComputed, seed.ref, 'Days', 7, [])).toHaveLength(7);

    const pendingOnly: Bet[] = [
      {
        id: 'p1',
        betDate: '2026-01-01',
        sportsbook: 'FanDuel',
        league: 'NBA',
        betType: 'Moneyline',
        team: 'Detroit Pistons',
        betAmount: 50,
        odds: -110,
        result: 'Pending',
        gameState: 'Pregame',
        betCategory: 'Straight',
      },
    ];
    const pComp = computeBets(pendingOnly, seed.ref);
    expect(pComp[0].profit).toBeNull();
    expect(pComp[0].roi).toBeNull();
    expect(pComp[0].endingBankroll).toBeCloseTo(525, 6);
    const summary = buildSummaryByBetType(pComp, seed.ref, '*', 'All_Time');
    expect(summary.total.pending).toBe(1);
    expect(summary.total.winPct).toBeNull();
  });
});
