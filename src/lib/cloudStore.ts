import {
  collection,
  deleteDoc,
  deleteField,
  runTransaction,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  BankrollPrefs,
  BankrollProfile,
  BankrollTransaction,
  Bet,
  CurrencyCode,
  RefData,
  UserPlan,
} from '../types/bet';
import { db } from './firebase';

export const FREE_MAX_BANKROLLS_BETA = 2;
export const FREE_MAX_BANKROLLS_STANDARD = 1;
export const EARLY_ADOPTER_CUTOFF_MS = Date.parse('2027-04-01T00:00:00Z');
export const FREE_MAX_BANKROLLS = FREE_MAX_BANKROLLS_BETA;
export const FREE_WELCOME_SCANS_PER_MONTH = 10;
export const FREE_RECURRING_SCANS_PER_MONTH = 3;
export const FREE_WELCOME_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const PRO_FAIR_USE_SCANS_PER_MONTH = 500;
export const FREE_MAX_AI_SCANS_PER_MONTH = FREE_WELCOME_SCANS_PER_MONTH;
export const ADMIN_EMAILS = ['chrislara0@gmail.com'] as const;

export function isWelcomeScanPeriod(
  createdAtMs?: number | null,
  nowMs = Date.now(),
): boolean {
  if (typeof createdAtMs !== 'number' || !Number.isFinite(createdAtMs) || createdAtMs <= 0) {
    return true;
  }
  return nowMs - createdAtMs <= FREE_WELCOME_WINDOW_MS;
}

export function getFreeMaxScans(
  createdAtMs?: number | null,
  nowMs = Date.now(),
): number {
  return isWelcomeScanPeriod(createdAtMs, nowMs)
    ? FREE_WELCOME_SCANS_PER_MONTH
    : FREE_RECURRING_SCANS_PER_MONTH;
}

export function isEarlyAdopterTimestamp(createdAtMs?: number | null): boolean {
  const refMs = typeof createdAtMs === 'number' && Number.isFinite(createdAtMs)
    ? createdAtMs
    : Date.now();
  return refMs < EARLY_ADOPTER_CUTOFF_MS;
}

export function getFreeMaxBankrolls(createdAtMs?: number | null): number {
  return isEarlyAdopterTimestamp(createdAtMs)
    ? FREE_MAX_BANKROLLS_BETA
    : FREE_MAX_BANKROLLS_STANDARD;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase() as (typeof ADMIN_EMAILS)[number]);
}

export function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

/**
 * Removes undefined values so Firestore writes stay clean and pass strict security rules.
 */
