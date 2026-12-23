import { describe, expect, it } from 'vitest';
import {
  FREE_MAX_AI_SCANS_PER_MONTH,
  FREE_RECURRING_SCANS_PER_MONTH,
  FREE_WELCOME_SCANS_PER_MONTH,
  PRO_FAIR_USE_SCANS_PER_MONTH,
  getFreeMaxScans,
} from '../cloudStore';
import {
  canScanTicket,
  getLocalMonthlyScanCount,
  getMaxFreeScansForUser,
  getRemainingFreeScans,
  incrementLocalMonthlyScanCount,
} from '../scanQuota';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('scanQuota — non-PRO 10 ticket scans per month limit', () => {
  it('allows a free user exactly 10 ticket scans and blocks the 11th attempt', () => {
    const storage = createMemoryStorage();
    const uid = 'user-free-1';
    const month = '2026-12';

    expect(FREE_MAX_AI_SCANS_PER_MONTH).toBe(10);
    expect(getLocalMonthlyScanCount(uid, month, storage)).toBe(0);

    // Scans 1 through 10 must succeed
    for (let attempt = 1; attempt <= 10; attempt++) {
      const usedBefore = getLocalMonthlyScanCount(uid, month, storage);
      expect(canScanTicket('free', usedBefore)).toBe(true);
      expect(getRemainingFreeScans('free', usedBefore)).toBe(11 - attempt);
      const usedAfter = incrementLocalMonthlyScanCount(uid, month, storage);
      expect(usedAfter).toBe(attempt);
    }

    // 11th attempt must be blocked for free users
    const usedAfterTen = getLocalMonthlyScanCount(uid, month, storage);
    expect(usedAfterTen).toBe(10);
    expect(canScanTicket('free', usedAfterTen)).toBe(false);
    expect(getRemainingFreeScans('free', usedAfterTen)).toBe(0);
  });

  it('allows PRO users up to the 500/month Fair-Use cap and hides free counter', () => {
    expect(canScanTicket('pro', 0)).toBe(true);
    expect(canScanTicket('pro', 10)).toBe(true);
    expect(canScanTicket('pro', 11)).toBe(true);
    expect(canScanTicket('pro', 250)).toBe(true);
    expect(canScanTicket('pro', PRO_FAIR_USE_SCANS_PER_MONTH - 1)).toBe(true);
    expect(canScanTicket('pro', PRO_FAIR_USE_SCANS_PER_MONTH)).toBe(false);
    expect(getRemainingFreeScans('pro', 250)).toBeNull();
  });

  it('grants 10 welcome scans in the first 30 days (including end-of-month signups) and 3/month after 30 days', () => {
    const dec30 = Date.parse('2026-12-30T22:00:00Z');
    const jan02 = Date.parse('2027-01-02T12:00:00Z'); // 2.5 days after signup (new calendar month!)
    const feb05 = Date.parse('2027-02-05T12:00:00Z'); // > 30 days after signup

    expect(FREE_WELCOME_SCANS_PER_MONTH).toBe(10);
    expect(FREE_RECURRING_SCANS_PER_MONTH).toBe(3);

    // End-of-month signup still gets full 10 welcome scans on Jan 2
    expect(getFreeMaxScans(dec30, jan02)).toBe(10);
    expect(getMaxFreeScansForUser(dec30, jan02)).toBe(10);
    expect(canScanTicket('free', 9, getMaxFreeScansForUser(dec30, jan02))).toBe(true);
    expect(canScanTicket('free', 10, getMaxFreeScansForUser(dec30, jan02))).toBe(false);

    // After 30 days, recurring free monthly limit drops to 3/month
    const month2Limit = getMaxFreeScansForUser(dec30, feb05);
    expect(month2Limit).toBe(3);
    expect(canScanTicket('free', 2, month2Limit)).toBe(true);
    expect(canScanTicket('free', 3, month2Limit)).toBe(false);
    expect(getRemainingFreeScans('free', 2, month2Limit)).toBe(1);
    expect(getRemainingFreeScans('free', 3, month2Limit)).toBe(0);
  });

  it('resets the monthly free scan counter on a new month and isolates users', () => {
    const storage = createMemoryStorage();

    for (let i = 0; i < 10; i++) {
      incrementLocalMonthlyScanCount('user-a', '2026-12', storage);
    }
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-a', '2026-12', storage))).toBe(false);

    // Next month starts fresh at 0/10
    expect(getLocalMonthlyScanCount('user-a', '2027-01', storage)).toBe(0);
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-a', '2027-01', storage))).toBe(true);

    // Another user in the same month still has 0/10
    expect(getLocalMonthlyScanCount('user-b', '2026-12', storage)).toBe(0);
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-b', '2026-12', storage))).toBe(true);
  });

  it('never throws when globalThis.localStorage getter throws SecurityError', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError: The operation is insecure.');
      },
    });
    try {
      expect(() => getLocalMonthlyScanCount('local', '2026-12')).not.toThrow();
      expect(getLocalMonthlyScanCount('local', '2026-12')).toBe(0);
      expect(() => incrementLocalMonthlyScanCount('local', '2026-12')).not.toThrow();
      expect(incrementLocalMonthlyScanCount('local', '2026-12')).toBe(1);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });
});
