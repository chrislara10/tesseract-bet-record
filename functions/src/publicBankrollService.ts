import type { Firestore } from 'firebase-admin/firestore';
import type { CoreBet, CoreCurrencyCode, CoreRefData } from './shared/betMathCore';
import {
  buildPublicBankrollSnapshot,
  validatePublicHandle,
  type PublicBankrollSnapshot,
} from './shared/publicBankrollProjection';

export const FREE_MAX_PUBLIC_BANKROLLS = 1;
export const PRO_MAX_PUBLIC_BANKROLLS = 5;
export const REFERRAL_BONUS_SCANS = 5;
export const REFERRAL_MONTHLY_CAP_SCANS = 25;
export const HANDLE_RENAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const HANDLE_DELETE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const SYNC_RATE_LIMIT_MS = 10_000;
export const SCAN_RECEIPT_TTL_MS = 15 * 60 * 1000;

export interface ServiceErrorResult {
  ok: false;
  status: number;
  code: string;
  error: string;
}

export interface HandleAvailabilityResult {
  ok: true;
  handle: string;
  available: boolean;
  reason?: string;
}

export async function checkHandleAvailabilityService(
  db: Firestore,
  rawHandle: string | null | undefined,
  nowMs = Date.now(),
): Promise<HandleAvailabilityResult | ServiceErrorResult> {
  const checked = validatePublicHandle(rawHandle);
  if (!checked.ok) {
    return { ok: false, status: 400, code: 'INVALID_HANDLE', error: checked.error };
  }
  const snap = await db.doc(`publicHandles/${checked.handle}`).get();
  if (!snap.exists) {
    return { ok: true, handle: checked.handle, available: true };
  }
  const data = snap.data() ?? {};
  const cooldownUntilMs = Number(data.cooldownUntilMs ?? 0);
  if (!data.uid && cooldownUntilMs > 0 && nowMs >= cooldownUntilMs) {
    return { ok: true, handle: checked.handle, available: true };
  }
  return {
    ok: true,
    handle: checked.handle,
    available: false,
    reason: !data.uid ? 'En periodo de enfriamiento temporal.' : 'Ese alias ya está en uso.',
  };
}

function normalizeIsoTimestamp(val: unknown): string | null {
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

async function loadBankrollBetsAndMeta(
  db: Firestore,
  uid: string,
  bankrollId: string,
): Promise<{
  bets: CoreBet[];
  ref: CoreRefData;
  bankrollName: string;
  currency: CoreCurrencyCode;
  unitValue: number;
  displayName: string;
}> {
  const [userSnap, refSnap, betsSnap] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    db.doc(`users/${uid}/config/ref`).get(),
    db.collection(`users/${uid}/bets`).get(),
  ]);

  const userData = userSnap.data() ?? {};
  const refData = refSnap.data() ?? {};
  const rawBankrolls = Array.isArray(refData.bankrolls)
    ? (refData.bankrolls as Array<{ id?: string; name?: string; sportsbooks?: Array<{ name: string; startingBalance: number }> }>)
    : [];
  const bankrollProfile = rawBankrolls.find((b) => b.id === bankrollId);
  const sportsbooks = Array.isArray(bankrollProfile?.sportsbooks)
    ? bankrollProfile.sportsbooks
    : Array.isArray(refData.sportsbooks)
      ? (refData.sportsbooks as Array<{ name: string; startingBalance: number }>)
      : [];

  const bets: CoreBet[] = [];
  for (const docSnap of betsSnap.docs) {
    const d = docSnap.data() as Partial<CoreBet> & { createdAt?: unknown };
    const docBankrollId = typeof d.bankrollId === 'string' && d.bankrollId ? d.bankrollId : 'default';
    if (docBankrollId !== bankrollId) continue;
    if (typeof d.betDate !== 'string' || typeof d.betAmount !== 'number' || typeof d.odds !== 'number') {
      continue;
    }
    bets.push({
      id: typeof d.id === 'string' && d.id ? d.id : docSnap.id,
      bankrollId: docBankrollId,
      betDate: d.betDate,
      sportsbook: String(d.sportsbook ?? 'Sportsbook'),
      league: String(d.league ?? 'Otros'),
      betType: String(d.betType ?? 'Moneyline'),
      team: String(d.team ?? ''),
      betAmount: d.betAmount,
      odds: d.odds,
      result: (d.result as CoreBet['result']) ?? 'Pending',
      gameState: String(d.gameState ?? 'Pregame'),
      betCategory: String(d.betCategory ?? 'Straight'),
      opponentOdds: d.opponentOdds ?? null,
      spread: d.spread ?? null,
      total: d.total ?? null,
      overUnder: d.overUnder ?? null,
      closingLine: d.closingLine ?? null,
      closingTotal: d.closingTotal ?? null,
      closingSpread: d.closingSpread ?? null,
      legs: Array.isArray(d.legs) ? d.legs : undefined,
      isFreebet: Boolean(d.isFreebet),
      aiVerified: Boolean(d.aiVerified),
      createdAt: normalizeIsoTimestamp(d.createdAt) ?? undefined,
    });
  }

  const currency: CoreCurrencyCode =
    refData.currency === 'USD' || refData.currency === 'EUR' ? refData.currency : 'MXN';
  const startingTotal = sportsbooks.reduce((sum, sb) => sum + (Number(sb.startingBalance) || 0), 0);
  const unitPct = Number((refData.bankrollPrefs as { unitPct?: number } | undefined)?.unitPct ?? 1);
  const computedUnit = startingTotal > 0 && unitPct > 0 ? Math.round(startingTotal * (unitPct / 100) * 100) / 100 : 0;

  return {
    bets,
    ref: { sportsbooks },
    bankrollName: String(bankrollProfile?.name || 'Principal'),
    currency,
    unitValue: computedUnit,
    displayName: String(userData.displayName || '').trim(),
  };
}

