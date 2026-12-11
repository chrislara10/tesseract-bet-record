import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { Bet, RefData } from '../types/bet';
import { db } from './firebase';

/**
 * Removes undefined values so Firestore writes stay clean and pass strict security rules.
 */
function sanitizeBetForFirestore(bet: Bet): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: bet.id,
    betDate: bet.betDate,
    sportsbook: bet.sportsbook,
    league: bet.league,
    betType: bet.betType,
    team: bet.team ?? '',
    betAmount: bet.betAmount,
    odds: bet.odds,
    result: bet.result,
    gameState: bet.gameState || 'Pregame',
    betCategory: bet.betCategory || 'Straight',
    updatedAt: serverTimestamp(),
  };

  if (bet.opponentOdds !== undefined) out.opponentOdds = bet.opponentOdds;
  if (bet.spread !== undefined) out.spread = bet.spread;
  if (bet.total !== undefined) out.total = bet.total;
  if (bet.overUnder !== undefined) out.overUnder = bet.overUnder;
  if (bet.closingLine !== undefined) out.closingLine = bet.closingLine;
  if (bet.closingTotal !== undefined) out.closingTotal = bet.closingTotal;
  if (bet.closingSpread !== undefined) out.closingSpread = bet.closingSpread;
  if (bet.opponent) out.opponent = bet.opponent;
  if (bet.gameDate) out.gameDate = bet.gameDate;
  if (bet.player) out.player = bet.player;
  if (bet.propTarget) out.propTarget = bet.propTarget;
  if (bet.tag) out.tag = bet.tag;
  if (bet.description) out.description = bet.description;
  if (bet.legs && bet.legs.length > 0) out.legs = bet.legs;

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

export function subscribeUserBets(
  uid: string,
  onData: (bets: Bet[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!db) return () => {};
  const colRef = collection(db, 'users', uid, 'bets');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const rows: Bet[] = snapshot.docs.map((d) => {
        const raw = d.data();
        return {
          id: (raw.id as string) || d.id,
          betDate: String(raw.betDate || ''),
          sportsbook: String(raw.sportsbook || ''),
          league: String(raw.league || ''),
          betType: String(raw.betType || ''),
          team: String(raw.team || ''),
          betAmount: Number(raw.betAmount || 0),
          odds: Number(raw.odds || -110),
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
        };
      });
      rows.sort((a, b) => a.betDate.localeCompare(b.betDate));
      onData(rows);
    },
    (err) => onError?.(err),
  );
}

export async function saveUserBet(uid: string, bet: Bet): Promise<void> {
  if (!db) return;
  const betRef = doc(db, 'users', uid, 'bets', bet.id);
  await setDoc(betRef, sanitizeBetForFirestore(bet));
}

export async function deleteUserBet(uid: string, betId: string): Promise<void> {
  if (!db) return;
  const betRef = doc(db, 'users', uid, 'bets', betId);
  await deleteDoc(betRef);
}

export async function saveUserBetsBatch(uid: string, bets: Bet[]): Promise<void> {
  if (!db) return;
  // Firestore writeBatch limit is 500 ops; chunk safely at 400
  for (let i = 0; i < bets.length; i += 400) {
    const chunk = bets.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const bet of chunk) {
      const betRef = doc(db, 'users', uid, 'bets', bet.id);
      batch.set(betRef, sanitizeBetForFirestore(bet));
    }
    await batch.commit();
  }
}

export function subscribeUserRef(
  uid: string,
  defaultRef: RefData,
  onData: (ref: RefData) => void,
): Unsubscribe {
  if (!db) return () => {};
  const refDoc = doc(db, 'users', uid, 'config', 'ref');
  return onSnapshot(refDoc, (snap) => {
    if (!snap.exists()) {
      onData(defaultRef);
      return;
    }
    const raw = snap.data();
    onData({
      sportsbooks: Array.isArray(raw.sportsbooks) ? raw.sportsbooks : defaultRef.sportsbooks,
      leagues: Array.isArray(raw.leagues) ? raw.leagues : defaultRef.leagues,
      betTypes: Array.isArray(raw.betTypes) ? raw.betTypes : defaultRef.betTypes,
      results: Array.isArray(raw.results) ? raw.results : defaultRef.results,
      gameStates: Array.isArray(raw.gameStates) ? raw.gameStates : defaultRef.gameStates,
      betCategories: Array.isArray(raw.betCategories) ? raw.betCategories : defaultRef.betCategories,
      tags: Array.isArray(raw.tags) ? raw.tags : defaultRef.tags,
      // Keep the 1,765-team static catalog bundled locally to keep Firestore docs tiny (~1 KB)
      teamsByLeague: defaultRef.teamsByLeague,
    });
  });
}

export async function saveUserRef(uid: string, ref: RefData): Promise<void> {
  if (!db) return;
  const refDoc = doc(db, 'users', uid, 'config', 'ref');
  await setDoc(refDoc, {
    sportsbooks: ref.sportsbooks,
    leagues: ref.leagues,
    betTypes: ref.betTypes,
    results: ref.results,
    gameStates: ref.gameStates,
    betCategories: ref.betCategories,
    tags: ref.tags,
    updatedAt: serverTimestamp(),
  });
}
