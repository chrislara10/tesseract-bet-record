import { describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  cascadeDeletePublicBankrollsService,
  checkHandleAvailabilityService,
  HANDLE_DELETE_COOLDOWN_MS,
  publishBankrollService,
  recordAndClaimReferralBonusService,
  REFERRAL_MONTHLY_CAP_SCANS,
  unpublishBankrollService,
  verifyScannedBetService,
} from '../../../functions/src/publicBankrollService';

class MockFirestore {
  docs = new Map<string, Record<string, unknown>>();

  setRaw(path: string, data: Record<string, unknown>) {
    this.docs.set(path, structuredClone(data));
  }

  getRaw(path: string): Record<string, unknown> | undefined {
    return this.docs.get(path);
  }

  doc(path: string) {
    return {
      path,
      id: path.split('/').pop()!,
      get: async () => {
        const val = this.docs.get(path);
        return {
          id: path.split('/').pop()!,
          exists: val !== undefined,
          data: () => (val ? structuredClone(val) : undefined),
        };
      },
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        if (opts?.merge && this.docs.has(path)) {
          this.docs.set(path, { ...this.docs.get(path)!, ...structuredClone(data) });
        } else {
          this.docs.set(path, structuredClone(data));
        }
      },
      delete: async () => {
        this.docs.delete(path);
      },
    };
  }

  collection(colPath: string) {
    const listDocs = (filterField?: string, filterVal?: unknown, maxLimit?: number) => {
      const prefix = `${colPath}/`;
      const results: Array<{ id: string; data: () => Record<string, unknown> }> = [];
      for (const [k, v] of this.docs.entries()) {
        if (!k.startsWith(prefix)) continue;
        const rest = k.slice(prefix.length);
        if (rest.includes('/')) continue;
        if (filterField && v[filterField] !== filterVal) continue;
        results.push({ id: rest, data: () => structuredClone(v) });
        if (maxLimit && results.length >= maxLimit) break;
      }
      return { docs: results, empty: results.length === 0 };
    };

    return {
      get: async () => listDocs(),
      limit: (n: number) => ({
        get: async () => listDocs(undefined, undefined, n),
      }),
      where: (field: string, _op: string, val: unknown) => ({
        get: async () => listDocs(field, val),
      }),
    };
  }

  async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
    const tx = {
      get: async (ref: { get: () => Promise<unknown> }) => ref.get(),
      create: (ref: { path: string }, data: Record<string, unknown>) => {
        if (this.docs.has(ref.path)) {
          throw new Error(`ALREADY_EXISTS: ${ref.path}`);
        }
        this.docs.set(ref.path, structuredClone(data));
      },
      set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        if (opts?.merge && this.docs.has(ref.path)) {
          this.docs.set(ref.path, { ...this.docs.get(ref.path)!, ...structuredClone(data) });
        } else {
          this.docs.set(ref.path, structuredClone(data));
        }
      },
    };
    return fn(tx);
  }
}