function sanitizeBetForFirestore(bet: Bet, includeCreatedAt = false): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: bet.id.slice(0, 128),
    betDate: bet.betDate.slice(0, 20),
    sportsbook: bet.sportsbook.slice(0, 60),
    league: bet.league.slice(0, 40),
    betType: bet.betType.slice(0, 40),
    team: (bet.team ?? '').slice(0, 100),
    betAmount: bet.betAmount,
    odds: bet.odds,
    result: bet.result,
    gameState: (bet.gameState || 'Pregame').slice(0, 40),
    betCategory: (bet.betCategory || 'Straight').slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) out.createdAt = serverTimestamp();
  if (bet.bankrollId) out.bankrollId = bet.bankrollId.slice(0, 60);
  if (bet.opponentOdds !== undefined) out.opponentOdds = bet.opponentOdds;
  if (bet.spread !== undefined) out.spread = bet.spread;
  if (bet.total !== undefined) out.total = bet.total;
  if (bet.overUnder !== undefined) out.overUnder = bet.overUnder;
  if (bet.closingLine !== undefined) out.closingLine = bet.closingLine;
  if (bet.closingTotal !== undefined) out.closingTotal = bet.closingTotal;
  if (bet.closingSpread !== undefined) out.closingSpread = bet.closingSpread;
  if (bet.opponent) out.opponent = bet.opponent.slice(0, 100);
  if (bet.gameDate) out.gameDate = bet.gameDate.slice(0, 20);
  if (bet.player) out.player = bet.player.slice(0, 100);
  if (bet.propTarget) out.propTarget = bet.propTarget.slice(0, 100);
  if (bet.tag) out.tag = bet.tag.slice(0, 60);
  if (bet.description) out.description = bet.description.slice(0, 2000);
  if (bet.legs && bet.legs.length > 0) out.legs = bet.legs.slice(0, 25);
  if (typeof bet.isFreebet === 'boolean') out.isFreebet = bet.isFreebet;

  return out;
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!db) return;
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      displayName: (user.displayName || user.email?.split('@')[0] || 'Usuario').slice(0, 80),
      email: (user.email || '').slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(
      userRef,
      {
        displayName: (user.displayName || user.email?.split('@')[0] || 'Usuario').slice(0, 80),
        email: (user.email || '').slice(0, 160),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: {
    plan: UserPlan;
    subscriptionStatus?: string;
    createdAtMs?: number | null;
  }) => void,
): Unsubscribe {
  if (!db) return () => {};
  const userRef = doc(db, 'users', uid);
  return onSnapshot(userRef, (snap) => {
    if (!snap.exists()) {
      onData({ plan: 'free', createdAtMs: null });
      return;
    }
    const raw = snap.data();
    const plan: UserPlan = raw.plan === 'pro' ? 'pro' : 'free';
    const rawCreated = raw.createdAt as { toMillis?: () => number } | undefined;
    const createdAtMs =
      rawCreated && typeof rawCreated.toMillis === 'function' ? rawCreated.toMillis() : null;
    onData({
      plan,
      subscriptionStatus:
        typeof raw.subscriptionStatus === 'string' ? raw.subscriptionStatus : undefined,
      createdAtMs,
    });
  });
}

export function subscribeUserUsage(
  uid: string,
  onData: (aiScans: number, referralBonusScans: number) => void,
): Unsubscribe {
  if (!db) return () => {};
  const usageRef = doc(db, 'users', uid, 'usage', getCurrentMonthKey());
  return onSnapshot(usageRef, (snap) => {
    if (!snap.exists()) {
      onData(0, 0);
      return;
    }
    const raw = snap.data();
    const scans = typeof raw.aiScans === 'number' && Number.isFinite(raw.aiScans) ? raw.aiScans : 0;
    const bonus =
      typeof raw.referralBonusScans === 'number' && Number.isFinite(raw.referralBonusScans)
        ? Math.min(25, Math.max(0, raw.referralBonusScans))
        : 0;
    onData(scans, bonus);
  });
}

export function subscribeUserStrictLocks(
  uid: string,
  onData: (locked: Record<string, string>) => void,
): Unsubscribe {
  if (!db) return () => {};
  const lockRef = doc(db, 'users', uid, 'strictLocks', 'index');
  return onSnapshot(
    lockRef,
    (snap) => {
      if (!snap.exists()) {
        onData({});
        return;
      }
      const rawLocked = snap.data()?.locked as Record<string, unknown> | undefined;
      if (!rawLocked || typeof rawLocked !== 'object') {
        onData({});
        return;
      }
      const parsed: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawLocked)) {
        if (typeof v === 'string') parsed[k] = v;
        else if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
          parsed[k] = (v as { toDate: () => Date }).toDate().toISOString();
        } else {
          parsed[k] = new Date().toISOString();
        }
      }
      onData(parsed);
    },
    () => {
      onData({});
    },
  );
}

