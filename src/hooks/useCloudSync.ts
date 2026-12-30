import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { User } from 'firebase/auth';
import type { AppState, UserPlan } from '../types/bet';
import { subscribeGlobalCatalog, subscribeUserBets, subscribeUserProfile,
  subscribeUserRef, subscribeUserStrictLocks, subscribeUserUsage } from '../lib/cloudStore';
import { claimReferralBonusSilently } from '../lib/publicBankrollClient';
import { getSeedState, hasCustomLocalState, loadState, saveBankrollPrefs,
  setPreferredSportsbook, setCurrency } from '../lib/storage';

interface SyncOptions {
  cloudActive: boolean;
  user: User | null;
  setState: Dispatch<SetStateAction<AppState>>;
  setUserPlan: (plan: UserPlan) => void;
  setUserCreatedAtMs: (value: number | null) => void;
  setCloudAiScansUsed: (value: number) => void;
  setReferralBonusScans: (value: number) => void;
  setStrictLockedBankrolls: (value: Record<string, string>) => void;
  setShowOnboarding: (value: boolean) => void;
  setPendingLocalImport: (value: AppState) => void;
  notify: (message: string) => void;
}

export function useCloudSync({ cloudActive, user, setState, setUserPlan,
  setUserCreatedAtMs, setCloudAiScansUsed, setReferralBonusScans, setStrictLockedBankrolls,
  setShowOnboarding, setPendingLocalImport, notify }: SyncOptions) {
  // Private per-user Firestore subscriptions when signed in
  useEffect(() => {
    if (!cloudActive || !user) return;
    claimReferralBonusSilently();
    const defaultRef = getSeedState().ref;
    const unsubProfile = subscribeUserProfile(user.uid, (p) => {
      setUserPlan(p.plan);
      if (p.createdAtMs !== undefined) setUserCreatedAtMs(p.createdAtMs);
    });
    const unsubUsage = subscribeUserUsage(user.uid, (scans, bonus) => {
      setCloudAiScansUsed(scans);
      setReferralBonusScans(bonus);
    });
    const unsubStrictLocks = subscribeUserStrictLocks(user.uid, (locked) =>
      setStrictLockedBankrolls(locked),
    );
    const unsubBets = subscribeUserBets(
      user.uid,
      (bets) => setState((prev) => ({ ...prev, bets })),
      () => notify('Error al sincronizar tus apuestas con la nube.'),
    );
    const unsubRef = subscribeUserRef(user.uid, defaultRef, (ref, existsInCloud) => {
      setState((prev) => ({
        ...prev,
        ref: {
          ...ref,
          // Keep any live global catalog leagues/teams already loaded
          leagues: prev.ref.leagues.length > ref.leagues.length ? prev.ref.leagues : ref.leagues,
          teamsByLeague:
            Object.keys(prev.ref.teamsByLeague).length > 0
              ? prev.ref.teamsByLeague
              : ref.teamsByLeague,
        },
      }));
      if (ref.bankrollPrefs) saveBankrollPrefs(ref.bankrollPrefs);
      if (ref.preferredSportsbook) setPreferredSportsbook(ref.preferredSportsbook);
      if (ref.currency) setCurrency(ref.currency);
      if (!existsInCloud || ref.onboarded === false) {
        setShowOnboarding(true);
      }
      if (!existsInCloud && hasCustomLocalState()) {
        const localSaved = loadState();
        if (localSaved.bets.length > 0) {
          setPendingLocalImport(localSaved);
        }
      }
    });
    const unsubCatalog = subscribeGlobalCatalog((catalog) => {
      setState((prev) => ({
        ...prev,
        ref: {
          ...prev.ref,
          leagues: catalog.leagues.length > 0 ? catalog.leagues : prev.ref.leagues,
          teamsByLeague:
            Object.keys(catalog.teamsByLeague).length > 0
              ? { ...prev.ref.teamsByLeague, ...catalog.teamsByLeague }
              : prev.ref.teamsByLeague,
        },
      }));
    });
    return () => {
      unsubProfile();
      unsubUsage();
      unsubStrictLocks();
      unsubBets();
      unsubRef();
      unsubCatalog();
    };
  }, [cloudActive, user]);
}
