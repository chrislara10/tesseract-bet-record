import { describe, expect, it } from 'vitest';
import type { ComputedBet } from '../../types/bet';
import {
  buildBetShareModel,
  buildCalendarShareModel,
  buildRecapShareModel,
  buildStreakShareModel,
  truncateText,
} from '../shareCard';
import { generateQrMatrix } from '../qrMatrix';

const sampleBet: ComputedBet = {
  id: 'b1',
  betId: 1,
  betDate: '2026-12-12',
  sportsbook: 'Bet365',
  league: 'NBA',
  betType: 'Parlay',
  team: 'Boston Celtics + Denver Nuggets + Oklahoma City Thunder Super Parlay',
  betAmount: 500,
  odds: 260,
  result: 'Win',
  gameState: 'Pregame',
  betCategory: 'Parlay',
  toWin: 1300,
  potentialReturn: 1800,
  betBE: 0.2777,
  opponentBE: null,
  closingBE: null,
  clv: 0.045,
  holdPct: null,
  profit: 1300,
  roi: 2.6,
  cumulativeProfit: 1300,
  cumulativeRisk: 500,
  startingBankroll: 5000,
  endingBankroll: 6300,
  pctOfBankroll: 0.1,
  inLast7Days: true,
  inLast30Days: true,
  isoWeek: 50,
  isoYear: 2026,
};

describe('shareCard', () => {
  it('hides all currency symbols in privacy mode and computes Units accurately', () => {
    const calModel = buildCalendarShareModel(
      {
        kind: 'calendar',
        monthLabel: 'diciembre',
        year: 2026,
        bankrollName: 'Principal',
        monthNet: 1250,
        winDays: 6,
        lossDays: 2,
        bestDay: 600,
        worstDay: -250,
        roi: 0.184,
        unitValue: 250,
        settledCount: 14,
      },
      true,
    );

    expect(calModel.heroValue).toBe('+5.00u');
    expect(JSON.stringify(calModel)).not.toContain('$');
    expect(JSON.stringify(calModel)).not.toContain('€');

    const betModel = buildBetShareModel(
      { kind: 'bet', bet: sampleBet, bankrollName: 'Principal', unitValue: 500 },
      true,
    );
    expect(betModel.heroValue).toBe('+2.60u');
    expect(betModel.metrics[1].value).toBe('1.00u');
    expect(JSON.stringify(betModel)).not.toContain('$');
  });

  it('shows formatted currency in non-privacy mode and truncates long headlines', () => {
    const betModel = buildBetShareModel(
      { kind: 'bet', bet: sampleBet, bankrollName: 'Principal', unitValue: 500 },
      false,
    );
    expect(betModel.heroValue).toBe('+$1,300.00');
    expect(betModel.headline.length).toBeLessThanOrEqual(46);
    expect(truncateText('A'.repeat(60), 20)).toHaveLength(20);
  });

  it('builds a viral Streak share card in both privacy (units) and currency modes', () => {
    const streakInput = {
      kind: 'streak' as const,
      winStreak: 4,
      streakProfit: 800,
      totalProfit: 1400,
      wins: 12,
      losses: 5,
      roi: 0.215,
      recentWins: ['Lakers -4.5 (-110)', 'Arsenal ML (+125)', 'Chiefs Over 47.5 (-110)'],
      bankrollName: 'Principal',
      unitValue: 200,
    };

    const priv = buildStreakShareModel(streakInput, true);
    expect(priv.headline).toContain('4 victorias seguidas');
    expect(priv.heroValue).toBe('+4.00u');
    expect(JSON.stringify(priv)).not.toContain('$');
    expect(priv.metrics[2].value).toBe('12G-5P');

    const cash = buildStreakShareModel(streakInput, false);
    expect(cash.heroValue).toBe('+$800.00');
    expect(cash.details).toHaveLength(3);
  });

  it('builds a viral Weekly/Monthly Recap card with publicHandle & strictMode and zero currency leaks in privacy mode', () => {
    const recap = buildRecapShareModel(
      {
        kind: 'recap',
        period: 'weekly',
        periodLabel: 'Semana 52 · 22–28 dic',
        bankrollName: 'NBA Principal',
        netProfit: 3250,
        wins: 9,
        losses: 4,
        pushes: 1,
        roi: 0.162,
        unitValue: 500,
        settledCount: 14,
        publicHandle: 'pro-mx',
        strictMode: true,
      },
      true,
    );

    expect(recap.kind).toBe('recap');
    expect(recap.badge).toContain('RECAP SEMANAL');
    expect(recap.heroValue).toBe('+6.50u');
    expect(recap.metrics[2].value).toBe('9W-4L-1P');
    expect(recap.footerRight).toBe('vaultkeeper.bet/b/pro-mx');
    expect(recap.publicHandle).toBe('pro-mx');
    expect(recap.strictMode).toBe(true);
    expect(JSON.stringify(recap)).not.toContain('$');
    expect(JSON.stringify(recap)).not.toContain('€');
  });

  it('generates deterministic, ISO-compliant local QR matrices for public bankroll URLs', () => {
    const url = 'https://vaultkeeper.bet/b/apostador-mx-2027';
    const qr1 = generateQrMatrix(url);
    const qr2 = generateQrMatrix(url);

    expect(qr1.size).toBe(33); // Version 4-M for 43 bytes
    expect(qr1.modules).toEqual(qr2.modules);
    // Top-left 7x7 finder outer border must be solid dark
    for (let i = 0; i < 7; i++) {
      expect(qr1.modules[0][i]).toBe(true);
      expect(qr1.modules[6][i]).toBe(true);
      expect(qr1.modules[i][0]).toBe(true);
      expect(qr1.modules[i][6]).toBe(true);
    }
    // Rejects overly long payloads cleanly
    expect(() => generateQrMatrix('https://vaultkeeper.bet/b/' + 'a'.repeat(50))).toThrow();
  });
});