export function subscribeUserBets(
  uid: string,
  onData: (bets: Bet[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!db) return () => {};
  const colRef = collection(db, 'users', uid, 'bets');
  let rows: Bet[] = [];
  const compare = (a: Bet,b: Bet) => a.betDate.localeCompare(b.betDate) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const changes = snapshot.docChanges();
      const changed = new Set(changes.map(c => c.doc.id));
      const additions: Bet[] = changes.filter(c => c.type !== 'removed').map(({doc:d}) => {
        const raw = d.data();
        return {
          id: d.id,
          bankrollId: typeof raw.bankrollId === 'string' ? raw.bankrollId : 'default',
          betDate: String(raw.betDate || ''),
          sportsbook: String(raw.sportsbook || ''),
          league: String(raw.league || ''),
          betType: String(raw.betType || ''),
          team: String(raw.team || ''),
          betAmount: Number(raw.betAmount || 0),
          odds: Number(raw.odds ?? 0),
          result: (raw.result as Bet['result']) || 'Pending',
          gameState: String(raw.gameState || 'Pregame'),
          betCategory: String(raw.betCategory || 'Straight'),
          opponentOdds: (raw.opponentOdds as number | null | undefined) ?? null,
          spread: (raw.spread as number | null | undefined) ?? null,
          total: (raw.total as number | null | undefined) ?? null,
          overUnder: (raw.overUnder as Bet['overUnder']) ?? null,
          closingLine: (raw.closingLine as number | null | undefined) ?? null,
          closingTotal: (raw.closingTotal as number | null | undefined) ?? null,
          closingSpread: (raw.closingSpread as number | null | undefined) ?? null,
          opponent: (raw.opponent as string | undefined) ?? '',
          gameDate: (raw.gameDate as string | undefined) ?? '',
          player: (raw.player as string | undefined) ?? '',
          propTarget: (raw.propTarget as string | undefined) ?? '',
          tag: (raw.tag as string | undefined) ?? '',
          description: (raw.description as string | undefined) ?? '',
          legs: Array.isArray(raw.legs) ? (raw.legs as Bet['legs']) : undefined,
          isFreebet: typeof raw.isFreebet === 'boolean' ? raw.isFreebet : undefined,
          aiVerified: typeof raw.aiVerified === 'boolean' ? raw.aiVerified : undefined,
          createdAt:
            raw.createdAt && typeof raw.createdAt === 'object' && 'toDate' in raw.createdAt
              ? (raw.createdAt as { toDate: () => Date }).toDate().toISOString()
              : typeof raw.createdAt === 'string'
                ? raw.createdAt
                : undefined,
        };
      });
      additions.sort(compare);
      const merged: Bet[] = [];
      let i = 0;
      for (const row of rows) {
        if (changed.has(row.id)) continue;
        while (i < additions.length && compare(additions[i], row) < 0) merged.push(additions[i++]);
        merged.push(row);
      }
      rows = merged.concat(additions.slice(i));
      onData(rows);
    },
    (err) => onError?.(err),
  );
}

export async function saveUserBet(uid: string, bet: Bet, isNew = false): Promise<void> {
  if (!db) return;
  const betRef = doc(db, 'users', uid, 'bets', bet.id);
  await setDoc(betRef, sanitizeBetForFirestore(bet, isNew), isNew ? {} : { merge: true });
}

export async function deleteUserBet(uid: string, betId: string): Promise<void> {
  if (!db) return;
  const betRef = doc(db, 'users', uid, 'bets', betId);
  await deleteDoc(betRef);
}

export async function deleteUserBetsBatch(uid: string, betIds: string[]): Promise<void> {
  if (!db || betIds.length === 0) return;
  for (let i = 0; i < betIds.length; i += 400) {
    const chunk = betIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const betId of chunk) {
      const betRef = doc(db, 'users', uid, 'bets', betId);
      batch.delete(betRef);
    }
    await batch.commit();
  }
}

export async function saveUserBetsBatch(uid: string, bets: Bet[]): Promise<void> {
  if (!db) return;
  // Firestore writeBatch limit is 500 ops; chunk safely at 400
  for (let i = 0; i < bets.length; i += 400) {
    const chunk = bets.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const bet of chunk) {
      const betRef = doc(db, 'users', uid, 'bets', bet.id);
      batch.set(betRef, sanitizeBetForFirestore(bet, true));
    }
    await batch.commit();
  }
}