export interface PublishBankrollParams {
  uid: string;
  bankrollId: string;
  handle: string;
  unitsOnly: boolean;
  unitValueOverride?: number;
  strictMode: boolean;
  displayName?: string;
  nowMs?: number;
  serverTimestamp: unknown;
}

export async function publishBankrollService(
  db: Firestore,
  params: PublishBankrollParams,
): Promise<{ ok: true; snapshot: PublicBankrollSnapshot; url: string } | ServiceErrorResult> {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const checked = validatePublicHandle(params.handle);
  if (!checked.ok) {
    return { ok: false, status: 400, code: 'INVALID_HANDLE', error: checked.error };
  }
  const handle = checked.handle;
  const bankrollId = (params.bankrollId || 'default').trim().slice(0, 60) || 'default';

  const meta = await loadBankrollBetsAndMeta(db, params.uid, bankrollId);
  const effectiveUnitValue =
    typeof params.unitValueOverride === 'number' && Number.isFinite(params.unitValueOverride) && params.unitValueOverride > 0
      ? params.unitValueOverride
      : meta.unitValue;

  if (params.unitsOnly && effectiveUnitValue <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'UNIT_VALUE_REQUIRED',
      error: 'Configura tu valor de unidad (> 0) antes de publicar en modo Solo Unidades.',
    };
  }

  // Atomic transaction: verify tier cap, claim/keep handle, and record irreversible strict lock
  type TxOutcome =
    | { ok: true; strictLockedAtIso: string | null; effectiveStrictMode: boolean; previousHandle: string | null }
    | ServiceErrorResult;

  const existingHandlesSnap = await db.collection('publicHandles').where('uid', '==', params.uid).get();
  const ownedByUser = existingHandlesSnap.docs.map((d) => ({
    handle: d.id,
    data: d.data(),
  }));
  const existingForBankroll = ownedByUser.find((item) => item.data.bankrollId === bankrollId);

  const txOutcome = await db.runTransaction<TxOutcome>(async (tx) => {
    const userRef = db.doc(`users/${params.uid}`);
    const handleRef = db.doc(`publicHandles/${handle}`);
    const strictLockRef = db.doc(`users/${params.uid}/strictLocks/index`);

    const [userSnap, handleSnap, strictSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(handleRef),
      tx.get(strictLockRef),
    ]);

    const isPro = userSnap.exists && userSnap.data()?.plan === 'pro';
    const maxPublic = isPro ? PRO_MAX_PUBLIC_BANKROLLS : FREE_MAX_PUBLIC_BANKROLLS;

    // Check handle availability / ownership
    const isSameHandle = existingForBankroll?.handle === handle;
    if (!isSameHandle) {
      if (handleSnap.exists) {
        const hd = handleSnap.data() ?? {};
        const cooldownUntilMs = Number(hd.cooldownUntilMs ?? 0);
        const expiredTombstone = !hd.uid && cooldownUntilMs > 0 && nowMs >= cooldownUntilMs;
        if (!expiredTombstone) {
          return {
            ok: false,
            status: 409,
            code: 'HANDLE_TAKEN',
            error: 'Ese alias ya está ocupado o en periodo de enfriamiento. Elige otro.',
          };
        }
      }

      if (existingForBankroll) {
        const lastRenamedAtMs = Number(existingForBankroll.data.lastRenamedAtMs ?? 0);
        if (lastRenamedAtMs > 0 && nowMs - lastRenamedAtMs < HANDLE_RENAME_COOLDOWN_MS) {
          return {
            ok: false,
            status: 429,
            code: 'RENAME_COOLDOWN',
            error: 'Solo puedes cambiar el alias de un Bankroll público 1 vez cada 30 días.',
          };
        }
      } else if (ownedByUser.length >= maxPublic) {
        return {
          ok: false,
          status: 402,
          code: 'PUBLIC_BANKROLL_LIMIT',
          error: isPro
            ? `Alcanzaste el límite de ${PRO_MAX_PUBLIC_BANKROLLS} Bankrolls públicos.`
            : 'Tu plan Gratis incluye 1 Bankroll público. Pasa a PRO para publicar hasta 5.',
        };
      }
    }

    // Strict mode is irreversible once locked for a bankroll
    const currentLockedMap =
      (strictSnap.data()?.locked as Record<string, unknown> | undefined) ?? {};
    const existingLockIso = normalizeIsoTimestamp(currentLockedMap[bankrollId]);
    const effectiveStrictMode = Boolean(existingLockIso) || Boolean(params.strictMode);
    const strictLockedAtIso = existingLockIso ?? (params.strictMode ? nowIso : null);

    if (params.strictMode && !existingLockIso) {
      tx.set(
        strictLockRef,
        {
          locked: {
            ...currentLockedMap,
            [bankrollId]: params.serverTimestamp,
          },
          updatedAt: params.serverTimestamp,
        },
        { merge: true },
      );
    }

    const handlePayload = {
      uid: params.uid,
      bankrollId,
      unitsOnly: Boolean(params.unitsOnly),
      unitValueOverride: effectiveUnitValue,
      strictMode: effectiveStrictMode,
      strictLockedAtIso,
      displayName: (params.displayName || meta.displayName || handle).trim().slice(0, 50),
      lastSyncedAtMs: nowMs,
      lastRenamedAtMs: existingForBankroll && !isSameHandle ? nowMs : Number(existingForBankroll?.data.lastRenamedAtMs ?? 0),
      createdAtMs: Number(existingForBankroll?.data.createdAtMs ?? nowMs),
      updatedAt: params.serverTimestamp,
    };

    if (!handleSnap.exists) {
      tx.create(handleRef, handlePayload);
    } else {
      tx.set(handleRef, handlePayload);
    }

    if (existingForBankroll && !isSameHandle) {
      const oldHandleRef = db.doc(`publicHandles/${existingForBankroll.handle}`);
      tx.set(oldHandleRef, {
        uid: null,
        bankrollId: null,
        deletedAtMs: nowMs,
        cooldownUntilMs: nowMs + HANDLE_DELETE_COOLDOWN_MS,
        updatedAt: params.serverTimestamp,
      });
    }

    return {
      ok: true,
      strictLockedAtIso,
      effectiveStrictMode,
      previousHandle: existingForBankroll && !isSameHandle ? existingForBankroll.handle : null,
    };
  });

  if (!txOutcome.ok) return txOutcome;

  if (txOutcome.previousHandle) {
    await db.doc(`publicBankrolls/${txOutcome.previousHandle}`).delete();
  }

  const snapshot = buildPublicBankrollSnapshot({
    handle,
    displayName: params.displayName || meta.displayName || handle,
    bankrollName: meta.bankrollName,
    strictMode: txOutcome.effectiveStrictMode,
    strictLockedAt: txOutcome.strictLockedAtIso,
    unitsOnly: params.unitsOnly,
    unitValue: effectiveUnitValue,
    currency: meta.currency,
    bets: meta.bets,
    ref: meta.ref,
    nowIso,
  });

  await db.doc(`publicBankrolls/${handle}`).set(snapshot);

  return {
    ok: true,
    snapshot,
    url: `https://vaultkeeper.bet/b/${handle}`,
  };
}

