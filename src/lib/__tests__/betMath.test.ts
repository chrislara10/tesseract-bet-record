import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState, Bet } from '../../types/bet';
import {
  calcCLV,
  calcFlatUnitStake,
  calcHold,
  calcKellyStake,
  calcToWin,
  computeBets,
  currencySymbolFor,
  formatCurrency,
  getCurrentWinStreak,
  impliedProbability,
} from '../betMath';
import {
  buildBankrollBySportsbook,
  buildBankrollTrend,
  buildComparisonTable,
  buildLeagueProfitMatrix,
  buildSummaryByBetType,
} from '../analytics';
import { getFreeMaxBankrolls } from '../cloudStore';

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

  it('computes Flat Unit stake, Quarter Kelly stake, and current win streak', () => {
    expect(calcFlatUnitStake(1000, 1)).toBe(10);
    expect(calcFlatUnitStake(735.27, 1)).toBe(7.35);
    expect(calcFlatUnitStake(0, 1)).toBe(0);

    // At +100 (implied 50%), 60% estimated win prob -> Full Kelly = 20%, Quarter Kelly = 5% ($50 on $1000)
    const kPos = calcKellyStake(1000, 100, 60, 0.25);
    expect(kPos.impliedProb).toBeCloseTo(0.5, 5);
    expect(kPos.edge).toBeCloseTo(0.1, 5);
    expect(kPos.bankrollPct).toBeCloseTo(5, 4);
    expect(kPos.stake).toBe(50);

    // At -110 (implied 52.38%), 50% win prob -> negative edge, recommended stake = 0
    const kNeg = calcKellyStake(1000, -110, 50, 0.25);
    expect(kNeg.stake).toBe(0);
    expect(kNeg.edge).toBeLessThan(0);

    expect(
      getCurrentWinStreak([
        { result: 'Loss' },
        { result: 'Win' },
        { result: 'Push' },
        { result: 'Win' },
        { result: 'Win' },
        { result: 'Pending' },
      ]),
    ).toBe(3);
  });

  it('applies deposits, withdrawals, and bonuses to bankroll balances without distorting betting profit or ROI', () => {
    const computed = computeBets(seed.bets, seed.ref);
    const base = buildBankrollBySportsbook(computed, seed.ref);
    const withCashflow = buildBankrollBySportsbook(computed, seed.ref, [
      { id: 't1', date: '2026-01-02', sportsbook: 'FanDuel', type: 'deposit', amount: 500 },
      { id: 't2', date: '2026-01-03', sportsbook: 'FanDuel', type: 'withdrawal', amount: 150 },
      { id: 't3', date: '2026-01-04', sportsbook: 'DraftKings', type: 'bonus', amount: 100 },
    ]);

    expect(withCashflow.totalDeposits).toBe(500);
    expect(withCashflow.totalWithdrawals).toBe(150);
    expect(withCashflow.totalBonuses).toBe(100);
    // Net cashflow = +500 - 150 + 100 = +450
    expect(withCashflow.currentTotal).toBeCloseTo(base.currentTotal + 450, 4);

    const fdBase = base.rows.find((r) => r.sportsbook === 'FanDuel')!;
    const fdNew = withCashflow.rows.find((r) => r.sportsbook === 'FanDuel')!;
    expect(fdNew.currentBalance).toBeCloseTo(fdBase.currentBalance + 350, 4);
    expect(fdNew.settledProfit).toBeCloseTo(fdBase.settledProfit, 6);
  });

  it('grants 2 free bankrolls to Founding Beta users (<= Dec 31, 2026) and 1 from Jan 1, 2027 onward', () => {
    expect(getFreeMaxBankrolls(Date.parse('2026-12-31T23:59:59Z'))).toBe(2);
    expect(getFreeMaxBankrolls(Date.parse('2026-12-15T12:00:00Z'))).toBe(2);
    expect(getFreeMaxBankrolls(Date.parse('2027-01-01T00:00:00Z'))).toBe(1);
    expect(getFreeMaxBankrolls(Date.parse('2027-03-10T18:00:00Z'))).toBe(1);
  });

  it('handles Freebet SNR math: +toWin on Win, $0 on Loss, and $0 pending bankroll deduction', () => {
    const freebets: Bet[] = [
      {
        id: 'fb-win',
        betDate: '2026-12-10',
        sportsbook: 'FanDuel',
        league: 'NBA',
        betType: 'Moneyline',
        team: 'Detroit Pistons',
        betAmount: 100,
        odds: 150,
        result: 'Win',
        gameState: 'Pregame',
        betCategory: 'Straight',
        isFreebet: true,
      },
      {
        id: 'fb-loss',
        betDate: '2026-12-11',
        sportsbook: 'FanDuel',
        league: 'NBA',
        betType: 'Moneyline',
        team: 'Chicago Bulls',
        betAmount: 100,
        odds: -110,
        result: 'Loss',
        gameState: 'Pregame',
        betCategory: 'Straight',
        isFreebet: true,
      },
      {
        id: 'fb-pending',
        betDate: '2026-12-12',
        sportsbook: 'FanDuel',
        league: 'NBA',
        betType: 'Moneyline',
        team: 'Boston Celtics',
        betAmount: 200,
        odds: 120,
        result: 'Pending',
        gameState: 'Pregame',
        betCategory: 'Straight',
        isFreebet: true,
      },
    ];

    const computed = computeBets(freebets, seed.ref);
    // Starting bankroll in seed.ref is 575
    expect(computed[0].toWin).toBe(150);
    expect(computed[0].potentialReturn).toBe(150); // SNR: stake not returned
    expect(computed[0].profit).toBe(150);
    expect(computed[0].endingBankroll).toBe(725);
    expect(computed[0].cumulativeRisk).toBe(0);

    // Losing freebet does NOT deduct from real cash balance
    expect(computed[1].profit).toBe(0);
    expect(computed[1].endingBankroll).toBe(725);
    expect(computed[1].cumulativeRisk).toBe(0);

    // Pending freebet does NOT tie up real cash balance
    expect(computed[2].profit).toBeNull();
    expect(computed[2].endingBankroll).toBe(725);

    const summary = buildBankrollBySportsbook(computed, seed.ref);
    expect(summary.currentTotal).toBe(725);
    const fdRow = summary.rows.find((r) => r.sportsbook === 'FanDuel')!;
    expect(fdRow.pendingRisk).toBe(0);
    expect(fdRow.settledProfit).toBe(150);
  });

  it('formats MXN ($), USD (US$), and EUR (€) currency symbols accurately', () => {
    expect(currencySymbolFor('MXN')).toBe('$');
    expect(currencySymbolFor('USD')).toBe('US$');
    expect(currencySymbolFor('EUR')).toBe('€');
    expect(formatCurrency(1250.5, true, currencySymbolFor('MXN'))).toBe('+$1,250.50');
    expect(formatCurrency(1250.5, true, currencySymbolFor('USD'))).toBe('+US$1,250.50');
    expect(formatCurrency(-300, false, currencySymbolFor('EUR'))).toBe('-€300.00');
  });
});

it('distinguishes absent odds from valid quotes', () => {
  expect(impliedProbability(undefined)).toBeNull();
  expect(impliedProbability(0)).toBeNull();
  expect(impliedProbability(100)).toBe(0.5);
});
