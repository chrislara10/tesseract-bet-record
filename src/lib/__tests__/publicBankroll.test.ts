import { describe, expect, it } from 'vitest';
import {
  buildPublicBankrollSnapshot,
  validatePublicHandle,
} from '../../../functions/src/shared/publicBankrollProjection';
import { aggregateBucket } from '../analytics';
import { computeBets } from '../betMath';
import type { Bet, RefData } from '../../types/bet';

const baseRef: RefData = {
  sportsbooks: [{ name: 'Caliente', startingBalance: 50_000 }],
  leagues: ['NBA', 'NFL', 'Liga MX'],
  betTypes: ['Moneyline', 'Spread', 'Total'],
  gameStates: ['Pregame'],
  results: ['Win', 'Loss', 'Push', 'Pending'],
  betCategories: ['Straight', 'Parlay'],
  tags: ['Privado'],
  teamsByLeague: {},
};

function makeBet(idx: number, overrides: Partial<Bet> = {}): Bet {
  const day = String((idx % 28) + 1).padStart(2, '0');
  const month = String((Math.floor(idx / 28) % 12) + 1).padStart(2, '0');
  return {
    id: `bet-${idx}`,
    bankrollId: 'default',
    betDate: `2026-${month}-${day}`,
    sportsbook: 'Caliente',
    league: idx % 2 === 0 ? 'NBA' : 'NFL',
    betType: 'Spread',
    team: `Equipo ${idx}`,
    betAmount: 1000,
    odds: idx % 3 === 0 ? 120 : -110,
    result: idx % 5 === 0 ? 'Loss' : 'Win',
    gameState: 'Pregame',
    betCategory: 'Straight',
    closingLine: -115,
    description: 'Nota privada confidencial del usuario',
    tag: 'EstrategiaSecreta',
    ...overrides,
  };
}