export async function unpublishBankrollService(
  db: Firestore,
  uid: string,
  rawHandle: string,
  nowIso = new Date().toISOString(),
): Promise<{ ok: true; handle: string } | ServiceErrorResult> {
  const checked = validatePublicHandle(rawHandle);
  if (!checked.ok) {
    return { ok: false, status: 400, code: 'INVALID_HANDLE', error: checked.error };
  }
  const handleRef = db.doc(`publicHandles/${checked.handle}`);
  const handleSnap = await handleRef.get();
  if (!handleSnap.exists || handleSnap.data()?.uid !== uid) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'No eres dueño de ese Bankroll público.' };
  }

  // Keep handle reserved under owner while stripping all public metrics cleanly
  await db.doc(`publicBankrolls/${checked.handle}`).set({
    status: 'private',
    handle: checked.handle,
    updatedAt: nowIso,
  });
  return { ok: true, handle: checked.handle };
}

export async function syncPublicBankrollService(
  db: Firestore,
  uid: string,
  bankrollId: string,
  nowMs = Date.now(),
): Promise<{ ok: true; synced: boolean; handle?: string } | ServiceErrorResult> {
  const targetBankrollId = (bankrollId || 'default').trim().slice(0, 60) || 'default';
  const handlesSnap = await db.collection('publicHandles').where('uid', '==', uid).get();
  const match = handlesSnap.docs.find((d) => d.data().bankrollId === targetBankrollId);
  if (!match) {
    return { ok: true, synced: false };
  }

  const handle = match.id;
  const hd = match.data();
  const pubSnap = await db.doc(`publicBankrolls/${handle}`).get();
  if (pubSnap.exists && pubSnap.data()?.status === 'private') {
    return { ok: true, synced: false, handle };
  }

  const lastSyncedAtMs = Number(hd.lastSyncedAtMs ?? 0);
  if (lastSyncedAtMs > 0 && nowMs - lastSyncedAtMs < SYNC_RATE_LIMIT_MS) {
    return { ok: true, synced: false, handle };
  }

  const meta = await loadBankrollBetsAndMeta(db, uid, targetBankrollId);
  const unitValue = Number(hd.unitValueOverride ?? meta.unitValue ?? 0);
  const unitsOnly = hd.unitsOnly !== false;
  if (unitsOnly && unitValue <= 0) {
    return { ok: true, synced: false, handle };
  }

  const snapshot = buildPublicBankrollSnapshot({
    handle,
    displayName: String(hd.displayName || meta.displayName || handle),
    bankrollName: meta.bankrollName,
    strictMode: Boolean(hd.strictMode),
    strictLockedAt: typeof hd.strictLockedAtIso === 'string' ? hd.strictLockedAtIso : null,
    unitsOnly,
    unitValue,
    currency: meta.currency,
    bets: meta.bets,
    ref: meta.ref,
    nowIso: new Date(nowMs).toISOString(),
  });

  await Promise.all([
    db.doc(`publicBankrolls/${handle}`).set(snapshot),
    db.doc(`publicHandles/${handle}`).set({ lastSyncedAtMs: nowMs }, { merge: true }),
  ]);

  return { ok: true, synced: true, handle };
}

