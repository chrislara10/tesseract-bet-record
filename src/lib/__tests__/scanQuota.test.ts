import { describe, expect, it } from 'vitest';
import { FREE_MAX_AI_SCANS_PER_MONTH } from '../cloudStore';
import {
  canScanTicket,
  getLocalMonthlyScanCount,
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

  it('allows PRO users unlimited ticket scans past 10', () => {
    expect(canScanTicket('pro', 0)).toBe(true);
    expect(canScanTicket('pro', 10)).toBe(true);
    expect(canScanTicket('pro', 11)).toBe(true);
    expect(canScanTicket('pro', 250)).toBe(true);
    expect(getRemainingFreeScans('pro', 250)).toBeNull();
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
});