describe('publicBankrollProjection', () => {
  it('validates handles strictly and blocks reserved brand/sportsbook/route slugs', () => {
    expect(validatePublicHandle('  @Tipster-MX-01 ')).toEqual({ ok: true, handle: 'tipster-mx-01' });
    expect(validatePublicHandle('ab').ok).toBe(false);
    expect(validatePublicHandle('a'.repeat(25)).ok).toBe(false);
    expect(validatePublicHandle('-bad').ok).toBe(false);
    expect(validatePublicHandle('bad-').ok).toBe(false);
    expect(validatePublicHandle('bad--double').ok).toBe(false);
    expect(validatePublicHandle('bad_under').ok).toBe(false);

    for (const reserved of [
      'admin',
      'vaultkeeper',
      'caliente',
      'bet365',
      'pro',
      'soporte',
      'calculadora-parlay',
    ]) {
      expect(validatePublicHandle(reserved).ok).toBe(false);
    }
  });

  it('strips ALL monetary fields and PII in Units-Only mode and rejects unitValue <= 0', () => {
    const bets = [
      makeBet(1, { betAmount: 5000, odds: 150, result: 'Win', aiVerified: true }),
      makeBet(2, { betAmount: 2500, odds: -110, result: 'Loss' }),
    ];

    expect(() =>
      buildPublicBankrollSnapshot({
        handle: 'metodico-mx',
        displayName: 'Carlos',
        bankrollName: 'Banca Principal',
        strictMode: true,
        strictLockedAt: '2026-01-01T00:00:00Z',
        unitsOnly: true,
        unitValue: 0,
        currency: 'MXN',
        bets,
        ref: baseRef,
      }),
    ).toThrow();

    const snap = buildPublicBankrollSnapshot({
      handle: 'metodico-mx',
      displayName: 'Carlos',
      bankrollName: 'Banca Principal',
      strictMode: true,
      strictLockedAt: '2026-01-01T00:00:00Z',
      unitsOnly: true,
      unitValue: 500,
      currency: 'MXN',
      bets,
      ref: baseRef,
    });

    const serialized = JSON.stringify(snap);
    for (const forbiddenKey of [
      '"betAmount"',
      '"profit"',
      '"netProfit"',
      '"totalRisk"',
      '"currency"',
      '"description"',
      '"tag"',
      '"email"',
      '"uid"',
      '"transactions"',
      'Nota privada',
      'EstrategiaSecreta',
    ]) {
      expect(serialized).not.toContain(forbiddenKey);
    }
    expect(snap.summary.allTime.netUnits).toBe(10); // (+7500 - 2500) / 500 = +10u
    expect(snap.recentPicks[0].stakeUnits).toBe(5);
  });

  it('bounds a 2,500-bet stress fixture with multi-leg Parlays strictly under 60 KB', () => {
    const stressBets: Bet[] = Array.from({ length: 2500 }, (_, i) =>
      makeBet(i + 1, {
        betDate: `2026-${String(((Math.floor(i / 250)) % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
        betCategory: i % 4 === 0 ? 'Parlay' : 'Straight',
        legs:
          i % 4 === 0
            ? Array.from({ length: 12 }, (__, k) => ({
                matchup: `Team A${k} vs Team B${k}`,
                selection: `Over ${200 + k}.5`,
                odds: -110,
                result: 'Win' as const,
              }))
            : undefined,
      }),
    );

    const snap = buildPublicBankrollSnapshot({
      handle: 'whale-50k',
      displayName: 'Apostador 50K',
      bankrollName: 'NBA + NFL',
      strictMode: true,
      strictLockedAt: '2026-06-01T00:00:00Z',
      unitsOnly: true,
      unitValue: 1000,
      currency: 'MXN',
      bets: stressBets,
      ref: baseRef,
    });

    const bytes = Buffer.byteLength(JSON.stringify(snap), 'utf8');
    expect(bytes).toBeLessThan(60_000);
    expect(snap.recentPicks).toHaveLength(50);
    expect(snap.equityCurve.length).toBeLessThanOrEqual(90);
    expect(snap.recentPicks.every((p) => (p.legs?.length ?? 0) <= 10)).toBe(true);
    const monthsInCal = new Set(snap.monthlyCalendar.map((d) => d.date.slice(0, 7)));
    expect(monthsInCal.size).toBeLessThanOrEqual(4);
  });

  it('maintains exact Excel parity for ROI, CLV, Freebet SNR, and MAX(betDate) windows', () => {
    const bets: Bet[] = [
      makeBet(1, { betDate: '2026-11-01', betAmount: 1000, odds: 130, result: 'Win', closingLine: 110 }),
      makeBet(2, { betDate: '2026-12-10', betAmount: 500, odds: 200, result: 'Win', isFreebet: true, closingLine: 180 }),
      makeBet(3, { betDate: '2026-12-25', betAmount: 1000, odds: -110, result: 'Loss', closingLine: -105 }),
      makeBet(4, { betDate: '2026-12-28', betAmount: 1000, odds: -120, result: 'Win', closingLine: -130 }),
      makeBet(5, { betDate: '2026-12-28', betAmount: 500, odds: 100, result: 'Pending', closingLine: null }),
    ];

    const computed = computeBets(bets, baseRef);
    const settled = computed.filter((b) => b.result !== 'Pending');
    const expectedAll = aggregateBucket('All', settled);
    const expected7 = aggregateBucket('7d', settled.filter((b) => b.inLast7Days));
    const expected30 = aggregateBucket('30d', settled.filter((b) => b.inLast30Days));

    const snap = buildPublicBankrollSnapshot({
      handle: 'paridad-excel',
      displayName: 'Test',
      bankrollName: 'Principal',
      strictMode: false,
      unitsOnly: false,
      unitValue: 500,
      currency: 'MXN',
      bets,
      ref: baseRef,
    });

    expect(snap.summary.allTime.roi).toBeCloseTo(expectedAll.roi!, 4);
    expect(snap.summary.allTime.avgClv).toBeCloseTo(expectedAll.clv!, 4);
    expect(snap.summary.allTime.netProfit).toBeCloseTo(expectedAll.profit, 2);
    expect(snap.summary.last7Days.roi).toBeCloseTo(expected7.roi!, 4);
    expect(snap.summary.last30Days.roi).toBeCloseTo(expected30.roi!, 4);
    expect(snap.winStreak).toBe(1);
    expect(snap.latestBetDate).toBe('2026-12-28');
  });
});