export interface VerifyScannedBetParams {
  uid: string;
  betId: string;
  scanReceiptId: string;
  nowMs?: number;
  serverTimestamp: unknown;
}

export async function verifyScannedBetService(
  db: Firestore,
  params: VerifyScannedBetParams,
): Promise<{ ok: true; aiVerified: boolean; reason?: string } | ServiceErrorResult> {
  const nowMs = params.nowMs ?? Date.now();
  const receiptId = params.scanReceiptId.trim().slice(0, 80);
  const betId = params.betId.trim().slice(0, 128);
  if (!receiptId || !betId) {
    return { ok: false, status: 400, code: 'INVALID_PARAMS', error: 'Faltan betId o scanReceiptId.' };
  }

  const receiptRef = db.doc(`users/${params.uid}/scanReceipts/${receiptId}`);
  const betRef = db.doc(`users/${params.uid}/bets/${betId}`);
  const strictLockRef = db.doc(`users/${params.uid}/strictLocks/index`);

  return db.runTransaction(async (tx) => {
    const [receiptSnap, betSnap, strictSnap] = await Promise.all([
      tx.get(receiptRef),
      tx.get(betRef),
      tx.get(strictLockRef),
    ]);

    if (!receiptSnap.exists) {
      return { ok: false, status: 404, code: 'RECEIPT_NOT_FOUND', error: 'Recibo de escaneo no encontrado.' };
    }
    if (!betSnap.exists) {
      return { ok: false, status: 404, code: 'BET_NOT_FOUND', error: 'Apuesta no encontrada.' };
    }

    const r = receiptSnap.data() ?? {};
    if (r.consumed === true) {
      return { ok: false, status: 409, code: 'RECEIPT_ALREADY_USED', error: 'Este recibo ya fue utilizado.' };
    }
    const expiresAtMs = Number(r.expiresAtMs ?? 0);
    if (expiresAtMs > 0 && nowMs > expiresAtMs) {
      return { ok: false, status: 410, code: 'RECEIPT_EXPIRED', error: 'El recibo de escaneo expiró.' };
    }

    const bet = betSnap.data() ?? {};
    const bankrollId = typeof bet.bankrollId === 'string' && bet.bankrollId ? bet.bankrollId : 'default';
    const imageSha256 = String(r.imageSha256 ?? '');
    const hashDocRef = db.doc(`users/${params.uid}/scanReceipts/hash_${bankrollId}_${imageSha256.slice(0, 32)}`);
    const hashSnap = imageSha256 ? await tx.get(hashDocRef) : null;

    if (hashSnap?.exists) {
      tx.set(receiptRef, { consumed: true, consumedAtMs: nowMs }, { merge: true });
      return {
        ok: true,
        aiVerified: false,
        reason: 'DUPLICATE_SLIP_IMAGE',
      };
    }

    const lockedMap = (strictSnap.data()?.locked as Record<string, unknown> | undefined) ?? {};
    const isStrict = bankrollId in lockedMap;

    const extracted = (r.extracted ?? {}) as {
      odds?: number;
      betAmount?: number;
      result?: string;
      betDate?: string;
    };

    const oddsMatch =
      typeof extracted.odds === 'number' &&
      typeof bet.odds === 'number' &&
      Math.abs(extracted.odds - bet.odds) < 0.01;
    const stakeMatch =
      typeof extracted.betAmount === 'number' &&
      typeof bet.betAmount === 'number' &&
      Math.abs(extracted.betAmount - bet.betAmount) < 0.01;
    const resultMatch = typeof extracted.result === 'string' && extracted.result === bet.result;
    const dateMatch = !extracted.betDate || extracted.betDate === bet.betDate;

    // Never stamp post-game settled slips as AI-verified in Strict Mode (or when already settled)
    const isPreGamePending = bet.result === 'Pending';
    const exactMatch = oddsMatch && stakeMatch && resultMatch && dateMatch;
    const aiVerified = exactMatch && (!isStrict || isPreGamePending);

    tx.set(receiptRef, { consumed: true, consumedAtMs: nowMs, betId, aiVerified }, { merge: true });
    if (aiVerified && imageSha256) {
      tx.set(hashDocRef, { betId, bankrollId, createdAtMs: nowMs });
    }
    tx.set(
      betRef,
      {
        aiVerified,
        updatedAt: params.serverTimestamp,
      },
      { merge: true },
    );

    return {
      ok: true,
      aiVerified,
      reason: aiVerified ? undefined : exactMatch ? 'POST_GAME_NOT_VERIFIED' : 'CORE_FIELDS_EDITED',
    };
  });
}