describe('strictModeFunctions (Wave 1B Cloud Function services)', () => {
  it('enforces atomic handle ownership, Free tier 1-handle cap, Strict Mode lock, and unpublish pause', async () => {
    const db = new MockFirestore();
    db.setRaw('users/u1', { displayName: 'Chris', plan: 'free' });
    db.setRaw('users/u1/config/ref', {
      currency: 'MXN',
      sportsbooks: [{ name: 'Caliente', startingBalance: 50_000 }],
      bankrolls: [
        { id: 'default', name: 'Principal' },
        { id: 'nba', name: 'NBA' },
      ],
      bankrollPrefs: { unitPct: 1, basis: 'total', defaultStrategy: 'flat' },
    });
    db.setRaw('users/u1/bets/b1', {
      id: 'b1',
      bankrollId: 'default',
      betDate: '2026-12-28',
      sportsbook: 'Caliente',
      league: 'NBA',
      betType: 'Moneyline',
      team: 'Lakers',
      betAmount: 500,
      odds: 120,
      result: 'Win',
    });

    const pub = await publishBankrollService(db as unknown as Firestore, {
      uid: 'u1',
      bankrollId: 'default',
      handle: 'chris-mx',
      unitsOnly: true,
      strictMode: true,
      nowMs: 1_700_000_000_000,
      serverTimestamp: '2026-12-28T12:00:00Z',
    });
    expect(pub.ok).toBe(true);
    expect(db.getRaw('users/u1/strictLocks/index')).toBeDefined();
    expect(db.getRaw('publicBankrolls/chris-mx')?.status).toBe('active');

    // Another user cannot steal the same handle -> 409
    db.setRaw('users/u2', { displayName: 'Otro', plan: 'free' });
    db.setRaw('users/u2/config/ref', {
      sportsbooks: [{ name: 'Bet365', startingBalance: 10_000 }],
      bankrollPrefs: { unitPct: 1 },
    });
    const collision = await publishBankrollService(db as unknown as Firestore, {
      uid: 'u2',
      bankrollId: 'default',
      handle: 'chris-mx',
      unitsOnly: true,
      strictMode: false,
      nowMs: 1_700_000_000_000,
      serverTimestamp: '2026-12-28T12:00:00Z',
    });
    expect(collision.ok).toBe(false);
    if (!collision.ok) expect(collision.status).toBe(409);

    // Free user cannot publish a 2nd bankroll -> 402
    const secondFree = await publishBankrollService(db as unknown as Firestore, {
      uid: 'u1',
      bankrollId: 'nba',
      handle: 'chris-nba',
      unitsOnly: true,
      strictMode: false,
      nowMs: 1_700_000_000_000,
      serverTimestamp: '2026-12-28T12:00:00Z',
    });
    expect(secondFree.ok).toBe(false);
    if (!secondFree.ok) expect(secondFree.status).toBe(402);

    // Unpublish marks private while keeping handle reserved
    const paused = await unpublishBankrollService(db as unknown as Firestore, 'u1', 'chris-mx');
    expect(paused.ok).toBe(true);
    expect(db.getRaw('publicBankrolls/chris-mx')?.status).toBe('private');
    const avail = await checkHandleAvailabilityService(db as unknown as Firestore, 'chris-mx');
    expect(avail.ok && avail.available).toBe(false);
  });

  it('verifies scanned bets strictly: exact match -> true, edited -> false, post-game strict -> false, dupe hash -> false', async () => {
    const db = new MockFirestore();
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    db.setRaw('users/u1/strictLocks/index', { locked: { default: '2026-12-28T00:00:00Z' } });

    // 1. Exact pre-game Pending match -> aiVerified: true
    db.setRaw('users/u1/bets/b-ok', {
      bankrollId: 'default',
      betDate: '2026-12-30',
      betAmount: 500,
      odds: -110,
      result: 'Pending',
    });
    db.setRaw('users/u1/scanReceipts/r1', {
      imageSha256: 'hash-aaa-111',
      consumed: false,
      expiresAtMs: nowMs + 60_000,
      extracted: { odds: -110, betAmount: 500, result: 'Pending', betDate: '2026-12-30' },
    });
    const res1 = await verifyScannedBetService(db as unknown as Firestore, {
      uid: 'u1',
      betId: 'b-ok',
      scanReceiptId: 'r1',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(res1).toEqual({ ok: true, aiVerified: true, reason: undefined });
    expect(db.getRaw('users/u1/bets/b-ok')?.aiVerified).toBe(true);

    // 2. Replaying same receipt -> 409
    const replay = await verifyScannedBetService(db as unknown as Firestore, {
      uid: 'u1',
      betId: 'b-ok',
      scanReceiptId: 'r1',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.status).toBe(409);

    // 3. Duplicate screenshot hash on new receipt -> aiVerified: false
    db.setRaw('users/u1/bets/b-dupe', {
      bankrollId: 'default',
      betDate: '2026-12-30',
      betAmount: 500,
      odds: -110,
      result: 'Pending',
    });
    db.setRaw('users/u1/scanReceipts/r2', {
      imageSha256: 'hash-aaa-111',
      consumed: false,
      expiresAtMs: nowMs + 60_000,
      extracted: { odds: -110, betAmount: 500, result: 'Pending', betDate: '2026-12-30' },
    });
    const dupe = await verifyScannedBetService(db as unknown as Firestore, {
      uid: 'u1',
      betId: 'b-dupe',
      scanReceiptId: 'r2',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(dupe).toEqual({ ok: true, aiVerified: false, reason: 'DUPLICATE_SLIP_IMAGE' });

    // 4. Tampered odds -> aiVerified: false
    db.setRaw('users/u1/bets/b-edit', {
      bankrollId: 'default',
      betDate: '2026-12-30',
      betAmount: 500,
      odds: 1500,
      result: 'Pending',
    });
    db.setRaw('users/u1/scanReceipts/r3', {
      imageSha256: 'hash-bbb-222',
      consumed: false,
      expiresAtMs: nowMs + 60_000,
      extracted: { odds: -110, betAmount: 500, result: 'Pending', betDate: '2026-12-30' },
    });
    const edited = await verifyScannedBetService(db as unknown as Firestore, {
      uid: 'u1',
      betId: 'b-edit',
      scanReceiptId: 'r3',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(edited).toEqual({ ok: true, aiVerified: false, reason: 'CORE_FIELDS_EDITED' });

    // 5. Post-game settled Win slip on strict bankroll -> aiVerified: false
    db.setRaw('users/u1/bets/b-post', {
      bankrollId: 'default',
      betDate: '2026-12-30',
      betAmount: 500,
      odds: 200,
      result: 'Win',
    });
    db.setRaw('users/u1/scanReceipts/r4', {
      imageSha256: 'hash-ccc-333',
      consumed: false,
      expiresAtMs: nowMs + 60_000,
      extracted: { odds: 200, betAmount: 500, result: 'Win', betDate: '2026-12-30' },
    });
    const postGame = await verifyScannedBetService(db as unknown as Firestore, {
      uid: 'u1',
      betId: 'b-post',
      scanReceiptId: 'r4',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(postGame).toEqual({ ok: true, aiVerified: false, reason: 'POST_GAME_NOT_VERIFIED' });
  });

  it('credits +5 referral bonus scans only on verified email + >=1 bet, blocks self-ref, and enforces +25/mo cap', async () => {
    const db = new MockFirestore();
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    db.setRaw('publicHandles/tipster-mx', { uid: 'referrer-1', bankrollId: 'default' });

    // Self-referral blocked
    db.setRaw('users/referrer-1/bets/b1', { id: 'b1' });
    const selfRef = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
      uid: 'referrer-1',
      emailVerified: true,
      isDisposable: false,
      refHandle: 'tipster-mx',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(selfRef).toEqual({ ok: true, rewarded: false, reason: 'SELF_REFERRAL_BLOCKED' });

    // Unverified email records handle but does NOT credit yet
    const unverified = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
      uid: 'new-1',
      emailVerified: false,
      isDisposable: false,
      refHandle: 'tipster-mx',
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(unverified).toEqual({ ok: true, rewarded: false, reason: 'EMAIL_NOT_VERIFIED' });

    // Verified email with 0 bets -> does NOT credit yet
    const noBets = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
      uid: 'new-1',
      emailVerified: true,
      isDisposable: false,
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(noBets).toEqual({ ok: true, rewarded: false, reason: 'NO_BETS_YET' });

    // Add 1st bet -> credits +5 scans and marks rewarded (idempotent on retry)
    db.setRaw('users/new-1/bets/b1', { id: 'b1' });
    const credited = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
      uid: 'new-1',
      emailVerified: true,
      isDisposable: false,
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(credited).toEqual({ ok: true, rewarded: true, reason: 'CREDITED', bonusScans: 5 });
    expect(db.getRaw('users/referrer-1/usage/2026-12')?.referralBonusScans).toBe(5);

    const retry = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
      uid: 'new-1',
      emailVerified: true,
      isDisposable: false,
      nowMs,
      serverTimestamp: 'TS',
    });
    expect(retry).toEqual({ ok: true, rewarded: false, reason: 'ALREADY_REWARDED' });

    // Cap at +25/month (5 referrals)
    for (let i = 2; i <= 6; i++) {
      db.setRaw(`users/new-${i}/bets/b1`, { id: 'b1' });
      const res = await recordAndClaimReferralBonusService(db as unknown as Firestore, {
        uid: `new-${i}`,
        emailVerified: true,
        isDisposable: false,
        refHandle: 'tipster-mx',
        nowMs,
        serverTimestamp: 'TS',
      });
      if (i <= 5) {
        expect(res.rewarded).toBe(true);
      } else {
        expect(res).toEqual({ ok: true, rewarded: false, reason: 'MONTHLY_CAP_REACHED', bonusScans: 0 });
      }
    }
    expect(db.getRaw('users/referrer-1/usage/2026-12')?.referralBonusScans).toBe(
      REFERRAL_MONTHLY_CAP_SCANS,
    );
  });

  it('cascade-deletes publicBankrolls and tombstones publicHandles for 30 days on deleteMyAccount', async () => {
    const db = new MockFirestore();
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    db.setRaw('publicHandles/tipster-mx', { uid: 'u1', bankrollId: 'default' });
    db.setRaw('publicBankrolls/tipster-mx', { status: 'active', handle: 'tipster-mx' });

    const deleted = await cascadeDeletePublicBankrollsService(
      db as unknown as Firestore,
      'u1',
      nowMs,
      'TS',
    );
    expect(deleted).toEqual(['tipster-mx']);
    expect(db.getRaw('publicBankrolls/tipster-mx')).toBeUndefined();
    expect(db.getRaw('publicHandles/tipster-mx')?.uid).toBeNull();

    // Handle blocked during 30-day cooldown, available after 30 days
    const duringCooldown = await checkHandleAvailabilityService(
      db as unknown as Firestore,
      'tipster-mx',
      nowMs + 1000,
    );
    expect(duringCooldown.ok && duringCooldown.available).toBe(false);

    const afterCooldown = await checkHandleAvailabilityService(
      db as unknown as Firestore,
      'tipster-mx',
      nowMs + HANDLE_DELETE_COOLDOWN_MS + 1000,
    );
    expect(afterCooldown.ok && afterCooldown.available).toBe(true);
  });
});
