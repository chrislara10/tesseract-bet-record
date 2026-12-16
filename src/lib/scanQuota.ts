import type { UserPlan } from '../types/bet';
import { FREE_MAX_AI_SCANS_PER_MONTH, getCurrentMonthKey } from './cloudStore';

const LOCAL_SCANS_PREFIX = 'vaultkeeper.monthly_scans';

export function canScanTicket(
  plan: UserPlan,
  scansUsed: number,
  maxFree = FREE_MAX_AI_SCANS_PER_MONTH,
): boolean {
  if (plan === 'pro') return true;
  const safeUsed = Number.isFinite(scansUsed) && scansUsed > 0 ? Math.floor(scansUsed) : 0;
  return safeUsed < maxFree;
}

export function getRemainingFreeScans(
  plan: UserPlan,
  scansUsed: number,
  maxFree = FREE_MAX_AI_SCANS_PER_MONTH,
): number | null {
  if (plan === 'pro') return null; // unlimited
  const safeUsed = Number.isFinite(scansUsed) && scansUsed > 0 ? Math.floor(scansUsed) : 0;
  return Math.max(0, maxFree - safeUsed);
}

function buildKey(userKey: string, monthKey: string): string {
  const safeUser = (userKey || 'local').trim() || 'local';
  return `${LOCAL_SCANS_PREFIX}.${safeUser}.${monthKey}`;
}

export function getLocalMonthlyScanCount(
  userKey: string,
  monthKey = getCurrentMonthKey(),
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null,
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(buildKey(userKey, monthKey));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function incrementLocalMonthlyScanCount(
  userKey: string,
  monthKey = getCurrentMonthKey(),
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined'
    ? localStorage
    : null,
): number {
  const next = getLocalMonthlyScanCount(userKey, monthKey, storage) + 1;
  if (storage) {
    try {
      storage.setItem(buildKey(userKey, monthKey), String(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