export interface ClaimReferralParams {
  uid: string;
  emailVerified: boolean;
  isDisposable: boolean;
  refHandle?: string | null;
  nowMs?: number;
  serverTimestamp: unknown;
}

export async function recordAndClaimReferralBonusService(
  db: Firestore,
  params: ClaimReferralParams,
): Promise<{ ok: true; rewarded: boolean; reason: string; bonusScans?: number }> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.isDisposable) {
    return { ok: true, rewarded: false, reason: 'DISPOSABLE_EMAIL' };
  }

  const refMetaRef = db.doc(`users/${params.uid}/referral/meta`);
  const existingMetaSnap = await refMetaRef.get();
  const existingMeta = existingMetaSnap.data() ?? {};

  if (existingMeta.rewarded === true) {
    return { ok: true, rewarded: false, reason: 'ALREADY_REWARDED' };
  }

  let handle: string | null =
    typeof existingMeta.referredByHandle === 'string' ? existingMeta.referredByHandle : null;

  if (!handle && params.refHandle) {
    const checked = validatePublicHandle(params.refHandle);
    if (checked.ok) {
      handle = checked.handle;
      await refMetaRef.set(
        {
          referredByHandle: handle,
          recordedAtMs: nowMs,
          rewarded: false,
          updatedAt: params.serverTimestamp,
        },
        { merge: true },
      );
    }
  }

  if (!handle) {
    return { ok: true, rewarded: false, reason: 'NO_REFERRAL' };
  }
  if (!params.emailVerified) {
    return { ok: true, rewarded: false, reason: 'EMAIL_NOT_VERIFIED' };
  }

  const betsSnap = await db.collection(`users/${params.uid}/bets`).limit(1).get();
  if (betsSnap.empty) {
    return { ok: true, rewarded: false, reason: 'NO_BETS_YET' };
  }

  const handleSnap = await db.doc(`publicHandles/${handle}`).get();
  const referrerUid = typeof handleSnap.data()?.uid === 'string' ? String(handleSnap.data()?.uid) : '';
  if (!referrerUid) {
    return { ok: true, rewarded: false, reason: 'HANDLE_NOT_FOUND' };
  }
  if (referrerUid === params.uid) {
    return { ok: true, rewarded: false, reason: 'SELF_REFERRAL_BLOCKED' };
  }

  const monthKey = new Date(nowMs).toISOString().slice(0, 7);
  const referrerUsageRef = db.doc(`users/${referrerUid}/usage/${monthKey}`);

  return db.runTransaction(async (tx) => {
    const [metaSnap, usageSnap] = await Promise.all([tx.get(refMetaRef), tx.get(referrerUsageRef)]);
    if (metaSnap.data()?.rewarded === true) {
      return { ok: true, rewarded: false, reason: 'ALREADY_REWARDED' };
    }

    const currentBonus = Number(usageSnap.data()?.referralBonusScans ?? 0);
    const remainingCap = Math.max(0, REFERRAL_MONTHLY_CAP_SCANS - currentBonus);
    const grant = Math.min(REFERRAL_BONUS_SCANS, remainingCap);

    tx.set(
      refMetaRef,
      {
        referredByHandle: handle,
        referrerUid,
        rewarded: true,
        rewardedAtMs: nowMs,
        grantedScans: grant,
        updatedAt: params.serverTimestamp,
      },
      { merge: true },
    );

    if (grant > 0) {
      tx.set(
        referrerUsageRef,
        {
          referralBonusScans: currentBonus + grant,
          updatedAt: params.serverTimestamp,
        },
        { merge: true },
      );
      return { ok: true, rewarded: true, reason: 'CREDITED', bonusScans: grant };
    }

    return { ok: true, rewarded: false, reason: 'MONTHLY_CAP_REACHED', bonusScans: 0 };
  });
}

export async function cascadeDeletePublicBankrollsService(
  db: Firestore,
  uid: string,
  nowMs = Date.now(),
  serverTimestamp?: unknown,
): Promise<string[]> {
  const handlesSnap = await db.collection('publicHandles').where('uid', '==', uid).get();
  const deletedHandles: string[] = [];

  for (const handleDoc of handlesSnap.docs) {
    const handle = handleDoc.id;
    deletedHandles.push(handle);
    await db.doc(`publicBankrolls/${handle}`).delete();
    await db.doc(`publicHandles/${handle}`).set({
      uid: null,
      bankrollId: null,
      deletedAtMs: nowMs,
      cooldownUntilMs: nowMs + HANDLE_DELETE_COOLDOWN_MS,
      ...(serverTimestamp !== undefined ? { updatedAt: serverTimestamp } : {}),
    });
  }

  return deletedHandles;
}
