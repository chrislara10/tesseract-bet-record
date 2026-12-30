import { readBets, downloadBets } from './lib/excelClient';
import { useCloudSync } from './hooks/useCloudSync';
import { planImport } from './lib/importPlan';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Camera,
  Check,
  ChevronDown,
  Cloud,
  CreditCard,
  Crown,
  Download,
  Globe,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppState,
  BankrollPrefs,
  BankrollProfile,
  BankrollTransaction,
  Bet,
  BetResult,
  CurrencyCode,
  RefData,
  SportsbookRef,
  UserPlan,
} from './types/bet';
import { computeBets, calcFlatUnitStake, formatCurrency, getCurrentWinStreak } from './lib/betMath';
import type { ShareCardInput } from './lib/shareCard';
import { trackEvent } from './lib/telemetry';
import {
  claimReferralBonusSilently,
  syncPublicBankroll,
  verifyScannedBet,
} from './lib/publicBankrollClient';
import { buildBankrollBySportsbook } from './lib/analytics';
import {
  getBankrollPrefs,
  getCurrency,
  getSeedState,
  loadState,
  saveBankrollPrefs,
  saveState,
  setCurrency,
  setPreferredSportsbook,
} from './lib/storage';
import {
  getLocalMonthlyScanCount,
  incrementLocalMonthlyScanCount,
} from './lib/scanQuota';
import { auth, FUNCTIONS_BASE_URL, isFirebaseConfigured } from './lib/firebase';
import { hasAuthSessionHint, setAuthSessionHint } from './lib/authSessionHint';
import {
  deleteUserBet,
  deleteUserBetsBatch,
  ensureUserProfile,
  getFreeMaxBankrolls,
  getFreeMaxScans,
  isAdminEmail,
  saveGlobalCatalog,
  changeMovement,
  replaceUserBets,
  saveUserBet,
  saveUserBetsBatch,
  saveUserRef,
} from './lib/cloudStore';
import { AuthGate } from './components/AuthGate';
import { InfoModal, type InfoModalTab } from './components/InfoModal';
import { OnboardingModal } from './components/OnboardingModal';
import { PaywallModal, type PaywallReason } from './components/PaywallModal';
import { ConfirmDialog } from './components/ui';

const SummaryView = lazy(() =>
  import('./views/SummaryView').then((m) => ({ default: m.SummaryView })),
);
const BetLogView = lazy(() =>
  import('./views/BetLogView').then((m) => ({ default: m.BetLogView })),
);
const BetModal = lazy(() =>
  import('./components/BetModal').then((m) => ({ default: m.BetModal })),
);
const ShareCardModal = lazy(() =>
  import('./components/ShareCardModal').then((m) => ({ default: m.ShareCardModal })),
);
const DeleteAccountModal = lazy(() =>
  import('./components/DeleteAccountModal').then((m) => ({ default: m.DeleteAccountModal })),
);
const PublicBankrollModal = lazy(() =>
  import('./components/PublicBankrollModal').then((m) => ({ default: m.PublicBankrollModal })),
);
const BankrollTrendedView = lazy(() =>
  import('./views/BankrollTrendedView').then((m) => ({ default: m.BankrollTrendedView })),
);
const LeagueTrendedView = lazy(() =>
  import('./views/LeagueTrendedView').then((m) => ({ default: m.LeagueTrendedView })),
);
const ComparisonView = lazy(() =>
  import('./views/ComparisonView').then((m) => ({ default: m.ComparisonView })),
);
const TeamCompTrendedView = lazy(() =>
  import('./views/TeamCompTrendedView').then((m) => ({ default: m.TeamCompTrendedView })),
);
const RefView = lazy(() =>
  import('./views/RefView').then((m) => ({ default: m.RefView })),
);

type TabId =
  | 'summary'
  | 'betlog'
  | 'bankroll'
  | 'league'
  | 'teams'
  | 'tags'
  | 'teamTrends'
  | 'ref';