export function subscribeUserRef(
  uid: string,
  defaultRef: RefData,
  onData: (ref: RefData, existsInCloud: boolean) => void,
): Unsubscribe {
  if (!db) return () => {};
  const refDoc = doc(db, 'users', uid, 'config', 'ref');
  let latest: RefData | undefined;
  let exists = false;
  let ledger: BankrollTransaction[] | undefined;
  let ready = false;
  const emit = () => {
    if (latest && ready) onData({ ...latest, transactions: ledger ?? latest.transactions }, exists);
  };
  const stopLedger = onSnapshot(doc(db, 'users', uid, 'config', 'movements'), snap => {
    ledger = snap.data()?.transactions;
    ready = true;
    emit();
  }, () => {
    // Old deployments still read config/ref until the new rules are published.
    ready = true;
    emit();
  });
  const stopRef = onSnapshot(refDoc, (snap) => {
    exists = snap.exists();
    if (!snap.exists()) {
      latest = { ...defaultRef, onboarded: false };
      emit();
      return;
    }
    const raw = snap.data();
    const bankrolls = Array.isArray(raw.bankrolls)
      ? (raw.bankrolls as BankrollProfile[])
      : undefined;
    const bankrollPrefs =
      raw.bankrollPrefs && typeof raw.bankrollPrefs === 'object'
        ? (raw.bankrollPrefs as BankrollPrefs)
        : undefined;
    const transactions = Array.isArray(raw.transactions)
      ? (raw.transactions as BankrollTransaction[])
      : undefined;
    const currency: CurrencyCode | undefined =
      raw.currency === 'MXN' || raw.currency === 'USD' || raw.currency === 'EUR'
        ? raw.currency
        : undefined;
    latest = {
        sportsbooks: Array.isArray(raw.sportsbooks) ? raw.sportsbooks : defaultRef.sportsbooks,
        leagues: Array.isArray(raw.leagues) ? raw.leagues : defaultRef.leagues,
        betTypes: Array.isArray(raw.betTypes) ? raw.betTypes : defaultRef.betTypes,
        results: Array.isArray(raw.results) ? raw.results : defaultRef.results,
        gameStates: Array.isArray(raw.gameStates) ? raw.gameStates : defaultRef.gameStates,
        betCategories: Array.isArray(raw.betCategories) ? raw.betCategories : defaultRef.betCategories,
        tags: Array.isArray(raw.tags) ? raw.tags : defaultRef.tags,
        bankrolls,
        onboarded: typeof raw.onboarded === 'boolean' ? raw.onboarded : true,
        preferredSportsbook:
          typeof raw.preferredSportsbook === 'string' ? raw.preferredSportsbook : undefined,
        bankrollPrefs,
        currency,
        transactions,
        // Keep the 1,765-team static catalog bundled locally to keep Firestore docs tiny (~1 KB)
        teamsByLeague: defaultRef.teamsByLeague,
    };
    emit();
  });
  return () => { stopLedger(); stopRef(); };
}

function ledgerPayload(transactions: BankrollTransaction[]) {
  if (transactions.length > 500) throw new Error('Límite de movimientos');
  return { transactions: transactions.map(({note,...t}) => note ? {...t,note} : t), updatedAt: serverTimestamp() };
}

// Read the latest ledger inside the transaction to preserve concurrent edits from other devices.
export async function changeMovement(uid: string, change: BankrollTransaction | string) {
  if (!db) throw new Error('Sin conexión');
  const ledger = doc(db,'users',uid,'config','movements');
  const config = doc(db,'users',uid,'config','ref');
  await runTransaction(db, async tx => {
    const current = await tx.get(ledger);
    const legacy = current.exists() ? undefined : await tx.get(config);
    const rows: BankrollTransaction[] = current.data()?.transactions ?? legacy?.data()?.transactions ?? [];
    const id = typeof change === 'string' ? change : change.id;
    const next = rows.filter(t => t.id !== id);
    if (typeof change !== 'string') next.push(change);
    tx.set(ledger, ledgerPayload(next));
    if (legacy?.data()?.transactions) {
      tx.update(config, { transactions: deleteField(), updatedAt: serverTimestamp() });
    }
  });
}

export async function saveUserRef(uid: string, ref: RefData): Promise<void> {
  if (!db) return;
  const refDoc = doc(db, 'users', uid, 'config', 'ref');
  await setDoc(refDoc, refPayload(ref), { merge: true });
}

