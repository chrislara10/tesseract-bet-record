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

describe('scanQuota — non-PRO 5 ticket scans per month limit', () => {
  it('allows a free user exactly 5 ticket scans and blocks the 6th attempt', () => {
    const storage = createMemoryStorage();
    const uid = 'user-free-1';
    const month = '2026-12';

    expect(FREE_MAX_AI_SCANS_PER_MONTH).toBe(5);
    expect(getLocalMonthlyScanCount(uid, month, storage)).toBe(0);

    // Scans 1 through 5 must succeed
    for (let attempt = 1; attempt <= 5; attempt++) {
      const usedBefore = getLocalMonthlyScanCount(uid, month, storage);
      expect(canScanTicket('free', usedBefore)).toBe(true);
      expect(getRemainingFreeScans('free', usedBefore)).toBe(6 - attempt);
      const usedAfter = incrementLocalMonthlyScanCount(uid, month, storage);
      expect(usedAfter).toBe(attempt);
    }

    // 6th attempt must be blocked for free users
    const usedAfterFive = getLocalMonthlyScanCount(uid, month, storage);
    expect(usedAfterFive).toBe(5);
    expect(canScanTicket('free', usedAfterFive)).toBe(false);
    expect(getRemainingFreeScans('free', usedAfterFive)).toBe(0);
  });

  it('allows PRO users unlimited ticket scans past 5', () => {
    expect(canScanTicket('pro', 0)).toBe(true);
    expect(canScanTicket('pro', 5)).toBe(true);
    expect(canScanTicket('pro', 6)).toBe(true);
    expect(canScanTicket('pro', 250)).toBe(true);
    expect(getRemainingFreeScans('pro', 250)).toBeNull();
  });

  it('resets the monthly free scan counter on a new month and isolates users', () => {
    const storage = createMemoryStorage();

    for (let i = 0; i < 5; i++) {
      incrementLocalMonthlyScanCount('user-a', '2026-12', storage);
    }
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-a', '2026-12', storage))).toBe(false);

    // Next month starts fresh at 0/5
    expect(getLocalMonthlyScanCount('user-a', '2027-01', storage)).toBe(0);
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-a', '2027-01', storage))).toBe(true);

    // Another user in the same month still has 0/5
    expect(getLocalMonthlyScanCount('user-b', '2026-12', storage)).toBe(0);
    expect(canScanTicket('free', getLocalMonthlyScanCount('user-b', '2026-12', storage))).toBe(true);
  });
});