const TABS: {
  id: TabId;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'summary', label: 'Summary', shortLabel: 'Inicio' },
  { id: 'betlog', label: 'Bet Log', shortLabel: 'Apuestas' },
  { id: 'bankroll', label: 'Bankroll', shortLabel: 'Bankroll' },
  { id: 'league', label: 'League', shortLabel: 'Ligas' },
  { id: 'teams', label: 'Teams', shortLabel: 'Equipos' },
  { id: 'tags', label: 'Tags', shortLabel: 'Tags' },
  { id: 'teamTrends', label: 'Team Trends', shortLabel: 'Tendencias' },
  { id: 'ref', label: 'Ajustes', shortLabel: 'Ajustes' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState(false);
  const [userPlan, setUserPlan] = useState<UserPlan>('free');
  const [userCreatedAtMs, setUserCreatedAtMs] = useState<number | null>(null);
  const [cloudAiScansUsed, setCloudAiScansUsed] = useState(0);
  const [referralBonusScans, setReferralBonusScans] = useState(0);
  const [strictLockedBankrolls, setStrictLockedBankrolls] = useState<Record<string, string>>({});
  const [showPublicBankrollModal, setShowPublicBankrollModal] = useState(false);
  const [localScansUsed, setLocalScansUsed] = useState(() => getLocalMonthlyScanCount('local'));

  const [state, setState] = useState<AppState>(() => loadState());
  const [activeBankrollId, setActiveBankrollId] = useState('default');
  const [bankrollMenuOpen, setBankrollMenuOpen] = useState(false);
  const [newBankrollName, setNewBankrollName] = useState('');
  const [renamingBankrollId, setRenamingBankrollId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [pendingLocalImport, setPendingLocalImport] = useState<AppState | null>(null);
  const [infoTab, setInfoTab] = useState<InfoModalTab | null>(null);
  const [shareInput, setShareInput] = useState<ShareCardInput | null>(null);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [paywallState, setPaywallState] = useState<{
    reason: PaywallReason;
    onSwitchToManual?: () => void;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'scan'>('manual');
  const [editingBet, setEditingBet] = useState<Bet | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    undoLabel?: string;
    onUndo?: () => void;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone?: 'danger' | 'primary';
    onConfirm: () => void;
  } | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cloudActive = Boolean(isFirebaseConfigured && user && !demoMode);
  const isAdmin = isAdminEmail(user?.email) && Boolean(user?.emailVerified);
  const freeMaxBankrolls = getFreeMaxBankrolls(userCreatedAtMs);
  const freeMaxScans = getFreeMaxScans(userCreatedAtMs) + referralBonusScans;
  const scanUserKey = cloudActive && user ? user.uid : 'local';
  const aiScansUsed = Math.max(cloudAiScansUsed, localScansUsed);

  useEffect(() => {
    setLocalScansUsed(getLocalMonthlyScanCount(scanUserKey));
  }, [scanUserKey]);

  const bankrolls: BankrollProfile[] = useMemo(() => {
    if (state.ref.bankrolls && state.ref.bankrolls.length > 0) {
      return state.ref.bankrolls;
    }
    return [{ id: 'default', name: 'Principal', createdAt: '2026-01-01' }];
  }, [state.ref.bankrolls]);

  const activeBankroll = useMemo(
    () => bankrolls.find((b) => b.id === activeBankrollId) ?? bankrolls[0],
    [bankrolls, activeBankrollId],
  );

  // Per-bankroll sportsbooks isolation (backward-compatible with legacy root ref.sportsbooks)
  const activeRef: RefData = useMemo(() => {
    const profileBooks = activeBankroll?.sportsbooks;
    if (Array.isArray(profileBooks)) {
      return { ...state.ref, sportsbooks: profileBooks };
    }
    return state.ref;
  }, [state.ref, activeBankroll]);

  // Detect post-Stripe Checkout return (?upgrade=success)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('upgrade') === 'success') {
      trackEvent('pro_activated', { source: 'checkout_redirect' });
      notify('¡Bienvenido a VaultKeeper PRO! Tu suscripción se activará en segundos.');
      params.delete('upgrade');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Close header dropdowns and confirm dialog on Escape
  useEffect(() => {
    if (!bankrollMenuOpen && !menuOpen && !accountMenuOpen && !confirmDialog) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setBankrollMenuOpen(false);
        setMenuOpen(false);
        setAccountMenuOpen(false);
        setConfirmDialog(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bankrollMenuOpen, menuOpen, accountMenuOpen, confirmDialog]);

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      setAuthSessionHint(Boolean(nextUser));
      setConfirmDialog(null);
      setPendingLocalImport(null);
      setEditingBet(null);
      setModalOpen(false);
      setShareInput(null);
      setActiveBankrollId('default');
      setToast(null);
      setShowOnboarding(false);
      setUserPlan('free');
      setUserCreatedAtMs(null);
      setCloudAiScansUsed(0);
      setReferralBonusScans(0);
      setStrictLockedBankrolls({});
      setState(nextUser ? { bets: [], ref: getSeedState().ref } : loadState());
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setDemoMode(false);
        void ensureUserProfile(nextUser).catch(() => {
          notify('No se pudo inicializar tu perfil en la nube.');
        });
      }
    });
  }, []);

  useCloudSync({
    cloudActive,
    user,
    setState,
    setUserPlan,
    setUserCreatedAtMs,
    setCloudAiScansUsed,
    setReferralBonusScans,
    setStrictLockedBankrolls,
    setShowOnboarding,
    setPendingLocalImport,
    notify,
  });

  // Persist to localStorage only in local/demo mode
  useEffect(() => {
    if ((!isFirebaseConfigured || demoMode) && !saveState(state)) notify('No se pudo guardar en este dispositivo. Exporta tus datos antes de salir.');
  }, [state, cloudActive, demoMode]);

  function notify(msg: string, undo?: { label: string; onUndo: () => void }) {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message: msg, undoLabel: undo?.label, onUndo: undo?.onUndo });
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      undo ? 5500 : 3200,
    );
  }

  function runCloudSync(promise: Promise<void>, errorMsg: string) {
    setSyncStatus('saving');
    void promise
      .then(() => setSyncStatus('idle'))
      .catch(() => {
        setSyncStatus('error');
        notify(errorMsg);
      });
  }

  const bankrollBets = useMemo(() => {
    const targetId = activeBankroll?.id ?? 'default';
    return state.bets.filter((b) => (b.bankrollId ?? 'default') === targetId);
  }, [state.bets, activeBankroll]);

  const bankrollTransactions = useMemo(() => {
    const targetId = activeBankroll?.id ?? 'default';
    return (state.ref.transactions ?? []).filter((t) => (t.bankrollId ?? 'default') === targetId);
  }, [state.ref.transactions, activeBankroll]);

  const computedBets = useMemo(
    () => computeBets(bankrollBets, activeRef),
    [bankrollBets, activeRef],
  );
  const bankrollSummary = useMemo(
    () => buildBankrollBySportsbook(computedBets, activeRef, bankrollTransactions),
    [computedBets, activeRef, bankrollTransactions],
  );
  const sportsbookBalances = useMemo(
    () =>
      Object.fromEntries(bankrollSummary.rows.map((r) => [r.sportsbook, r.currentBalance])),
    [bankrollSummary.rows],
  );
  const winStreak = useMemo(() => getCurrentWinStreak(computedBets), [computedBets]);
  const activeUnitValue = useMemo(() => {
    const prefs = state.ref.bankrollPrefs ?? getBankrollPrefs();
    return calcFlatUnitStake(bankrollSummary.currentTotal, prefs.unitPct);
  }, [bankrollSummary.currentTotal, state.ref.bankrollPrefs]);

  function openNewBet(mode: 'manual' | 'scan' = 'manual') {
    setEditingBet(null);
    setModalMode(mode);
    setModalOpen(true);
  }

  function handleSaveBet(rawBet: Bet) {
    let isNewBet = false;
    let nextRef: RefData | null = null;
    let savedBet: Bet = rawBet;
    setState((prev) => {
      const targetId = rawBet.bankrollId ?? activeBankroll.id;
      const currentProfile = (prev.ref.bankrolls ?? []).find((b) => b.id === targetId);
      const currentBooks = currentProfile?.sportsbooks ?? prev.ref.sportsbooks;
      const existingBook = rawBet.sportsbook
        ? currentBooks.find((s) => s.name.trim().toLowerCase() === rawBet.sportsbook.trim().toLowerCase())
        : undefined;
      const bet: Bet = existingBook
        ? { ...rawBet, sportsbook: existingBook.name }
        : rawBet;
      savedBet = bet;

      const exists = prev.bets.some((b) => b.id === bet.id);
      isNewBet = !exists;
      const bets = exists
        ? prev.bets.map((b) => (b.id === bet.id ? bet : b))
        : [...prev.bets, bet];

      const tags =
        bet.tag && !prev.ref.tags.includes(bet.tag)
          ? [...prev.ref.tags, bet.tag]
          : prev.ref.tags;
      const hasBook = !bet.sportsbook || Boolean(existingBook);
      const updatedBooks = hasBook
        ? currentBooks
        : [...currentBooks, { name: bet.sportsbook, startingBalance: 0 }];

      if (tags !== prev.ref.tags || !hasBook) {
        const nextBankrolls = (prev.ref.bankrolls ?? []).map((b) =>
          b.id === targetId ? { ...b, sportsbooks: updatedBooks } : b,
        );
        nextRef = {
          ...prev.ref,
          tags,
          sportsbooks: targetId === 'default' || !prev.ref.bankrolls?.length ? updatedBooks : prev.ref.sportsbooks,
          ...(prev.ref.bankrolls?.length ? { bankrolls: nextBankrolls } : {}),
        };
      }
      return { ...prev, bets, ref: nextRef ?? prev.ref };
    });

    if (cloudActive && user) {
      const targetId = savedBet.bankrollId ?? activeBankroll.id;
      const receiptId = savedBet.scanReceiptId;
      runCloudSync(
        saveUserBet(user.uid, savedBet, isNewBet).then(async () => {
          if (isNewBet && receiptId) {
            await verifyScannedBet(savedBet.id, receiptId).catch(() => undefined);
          }
          if (isNewBet) claimReferralBonusSilently();
          if (activeBankroll.publicEnabled && activeBankroll.publicHandle) {
            await syncPublicBankroll(targetId).catch(() => undefined);
          }
        }),
        'No se pudo guardar la apuesta en la nube. Revisa tu conexión.',
      );
      if (nextRef) {
        runCloudSync(
          saveUserRef(user.uid, nextRef),
          'No se pudieron sincronizar tus ajustes en la nube.',
        );
      }
    }

    if (isNewBet) {
      trackEvent('bet_created', {
        mode: modalMode,
        category: savedBet.betCategory,
        legs: savedBet.legs?.length ?? 0,
      });
    }
    setModalOpen(false);
    setEditingBet(null);
    notify(editingBet ? 'Apuesta actualizada' : 'Apuesta guardada');
  }

  function handleSaveBatchBets(rawBets: Bet[]) {
    if (rawBets.length === 0) return;
    let nextRef: RefData | null = null;
    let normalizedBets: Bet[] = [];

    setState((prev) => {
      const targetId = activeBankroll.id;
      const targetProfile = (prev.ref.bankrolls ?? []).find((b) => b.id === targetId);
      let currentBooks = Array.isArray(targetProfile?.sportsbooks)
        ? [...targetProfile.sportsbooks]
        : [...prev.ref.sportsbooks];
      let booksAdded = false;

      normalizedBets = rawBets.map((rawBet) => {
        const cleanBookName = rawBet.sportsbook.trim();
        const existingBook = cleanBookName
          ? currentBooks.find((s) => s.name.toLowerCase() === cleanBookName.toLowerCase())
          : undefined;
        if (existingBook) {
          return { ...rawBet, sportsbook: existingBook.name };
        }
        if (cleanBookName) {
          currentBooks = [...currentBooks, { name: cleanBookName, startingBalance: 0 }];
          booksAdded = true;
        }
        return rawBet;
      });

      if (booksAdded) {
        const nextBankrolls = (prev.ref.bankrolls ?? []).map((b) =>
          b.id === targetId ? { ...b, sportsbooks: currentBooks } : b,
        );
        nextRef = {
          ...prev.ref,
          sportsbooks:
            targetId === 'default' || !prev.ref.bankrolls?.length
              ? currentBooks
              : prev.ref.sportsbooks,
          ...(prev.ref.bankrolls?.length ? { bankrolls: nextBankrolls } : {}),
        };
      }

      return {
        bets: [...prev.bets, ...normalizedBets],
        ref: nextRef ?? prev.ref,
      };
    });

    if (cloudActive && user && normalizedBets.length > 0) {
      runCloudSync(
        saveUserBetsBatch(user.uid, normalizedBets),
        'No se pudo sincronizar el lote de apuestas en la nube.',
      );
      if (nextRef) {
        runCloudSync(
          saveUserRef(user.uid, nextRef),
          'No se pudieron sincronizar tus ajustes en la nube.',
        );
      }
    }

    for (const b of normalizedBets) {
      trackEvent('bet_created', {
        mode: 'scan_batch',
        category: b.betCategory,
        legs: b.legs?.length ?? 0,
      });
    }
    setModalOpen(false);
    setEditingBet(null);
    notify(
      `${normalizedBets.length} ${normalizedBets.length === 1 ? 'apuesta guardada' : 'apuestas guardadas'} en tu Bankroll`,
    );
  }

  function handleDeleteBet(id: string) {
    const deleted = state.bets.find((b) => b.id === id);
    const betBrId = deleted?.bankrollId ?? 'default';
    if (betBrId in strictLockedBankrolls || activeBankroll.strictMode) {
      notify('Modo Estricto activo: los picks de este Bankroll no se pueden eliminar.');
      return;
    }
    setState((prev) => ({
      ...prev,
      bets: prev.bets.filter((b) => b.id !== id),
    }));
    if (cloudActive && user) {
      runCloudSync(
        deleteUserBet(user.uid, id),
        'No se pudo eliminar la apuesta en la nube.',
      );
    }
    notify(
      'Apuesta eliminada',
      deleted
        ? {
            label: 'Deshacer',
            onUndo: () => {
              setState((prev) =>
                prev.bets.some((b) => b.id === deleted.id)
                  ? prev
                  : { ...prev, bets: [...prev.bets, deleted] },
              );
              if (cloudActive && user) {
                runCloudSync(
                  saveUserBet(user.uid, deleted),
                  'No se pudo restaurar la apuesta en la nube.',
                );
              }
            },
          }
        : undefined,
    );
  }

  function handleQuickResult(id: string, result: BetResult) {
    let updated: Bet | null = null;
    setState((prev) => ({
      ...prev,
      bets: prev.bets.map((b) => {
        if (b.id === id) {
          updated = { ...b, result };
          return updated;
        }
        return b;
      }),
    }));
    if (cloudActive && user && updated) {
      const settledBet = updated;
      runCloudSync(
        saveUserBet(user.uid, settledBet, false).then(async () => {
          if (activeBankroll.publicEnabled && activeBankroll.publicHandle) {
            await syncPublicBankroll(activeBankroll.id).catch(() => undefined);
          }
        }),
        'No se pudo actualizar el resultado en la nube.',
      );
    }
  }

  function handleRefChange(ref: RefData) {
    const targetId = activeBankroll.id;
    const existingBankrolls = ref.bankrolls ?? state.ref.bankrolls ?? bankrolls;
    const syncedBankrolls = existingBankrolls.map((b) =>
      b.id === targetId ? { ...b, sportsbooks: ref.sportsbooks } : b,
    );
    const mergedRef: RefData = {
      ...ref,
      sportsbooks: targetId === 'default' ? ref.sportsbooks : state.ref.sportsbooks,
      bankrolls: syncedBankrolls,
    };
    setState((prev) => ({ ...prev, ref: mergedRef }));
    if (cloudActive && user) {
      runCloudSync(
        saveUserRef(user.uid, mergedRef),
        'No se pudieron guardar tus ajustes en la nube.',
      );
    }
  }

  function handleAddTransaction(tx: Omit<BankrollTransaction, 'id' | 'bankrollId'>) {
    if ((state.ref.transactions?.length ?? 0) >= 500) {
      notify('Alcanzaste el límite de 500 movimientos por cuenta.');
      return false;
    }
    const created: BankrollTransaction = {
      ...tx,
      id: `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      bankrollId: activeBankroll.id,
    };
    if (cloudActive && user) {
      runCloudSync(changeMovement(user.uid, created), 'No se pudo guardar el movimiento.');
    } else {
      setState(prev => ({ ...prev, ref: { ...prev.ref, transactions: [...(prev.ref.transactions ?? []), created] } }));
    }
    const label =
      tx.type === 'deposit' ? 'Depósito' : tx.type === 'withdrawal' ? 'Retiro' : 'Bono';
    notify(`${label} de ${formatCurrency(tx.amount)} registrado en ${tx.sportsbook}`);
    return true;
  }

  function handleDeleteTransaction(id: string) {
    const deletedTx = (state.ref.transactions ?? []).find((t) => t.id === id);
    if (cloudActive && user) {
      runCloudSync(changeMovement(user.uid, id), 'No se pudo eliminar el movimiento.');
    } else {
      setState(prev => ({ ...prev, ref: { ...prev.ref, transactions: (prev.ref.transactions ?? []).filter(t => t.id !== id) } }));
    }
    notify(
      'Movimiento eliminado',
      deletedTx
        ? {
            label: 'Deshacer',
            onUndo: () => {
              if (cloudActive && user) {
                runCloudSync(changeMovement(user.uid, deletedTx), 'No se pudo restaurar el movimiento.');
                return;
              }
              setState((prev) => {
                const current = prev.ref.transactions ?? [];
                if (current.some((t) => t.id === deletedTx.id)) return prev;
                const restoredRef: RefData = {
                  ...prev.ref,
                  transactions: [...current, deletedTx],
                };
                return { ...prev, ref: restoredRef };
              });
            },
          }
        : undefined,
    );
  }

  async function handleSaveGlobalCatalog(
    leagues: string[],
    teamsByLeague: Record<string, string[]>,
  ) {
    if (!isAdmin || !user?.email) return;
    try {
      await saveGlobalCatalog({ leagues, teamsByLeague }, user.email);
      notify('Catálogo global actualizado para todos los usuarios');
    } catch {
      notify('No se pudo guardar el catálogo global (verifica reglas en Firestore)');
    }
  }

  function handleCreateBankroll(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newBankrollName.trim();
    if (!cleanName) return;
    if (userPlan !== 'pro' && bankrolls.length >= freeMaxBankrolls) {
      setBankrollMenuOpen(false);
      setPaywallState({ reason: 'bankrolls' });
      return;
    }
    const created: BankrollProfile = {
      id: `br-${Date.now().toString(36)}`,
      name: cleanName.slice(0, 40),
      createdAt: new Date().toISOString().slice(0, 10),
      sportsbooks: activeRef.sportsbooks.map((sb) => ({ name: sb.name, startingBalance: 0 })),
    };
    const nextRef: RefData = {
      ...state.ref,
      bankrolls: [...bankrolls, created],
    };
    setState((prev) => ({ ...prev, ref: nextRef }));
    if (cloudActive && user) {
      runCloudSync(
        saveUserRef(user.uid, nextRef),
        'No se pudo guardar el nuevo bankroll en la nube.',
      );
    }
    setActiveBankrollId(created.id);
    setNewBankrollName('');
    setBankrollMenuOpen(false);
    notify(`Bankroll "${created.name}" creado`);
  }

  function handleRenameBankroll(id: string) {
    const clean = renameDraft.trim().slice(0, 40);
    if (!clean) {
      setRenamingBankrollId(null);
      return;
    }
    const nextBankrolls = bankrolls.map((b) => (b.id === id ? { ...b, name: clean } : b));
    const nextRef: RefData = { ...state.ref, bankrolls: nextBankrolls };
    setState((prev) => ({ ...prev, ref: nextRef }));
    if (cloudActive && user) {
      runCloudSync(
        saveUserRef(user.uid, nextRef),
        'No se pudo renombrar el bankroll en la nube.',
      );
    }
    setRenamingBankrollId(null);
    notify(`Bankroll renombrado a "${clean}"`);
  }

  function handleDeleteBankroll(br: BankrollProfile) {
    if (bankrolls.length <= 1) return;
    setBankrollMenuOpen(false);
    const affectedBets = state.bets.filter((b) => (b.bankrollId ?? 'default') === br.id);
    setConfirmDialog({
      title: `¿Eliminar bankroll "${br.name}"?`,
      message: `Se eliminará este perfil y sus ${affectedBets.length} apuesta(s) y movimientos asociados. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar bankroll',
      tone: 'danger',
      onConfirm: () => {
        const remaining = bankrolls.filter((b) => b.id !== br.id);
        const nextActiveId = activeBankroll.id === br.id ? remaining[0].id : activeBankroll.id;
        const nextRef: RefData = {
          ...state.ref,
          bankrolls: remaining,
          transactions: (state.ref.transactions ?? []).filter(
            (t) => (t.bankrollId ?? 'default') !== br.id,
          ),
        };
        if (cloudActive && user) {
          runCloudSync(replaceUserBets(user.uid, affectedBets, [], nextRef, state.ref.transactions), 'No se pudo eliminar el Bankroll.');
        } else {
          setState(prev => ({ bets: prev.bets.filter(b => (b.bankrollId ?? 'default') !== br.id), ref: nextRef }));
        }
        setActiveBankrollId(nextActiveId);
        setConfirmDialog(null);
        notify(`Bankroll "${br.name}" eliminado`);
      },
    });
  }

  async function handleOpenCustomerPortal() {
    const functionsUrl = FUNCTIONS_BASE_URL;
    if (!functionsUrl || !auth?.currentUser) {
      notify('El portal de suscripción estará disponible al desplegar Cloud Functions.');
      return;
    }
    setPortalLoading(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`${functionsUrl.replace(/\/$/, '')}/createPortalSession`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ returnUrl: window.location.href }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'No se pudo abrir el portal de Stripe.');
      }
      window.location.href = data.url;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al abrir portal de facturación.');
    } finally {
      setPortalLoading(false);
    }
  }

  function handleOnboardingComplete(payload: {
    bankrollName: string;
    sportsbooks: SportsbookRef[];
    prefs: BankrollPrefs;
    currency: CurrencyCode;
  }) {
    const firstBook = payload.sportsbooks[0]?.name ?? '';
    if (firstBook) setPreferredSportsbook(firstBook);
    saveBankrollPrefs(payload.prefs);
    setCurrency(payload.currency);
    const existingBankrolls = state.ref.bankrolls ?? [];
    const targetId = activeBankroll?.id ?? 'default';
    const nextBankrolls: BankrollProfile[] =
      existingBankrolls.length > 0
        ? existingBankrolls.map((b) =>
            b.id === targetId
              ? { ...b, name: payload.bankrollName, sportsbooks: payload.sportsbooks }
              : b,
          )
        : [
            {
              id: 'default',
              name: payload.bankrollName,
              createdAt: new Date().toISOString().slice(0, 10),
              sportsbooks: payload.sportsbooks,
            },
          ];
    const nextRef: RefData = {
      ...state.ref,
      sportsbooks:
        targetId === 'default' || existingBankrolls.length === 0
          ? payload.sportsbooks
          : state.ref.sportsbooks,
      bankrolls: nextBankrolls,
      onboarded: true,
      preferredSportsbook: firstBook || undefined,
      bankrollPrefs: payload.prefs,
      currency: payload.currency,
    };
    setState((prev) => ({ ...prev, ref: nextRef }));
    if (cloudActive && user) {
      runCloudSync(
        saveUserRef(user.uid, nextRef),
        'No se pudieron guardar tus ajustes en la nube.',
      );
    }
    setActiveBankrollId(nextBankrolls.some((b) => b.id === targetId) ? targetId : 'default');
    setShowOnboarding(false);
    trackEvent('onboarding_completed', {
      sportsbookCount: payload.sportsbooks.length,
      unitPct: payload.prefs.unitPct,
      basis: payload.prefs.basis,
    });
    notify('Tu configuración en VaultKeeper está lista');
  }

  const currentImportContext = useRef({ state, user, activeBankroll });
  currentImportContext.current = { state, user, activeBankroll };

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_IMPORT_BYTES) {
      notify('El archivo excede el límite permitido de 10 MB.');
      e.target.value = '';
      setMenuOpen(false);
      return;
    }
    try {
      const imported = await readBets(file, activeRef);
      const { next, old, bets: taggedBets, message } = planImport(
        state, imported, bankrolls, activeBankroll.id, userPlan === 'pro' ? 50 : freeMaxBankrolls,
      );
      setConfirmDialog({
        title: 'Confirmar importación',
        message,
        confirmLabel: 'Reemplazar',
        tone: 'danger',
        onConfirm: async () => {
          setConfirmDialog(null);
          const latest = currentImportContext.current;
          if (latest.state !== state || latest.user !== user || latest.activeBankroll !== activeBankroll) {
            return notify('Los datos cambiaron. Vuelve a elegir el archivo.');
          }
          try {
            if (cloudActive && user) {
              await replaceUserBets(user.uid, old, taggedBets, next.ref, state.ref.transactions);
            } else {
              if (!saveState(next)) throw new Error();
              setState(next);
            }
            notify('Apuestas importadas: ' + taggedBets.length);
          } catch {
            notify('No se pudo guardar la importación. Se conservaron los datos anteriores.');
          }
        },
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Archivo inválido.');
    } finally {
      e.target.value = '';
      setMenuOpen(false);
    }
  }

  if (!authReady && !demoMode) {
    if (hasAuthSessionHint()) {
      return (
        <div className="min-h-screen bg-paper flex items-center justify-center text-sm text-muted">
          Cargando tu cuenta privada...
        </div>
      );
    }
    return <AuthGate onContinueDemo={() => setDemoMode(true)} authInitializing />;
  }

  if (isFirebaseConfigured && !user && !demoMode) {
    return <AuthGate onContinueDemo={() => setDemoMode(true)} />;
  }

  return (
    <div className="relative min-h-screen flex flex-col text-ink pb-20 lg:pb-8">
      {/* Ambient Digital Banking Glow Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 w-[460px] h-[460px] rounded-full bg-[#0052cc]/20 blur-[110px] nb-orb-float"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 -right-24 w-[380px] h-[380px] rounded-full bg-[#6554c0]/20 blur-[110px] nb-orb-float"
      />

      {/* Digital Banking Frosted Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0a1628]/88 backdrop-blur-xl border-b border-rule">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand + Multi-Bankroll Switcher */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0052cc] to-[#6554c0] text-white flex items-center justify-center font-display font-bold text-sm shadow-[0_4px_16px_rgba(0,82,204,0.45)]">
                VK
              </div>
              <div className="leading-tight">
                <div className="font-display font-bold text-base tracking-tight text-ink flex items-center gap-1.5">
                  <span>
                    Vault<span className="nb-gradient-text">Keeper</span>
                  </span>
                  {userPlan === 'pro' && (
                    <span className="px-1.5 py-0.5 rounded-pill text-[9px] font-bold bg-gradient-to-r from-[#0052cc] to-[#6554c0] text-white tracking-wider">
                      PRO
                    </span>
                  )}
                </div>
                <div className="num text-[11px] font-bold text-success">
                  {formatCurrency(bankrollSummary.currentTotal)}
                </div>
              </div>
            </div>

            {/* Bankroll Switcher Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setBankrollMenuOpen((v) => !v);
                  setMenuOpen(false);
                  setAccountMenuOpen(false);
                }}
                aria-expanded={bankrollMenuOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-paper-2/90 border border-rule text-xs font-semibold text-ink-2 hover:text-ink hover:border-white/25 transition-colors cursor-pointer"
                title="Cambiar o crear Bankroll"
              >
                <span className="max-w-[96px] truncate">{activeBankroll.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
              </button>

              {bankrollMenuOpen && (
                <div className="bj-card-solid absolute left-0 mt-2 w-72 p-2.5 z-40 space-y-2">
                  <div className="flex items-center justify-between px-1.5 text-[11px] text-muted">
                    <span className="font-semibold">Mis Bankrolls</span>
                    <span className="num">
                      {userPlan === 'pro'
                        ? `${bankrolls.length} · PRO`
                        : `${bankrolls.length}/${freeMaxBankrolls} gratis`}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {bankrolls.map((br) => {
                      const active = br.id === activeBankroll.id;
                      const isRenaming = renamingBankrollId === br.id;
                      if (isRenaming) {
                        return (
                          <form
                            key={br.id}
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleRenameBankroll(br.id);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              maxLength={40}
                              autoFocus
                              aria-label="Nuevo nombre de bankroll"
                              className="bj-input flex-1 text-xs min-h-[32px] py-1"
                            />
                            <button
                              type="submit"
                              aria-label="Guardar nombre"
                              className="p-1.5 rounded-lg bg-accent text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </form>
                        );
                      }
                      return (
                        <div
                          key={br.id}
                          className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-1.5 transition-colors ${
                            active
                              ? 'bg-accent-soft text-accent-hi border border-accent/35'
                              : 'text-ink-2 hover:bg-paper-2'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveBankrollId(br.id);
                              setBankrollMenuOpen(false);
                            }}
                            className="flex-1 text-left truncate py-0.5 cursor-pointer"
                          >
                            {br.name}
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {active && <span className="text-[10px] mr-1">Activo</span>}
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingBankrollId(br.id);
                                setRenameDraft(br.name);
                              }}
                              aria-label={`Renombrar ${br.name}`}
                              title="Renombrar"
                              className="p-1 rounded-md text-muted hover:text-ink cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {bankrolls.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteBankroll(br)}
                                aria-label={`Eliminar ${br.name}`}
                                title="Eliminar bankroll"
                                className="p-1 rounded-md text-muted hover:text-error cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <form
                    onSubmit={handleCreateBankroll}
                    className="pt-2 border-t border-rule flex items-center gap-1.5"
                  >
                    <input
                      value={newBankrollName}
                      onChange={(e) => setNewBankrollName(e.target.value)}
                      placeholder="Nuevo bankroll..."
                      className="bj-input flex-1 text-xs min-h-[34px] py-1"
                      maxLength={40}
                    />
                    <button
                      type="submit"
                      className="bj-btn-primary text-xs min-h-[34px] px-2.5"
                      title={
                        userPlan !== 'pro' && bankrolls.length >= freeMaxBankrolls
                          ? 'Requiere VaultKeeper PRO'
                          : 'Crear bankroll'
                      }
                    >
                      {userPlan !== 'pro' && bankrolls.length >= freeMaxBankrolls ? (
                        <Crown className="w-3.5 h-3.5 text-[#ffab00]" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </form>
                  {cloudActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setBankrollMenuOpen(false);
                        setShowPublicBankrollModal(true);
                      }}
                      className="mt-2 w-full min-h-[40px] px-3 rounded-xl border border-accent/35 bg-accent-soft/50 hover:bg-accent-soft text-xs font-semibold text-accent-hi flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {activeBankroll.publicEnabled && activeBankroll.publicHandle
                          ? `Público: /b/${activeBankroll.publicHandle}`
                          : 'Compartir Bankroll Público'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Centered Segmented Pill Bar for all 8 tabs (Desktop) */}
          <nav
            className="hidden xl:flex items-center gap-0.5 bg-paper-2 p-1 rounded-pill border border-rule min-w-0"
            aria-label="Pestañas principales"
          >
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-2.5 2xl:px-3 py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-card text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                  {t.id === 'betlog' && (
                    <span className="ml-1.5 num text-[10px] px-1.5 py-0.5 rounded-pill bg-accent-soft text-accent-hi">
                      {bankrollBets.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions: Scan OCR, Datos, + Nueva apuesta */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNewBet('scan')}
              className="bj-btn-secondary hidden sm:inline-flex xl:px-3 2xl:px-4"
              title="Subir o pegar captura de apuesta (OCR gratuito)"
              aria-label="Escanear captura de apuesta"
            >
              <Camera className="w-4 h-4 text-accent" aria-hidden="true" />
              <span className="xl:hidden 2xl:inline">Escanear</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((v) => !v);
                  setAccountMenuOpen(false);
                  setBankrollMenuOpen(false);
                }}
                className="bj-btn-secondary xl:px-3 2xl:px-4"
                title="Importar o exportar datos (.xlsx / .csv)"
                aria-label="Importar o exportar datos"
              >
                <Download className="w-4 h-4 text-muted" aria-hidden="true" />
                <span className="hidden sm:inline xl:hidden 2xl:inline">Datos</span>
              </button>
              {menuOpen && (
                <div className="bj-card-solid absolute right-0 mt-2 w-60 py-1.5 text-sm z-40">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                    <span>Importar .xlsx / .csv</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      try {
                        await downloadBets(state, 'xlsx');
                        notify('Archivo .xlsx exportado');
                      } catch {
                        notify('No se pudo exportar el archivo.');
                      }
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>Exportar a .xlsx</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      try {
                        await downloadBets({ bets: bankrollBets, ref: activeRef }, 'csv');
                        notify('Archivo .csv exportado');
                      } catch {
                        notify('No se pudo exportar el archivo.');
                      }
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>CSV del Bankroll activo</span>
                  </button>
                  <div className="my-1.5 border-t border-rule" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDialog({
                        title: '¿Restaurar datos de ejemplo?',
                        message:
                          'Se cargarán las 45 apuestas de muestra y sus casas de referencia. Si estás en modo nube, esto sobreescribirá tu configuración de referencia.',
                        confirmLabel: 'Restaurar ejemplo',
                        tone: 'primary',
                        onConfirm: () => {
                          const seed = getSeedState();
                          setState(seed);
                          if (cloudActive && user) {
                            runCloudSync(
                              Promise.all([
                                saveUserBetsBatch(user.uid, seed.bets),
                                saveUserRef(user.uid, seed.ref),
                              ]).then(() => undefined),
                              'No se pudo restaurar el ejemplo en la nube.',
                            );
                          }
                          setConfirmDialog(null);
                          notify('Datos de ejemplo restaurados (45 apuestas)');
                        },
                      });
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink-2 hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>Restaurar ejemplo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDialog({
                        title: `¿Vaciar apuestas de "${activeBankroll.name}"?`,
                        message:
                          `Se eliminarán ${bankrollBets.length} apuesta(s) de este bankroll. Tus casas de apuestas y tags permanecerán intactos.`,
                        confirmLabel: 'Vaciar apuestas',
                        tone: 'danger',
                        onConfirm: () => {
                          const targetId = activeBankroll.id;
                          const toDelete = bankrollBets.map((b) => b.id);
                          setState((prev) => ({
                            ...prev,
                            bets: prev.bets.filter((b) => (b.bankrollId ?? 'default') !== targetId),
                          }));
                          if (cloudActive && user && toDelete.length > 0) {
                            runCloudSync(
                              deleteUserBetsBatch(user.uid, toDelete),
                              'No se pudieron eliminar todas las apuestas en la nube.',
                            );
                          }
                          setConfirmDialog(null);
                          notify('Bet Log vaciado (catálogos intactos)');
                        },
                      });
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-error hover:bg-error-soft cursor-pointer whitespace-nowrap"
                  >
                    <Trash className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Vaciar Bet Log</span>
                  </button>
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileImport}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => openNewBet('manual')}
              className="bj-btn-primary"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Nueva apuesta</span>
            </button>

            {/* Account Avatar Menu (Profile, Plan, Onboarding & Sign Out) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen((v) => !v);
                  setMenuOpen(false);
                  setBankrollMenuOpen(false);
                }}
                aria-label="Menú de cuenta"
                title={user?.email || user?.displayName || 'Cuenta'}
                className="relative w-10 h-10 rounded-full bg-gradient-to-br from-[#0052cc] to-[#6554c0] border border-white/20 text-white font-display font-bold text-sm flex items-center justify-center shadow-[0_4px_14px_rgba(0,82,204,0.35)] hover:brightness-110 transition-all cursor-pointer overflow-hidden"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Perfil'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span>
                    {(user?.displayName || user?.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
              </button>

              {accountMenuOpen && (
                <div className="bj-card-solid absolute right-0 mt-2 w-64 py-2 text-sm z-40">
                  <div className="px-4 py-2 border-b border-rule space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-ink truncate">
                        {cloudActive && user
                          ? user.displayName || user.email?.split('@')[0] || 'Mi cuenta'
                          : 'Modo demo local'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-pill text-[10px] font-bold shrink-0 ${
                          userPlan === 'pro'
                            ? 'bg-gradient-to-r from-[#0052cc] to-[#6554c0] text-white'
                            : 'bg-paper-2 text-muted border border-rule'
                        }`}
                      >
                        {userPlan === 'pro' ? 'PRO' : 'GRATIS'}
                      </span>
                    </div>
                    {cloudActive && user?.email && (
                      <div className="text-[11px] text-muted truncate">{user.email}</div>
                    )}
                    <div className="pt-1.5 grid grid-cols-2 gap-1.5 text-[10px]">
                      <div className="rounded-lg bg-paper-2/80 border border-rule px-2 py-1">
                        <div className="text-muted">Bankrolls</div>
                        <div className="num font-bold text-ink">
                          {userPlan === 'pro'
                            ? `${bankrolls.length} · ∞`
                            : `${bankrolls.length}/${freeMaxBankrolls}`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-paper-2/80 border border-rule px-2 py-1">
                        <div className="text-muted">Escaneos/mes</div>
                        <div className="num font-bold text-ink">
                          {userPlan === 'pro'
                            ? `${aiScansUsed} · ∞`
                            : `${aiScansUsed}/${freeMaxScans}`}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setShowOnboarding(true);
                      }}
                      className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-accent-hi shrink-0" aria-hidden="true" />
                      <span>Configurar casas / Bankroll</span>
                    </button>

                    {userPlan !== 'pro' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setPaywallState({ reason: 'upgrade' });
                        }}
                        className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-[#ffab00] font-semibold hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                      >
                        <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Actualizar a VaultKeeper PRO</span>
                      </button>
                    ) : (
                      cloudActive && (
                        <button
                          type="button"
                          disabled={portalLoading}
                          onClick={() => {
                            setAccountMenuOpen(false);
                            void handleOpenCustomerPortal();
                          }}
                          className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          <CreditCard className="w-4 h-4 text-accent-hi shrink-0" aria-hidden="true" />
                          <span>{portalLoading ? 'Abriendo portal...' : 'Gestionar suscripción'}</span>
                        </button>
                      )
                    )}

                    {isFirebaseConfigured && demoMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setDemoMode(false);
                        }}
                        className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-accent-hi font-semibold hover:bg-accent-soft cursor-pointer whitespace-nowrap"
                      >
                        <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Iniciar sesión en la nube</span>
                      </button>
                    )}

                    {cloudActive && user && auth && (
                      <>
                        <div className="my-1 border-t border-rule" />
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setAuthSessionHint(false);
                            setState(getSeedState());
                            void signOut(auth!);
                          }}
                          className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink-2 hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                        >
                          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Cerrar sesión</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setShowDeleteAccount(true);
                          }}
                          className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-error hover:bg-error-soft cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Eliminar mi cuenta</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tablet secondary pill strip (avoids duplicating bottom bar tabs on phones) */}
        <div className="xl:hidden border-t border-rule px-4 py-2 flex items-center gap-1.5 overflow-x-auto bg-paper-2/60">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            const inMobileBottomBar =
              t.id === 'summary' || t.id === 'betlog' || t.id === 'bankroll' || t.id === 'ref';
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-pill text-xs font-semibold shrink-0 whitespace-nowrap transition-colors ${
                  inMobileBottomBar ? 'hidden lg:inline-flex' : 'inline-flex'
                } ${
                  active
                    ? 'bg-accent text-white'
                    : 'bg-card text-muted border border-rule'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {cloudActive && user && pendingLocalImport && (
        <div className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="bj-card p-4 border-accent/35 bg-accent-soft/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-display font-bold text-ink">
                Detectamos {pendingLocalImport.bets.length} apuesta(s) guardadas en modo local
              </div>
              <div className="text-muted">
                ¿Quieres migrarlas a tu cuenta privada en la nube o empezar desde cero?
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const imported = pendingLocalImport;
                  setPendingLocalImport(null);
                  try {
                    await replaceUserBets(user.uid, [], imported.bets, { ...imported.ref, onboarded: true });
                    setShowOnboarding(false);
                    notify('Apuestas migradas: ' + imported.bets.length);
                  } catch {
                    setPendingLocalImport(imported);
                    notify('No se pudieron migrar tus apuestas locales a la nube.');
                  }
                }}
                className="bj-btn-primary text-xs min-h-[34px]"
              >
                Importar a mi cuenta
              </button>
              <button
                type="button"
                onClick={() => setPendingLocalImport(null)}
                className="bj-btn-secondary text-xs min-h-[34px]"
              >
                Empezar desde cero
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invisible backdrop to close open header dropdowns on outside click */}
      {(bankrollMenuOpen || menuOpen || accountMenuOpen) && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20"
          onClick={() => {
            setBankrollMenuOpen(false);
            setMenuOpen(false);
            setAccountMenuOpen(false);
          }}
        />
      )}

      {/* Main Content */}
      <main
        key={activeTab}
        className="relative z-10 flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-6 nb-animate-in"
      >
        <Suspense
          fallback={
            <div className="bj-card p-8 text-center text-xs text-muted">
              Cargando vista...
            </div>
          }
        >
          {activeTab === 'summary' && (
            <SummaryView
              bets={computedBets}
              refData={activeRef}
              transactions={bankrollTransactions}
              onOpenScan={() => openNewBet('scan')}
              onAddBet={() => openNewBet('manual')}
              onShareCalendar={(cal) =>
                setShareInput({
                  ...cal,
                  bankrollName: activeBankroll.name,
                  unitValue: activeUnitValue,
                })
              }
              onShareStreak={(st) =>
                setShareInput({
                  ...st,
                  bankrollName: activeBankroll.name,
                  unitValue: activeUnitValue,
                })
              }
            />
          )}
          {activeTab === 'betlog' && (
            <BetLogView
              bets={computedBets}
              refData={activeRef}
              onAdd={() => openNewBet('manual')}
              onEdit={(bet) => {
                setEditingBet(bet);
                setModalMode('manual');
                setModalOpen(true);
              }}
              onDelete={handleDeleteBet}
              onQuickResult={handleQuickResult}
              onShareBet={(bet) =>
                setShareInput({
                  kind: 'bet',
                  bet,
                  bankrollName: activeBankroll.name,
                  unitValue: activeUnitValue,
                })
              }
            />
          )}
          {activeTab === 'bankroll' && (
            <BankrollTrendedView
              bets={computedBets}
              refData={activeRef}
              transactions={bankrollTransactions}
              onAddTransaction={handleAddTransaction}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}
          {activeTab === 'league' && <LeagueTrendedView bets={computedBets} refData={activeRef} />}
          {activeTab === 'teams' && (
            <ComparisonView mode="team" bets={computedBets} refData={activeRef} />
          )}
          {activeTab === 'tags' && (
            <ComparisonView mode="tag" bets={computedBets} refData={activeRef} />
          )}
          {activeTab === 'teamTrends' && (
            <TeamCompTrendedView bets={computedBets} refData={activeRef} />
          )}
          {activeTab === 'ref' && (
            <RefView
              refData={activeRef}
              onChange={handleRefChange}
              currentBankroll={bankrollSummary.currentTotal}
              sportsbookBalances={sportsbookBalances}
              isAdmin={isAdmin}
              onSaveGlobalCatalog={handleSaveGlobalCatalog}
            />
          )}
        </Suspense>
      </main>

      <footer className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 pb-6 pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-faint">
        <span>VaultKeeper · Diario privado de apuestas</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setInfoTab('privacy')}
            className="hover:text-ink cursor-pointer"
          >
            Privacidad
          </button>
          <button
            type="button"
            onClick={() => setInfoTab('terms')}
            className="hover:text-ink cursor-pointer"
          >
            Términos
          </button>
          <button
            type="button"
            onClick={() => setInfoTab('support')}
            className="hover:text-ink cursor-pointer"
          >
            Soporte
          </button>
        </div>
      </footer>

      {/* Mobile Floating Bottom Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0a1628]/92 backdrop-blur-xl border-t border-rule px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around">
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${activeTab === 'summary' ? 'text-accent-hi' : 'text-muted'}`}
        >
          Inicio
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('betlog')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${activeTab === 'betlog' ? 'text-accent-hi' : 'text-muted'}`}
        >
          Apuestas
        </button>
        <button
          type="button"
          onClick={() => openNewBet('scan')}
          aria-label="Escanear captura de apuesta"
          className="w-12 h-12 -mt-5 rounded-full bg-gradient-to-br from-[#0052cc] to-[#0066ff] text-white flex items-center justify-center shadow-[0_6px_22px_rgba(0,82,204,0.6)] border-4 border-[#0a1628]"
        >
          <Camera className="w-5 h-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bankroll')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${activeTab === 'bankroll' ? 'text-accent-hi' : 'text-muted'}`}
        >
          Bankroll
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ref')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${activeTab === 'ref' ? 'text-accent-hi' : 'text-muted'}`}
        >
          Ajustes
        </button>
      </div>

      {modalOpen && (
        <Suspense fallback={null}>
          <BetModal
            refData={activeRef}
            initialBet={editingBet}
            initialMode={modalMode}
            activeBankrollId={activeBankroll.id}
            currentBankroll={bankrollSummary.currentTotal}
            sportsbookBalances={sportsbookBalances}
            winStreak={winStreak}
            userPlan={userPlan}
            aiScansUsed={aiScansUsed}
            maxFreeScans={freeMaxScans}
            onTicketScanned={() =>
              setLocalScansUsed(incrementLocalMonthlyScanCount(scanUserKey))
            }
            onPaywallRequired={(reason, onSwitchToManual) =>
              setPaywallState({ reason, onSwitchToManual })
            }
            onSave={handleSaveBet}
            onSaveBatch={handleSaveBatchBets}
            onClose={() => {
              setModalOpen(false);
              setEditingBet(null);
            }}
          />
        </Suspense>
      )}

      {showOnboarding && (
        <OnboardingModal
          initialBankrollName={activeBankroll.name}
          initialSportsbooks={activeRef.sportsbooks}
          initialPrefs={state.ref.bankrollPrefs ?? getBankrollPrefs()}
          initialCurrency={state.ref.currency ?? getCurrency()}
          onComplete={handleOnboardingComplete}
          onClose={() => setShowOnboarding(false)}
          onSkipDemo={() => {
            handleRefChange({ ...activeRef, onboarded: true });
            setShowOnboarding(false);
          }}
        />
      )}

      {paywallState && (
        <PaywallModal
          reason={paywallState.reason}
          aiScansUsed={aiScansUsed}
          maxFreeScans={freeMaxScans}
          bankrollCount={bankrolls.length}
          maxFreeBankrolls={freeMaxBankrolls}
          onClose={() => setPaywallState(null)}
          onSwitchToManual={paywallState.onSwitchToManual}
        />
      )}

      {confirmDialog && (
        <ConfirmDialog
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          onConfirm={confirmDialog.onConfirm}
          onCancel={() => setConfirmDialog(null)}
        />
      )}

      {infoTab && (
        <InfoModal tab={infoTab} onChangeTab={setInfoTab} onClose={() => setInfoTab(null)} />
      )}

      {shareInput && (
        <Suspense fallback={null}>
          <ShareCardModal
            input={shareInput}
            onClose={() => setShareInput(null)}
            onNotify={(msg) => notify(msg)}
          />
        </Suspense>
      )}

      {showPublicBankrollModal && cloudActive && (
        <Suspense fallback={null}>
          <PublicBankrollModal
            bankroll={activeBankroll}
            defaultDisplayName={user?.displayName ?? ''}
            unitValue={calcFlatUnitStake(
              bankrollSummary.currentTotal,
              (state.ref.bankrollPrefs ?? getBankrollPrefs()).unitPct,
            )}
            isStrictLocked={activeBankroll.id in strictLockedBankrolls}
            onUpdated={(patch) => {
              const updatedBankrolls = bankrolls.map((b) =>
                b.id === activeBankroll.id ? { ...b, ...patch } : b,
              );
              handleRefChange({ ...activeRef, bankrolls: updatedBankrolls });
            }}
            onOpenRecapCard={(handle, strictMode) => {
              setShowPublicBankrollModal(false);
              const settled = computedBets.filter((b) => b.result !== 'Pending');
              const wins = settled.filter((b) => b.result === 'Win').length;
              const losses = settled.filter((b) => b.result === 'Loss').length;
              const pushes = settled.filter((b) => b.result === 'Push').length;
              const netProfit = settled.reduce((s, b) => s + (b.profit ?? 0), 0);
              const risk = settled.reduce((s, b) => s + (b.isFreebet ? 0 : b.betAmount), 0);
              setShareInput({
                kind: 'recap',
                period: 'monthly',
                periodLabel: activeBankroll.name,
                bankrollName: activeBankroll.name,
                netProfit,
                wins,
                losses,
                pushes,
                roi: risk > 0 ? netProfit / risk : null,
                unitValue: calcFlatUnitStake(
                  bankrollSummary.currentTotal,
                  (state.ref.bankrollPrefs ?? getBankrollPrefs()).unitPct,
                ),
                settledCount: settled.length,
                publicHandle: handle,
                strictMode,
              });
            }}
            onNotify={(msg) => notify(msg)}
            onClose={() => setShowPublicBankrollModal(false)}
          />
        </Suspense>
      )}

      {showDeleteAccount && (
        <Suspense fallback={null}>
          <DeleteAccountModal
            userEmail={user?.email}
            onClose={() => setShowDeleteAccount(false)}
            onDeleted={() => {
              setShowDeleteAccount(false);
              setState(getSeedState());
              notify('Tu cuenta y todos tus datos han sido eliminados.');
            }}
          />
        </Suspense>
      )}

      {syncStatus === 'saving' && !toast && (
        <div className="fixed bottom-20 lg:bottom-5 right-5 z-40 bg-paper-2/90 border border-rule text-[11px] text-muted px-3 py-1.5 rounded-pill shadow">
          Sincronizando...
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 right-5 z-50 bg-obsidian text-[#f4fbfa] border border-obsidian-edge text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-3"
        >
          <span>{toast.message}</span>
          {toast.undoLabel && toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
              className="px-2 py-0.5 rounded-lg bg-accent text-white text-[11px] font-bold hover:brightness-110 cursor-pointer"
            >
              {toast.undoLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