function refPayload(ref: RefData) {
  const payload: Record<string, unknown> = {
    sportsbooks: ref.sportsbooks,
    leagues: ref.leagues,
    betTypes: ref.betTypes,
    results: ref.results,
    gameStates: ref.gameStates,
    betCategories: ref.betCategories,
    tags: ref.tags,
    updatedAt: serverTimestamp(),
  };
  if (Array.isArray(ref.bankrolls)) payload.bankrolls = ref.bankrolls;
  if (typeof ref.onboarded === 'boolean') payload.onboarded = ref.onboarded;
  if (ref.preferredSportsbook) payload.preferredSportsbook = ref.preferredSportsbook;
  if (ref.bankrollPrefs) payload.bankrollPrefs = ref.bankrollPrefs;
  if (ref.currency) payload.currency = ref.currency;
  return payload;
}

// All changes succeed together. Firestore rejects oversized requests without partial deletes.
export async function replaceUserBets(
  uid: string, old: Bet[], next: Bet[], ref: RefData, expectedMovements: BankrollTransaction[] = [],
) {
  if (!db || (!next.length && !old.length && !ref.bankrolls)) throw new Error('Importación no disponible');
  const bets = collection(db, 'users', uid, 'bets');
  const ledger = doc(db, 'users', uid, 'config', 'movements');
  const config = doc(db, 'users', uid, 'config', 'ref');
  const strictLockDoc = doc(db, 'users', uid, 'strictLocks', 'index');
  await runTransaction(db, async tx => {
    const [current, strictSnap] = await Promise.all([tx.get(ledger), tx.get(strictLockDoc)]);
    const lockedMap = (strictSnap.data()?.locked as Record<string, unknown> | undefined) ?? {};
    const touchesStrict = old.some((b) => (b.bankrollId || 'default') in lockedMap);
    if (touchesStrict) {
      throw new Error('No puedes sobrescribir apuestas en un Bankroll con Modo Estricto activo.');
    }
    const source = current.exists() ? current : await tx.get(config);
    const movements: BankrollTransaction[] = source.data()?.transactions ?? [];
    // Movements are immutable. New IDs indicate a concurrent add, delete or restore.
    if (movements.length !== expectedMovements.length ||
        movements.some((m,i) => m.id !== expectedMovements[i].id)) {
      throw new Error('Movimientos modificados en otro dispositivo.');
    }
    for (const bet of old) tx.delete(doc(bets, bet.id));
    for (const bet of next) tx.set(doc(bets, bet.id), sanitizeBetForFirestore(bet, true));
    tx.set(ledger, ledgerPayload(ref.transactions ?? []));
    tx.set(config, refPayload(ref));
  });
}

export interface GlobalSportsCatalog {
  leagues: string[];
  teamsByLeague: Record<string, string[]>;
}

export function subscribeGlobalCatalog(
  onData: (catalog: GlobalSportsCatalog) => void,
): Unsubscribe {
  if (!db) return () => {};
  const catalogRef = doc(db, 'catalog', 'sports');
  return onSnapshot(
    catalogRef,
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data();
      const leagues = Array.isArray(raw.leagues)
        ? raw.leagues.filter((x): x is string => typeof x === 'string')
        : [];
      const teamsByLeague =
        raw.teamsByLeague && typeof raw.teamsByLeague === 'object'
          ? (raw.teamsByLeague as Record<string, string[]>)
          : {};
      if (leagues.length > 0 || Object.keys(teamsByLeague).length > 0) {
        onData({ leagues, teamsByLeague });
      }
    },
    () => {
      // Ignore permission/offline errors gracefully and fall back to bundled seedData catalog
    },
  );
}

export async function saveGlobalCatalog(
  catalog: GlobalSportsCatalog,
  adminEmail: string,
): Promise<void> {
  if (!db) return;
  const catalogRef = doc(db, 'catalog', 'sports');
  await setDoc(catalogRef, {
    leagues: catalog.leagues,
    teamsByLeague: catalog.teamsByLeague,
    updatedBy: adminEmail,
    updatedAt: serverTimestamp(),
  });
}
