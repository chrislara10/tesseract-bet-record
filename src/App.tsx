import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Camera,
  ChevronDown,
  Cloud,
  Crown,
  Download,
  LogOut,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash,
  Upload,
} from 'lucide-react';
import type {
  AppState,
  BankrollPrefs,
  BankrollProfile,
  BankrollTransaction,
  Bet,
  BetResult,
  RefData,
  SportsbookRef,
  UserPlan,
} from './types/bet';
import { computeBets, formatCurrency, getCurrentWinStreak } from './lib/betMath';
import { buildBankrollBySportsbook } from './lib/analytics';
import {
  clearBetsOnly,
  getSeedState,
  loadState,
  saveBankrollPrefs,
  saveState,
  setPreferredSportsbook,
} from './lib/storage';
import {
  getLocalMonthlyScanCount,
  incrementLocalMonthlyScanCount,
} from './lib/scanQuota';
import { exportToCsv, exportToXlsx, parseWorkbookBuffer } from './lib/excelIO';
import { auth, isFirebaseConfigured } from './lib/firebase';
import {
  deleteUserBet,
  ensureUserProfile,
  FREE_MAX_AI_SCANS_PER_MONTH,
  getFreeMaxBankrolls,
  isAdminEmail,
  saveGlobalCatalog,
  saveUserBet,
  saveUserBetsBatch,
  saveUserRef,
  subscribeGlobalCatalog,
  subscribeUserBets,
  subscribeUserProfile,
  subscribeUserRef,
  subscribeUserUsage,
} from './lib/cloudStore';
import { AuthGate } from './components/AuthGate';
import { BetModal } from './components/BetModal';
import { OnboardingModal } from './components/OnboardingModal';
import { PaywallModal, type PaywallReason } from './components/PaywallModal';
import { SummaryView } from './views/SummaryView';
import { BetLogView } from './views/BetLogView';
import { BankrollTrendedView } from './views/BankrollTrendedView';
import { LeagueTrendedView } from './views/LeagueTrendedView';
import { ComparisonView } from './views/ComparisonView';
import { TeamCompTrendedView } from './views/TeamCompTrendedView';
import { RefView } from './views/RefView';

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
  const [localScansUsed, setLocalScansUsed] = useState(() => getLocalMonthlyScanCount('local'));

  const [state, setState] = useState<AppState>(() => loadState());
  const [activeBankrollId, setActiveBankrollId] = useState('default');
  const [bankrollMenuOpen, setBankrollMenuOpen] = useState(false);
  const [newBankrollName, setNewBankrollName] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [paywallState, setPaywallState] = useState<{
    reason: PaywallReason;
    onFallbackLocalOcr?: () => void;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'scan'>('manual');
  const [editingBet, setEditingBet] = useState<Bet | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cloudActive = Boolean(isFirebaseConfigured && user && !demoMode);
  const isAdmin = isAdminEmail(user?.email);
  const freeMaxBankrolls = getFreeMaxBankrolls(userCreatedAtMs);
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

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setDemoMode(false);
        void ensureUserProfile(nextUser);
      } else {
        setUserPlan('free');
        setUserCreatedAtMs(null);
        setCloudAiScansUsed(0);
        setShowOnboarding(false);
      }
    });
  }, []);

  // Private per-user Firestore subscriptions when signed in
  useEffect(() => {
    if (!cloudActive || !user) return;
    const defaultRef = getSeedState().ref;
    const unsubProfile = subscribeUserProfile(user.uid, (p) => {
      setUserPlan(p.plan);
      if (p.createdAtMs !== undefined) setUserCreatedAtMs(p.createdAtMs);
    });
    const unsubUsage = subscribeUserUsage(user.uid, (scans) => setCloudAiScansUsed(scans));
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
      if (!existsInCloud || ref.onboarded === false) {
        setShowOnboarding(true);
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
      unsubBets();
      unsubRef();
      unsubCatalog();
    };
  }, [cloudActive, user]);

  // Persist to localStorage only in local/demo mode
  useEffect(() => {
    if (!cloudActive) saveState(state);
  }, [state, cloudActive]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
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
    () => computeBets(bankrollBets, state.ref),
    [bankrollBets, state.ref],
  );
  const bankrollSummary = useMemo(
    () => buildBankrollBySportsbook(computedBets, state.ref, bankrollTransactions),
    [computedBets, state.ref, bankrollTransactions],
  );
  const sportsbookBalances = useMemo(
    () =>
      Object.fromEntries(bankrollSummary.rows.map((r) => [r.sportsbook, r.currentBalance])),
    [bankrollSummary.rows],
  );
  const winStreak = useMemo(() => getCurrentWinStreak(computedBets), [computedBets]);

  function openNewBet(mode: 'manual' | 'scan' = 'manual') {
    setEditingBet(null);
    setModalMode(mode);
    setModalOpen(true);
  }

  function handleSaveBet(bet: Bet) {
    let nextRef: RefData | null = null;
    setState((prev) => {
      const exists = prev.bets.some((b) => b.id === bet.id);
      const bets = exists
        ? prev.bets.map((b) => (b.id === bet.id ? bet : b))
        : [...prev.bets, bet];

      const tags =
        bet.tag && !prev.ref.tags.includes(bet.tag)
          ? [...prev.ref.tags, bet.tag]
          : prev.ref.tags;
      const sportsbooks =
        bet.sportsbook && !prev.ref.sportsbooks.some((s) => s.name === bet.sportsbook)
          ? [...prev.ref.sportsbooks, { name: bet.sportsbook, startingBalance: 0 }]
          : prev.ref.sportsbooks;
      if (tags !== prev.ref.tags || sportsbooks !== prev.ref.sportsbooks) {
        nextRef = { ...prev.ref, tags, sportsbooks };
      }
      return { ...prev, bets, ref: nextRef ?? prev.ref };
    });

    if (cloudActive && user) {
      void saveUserBet(user.uid, bet);
      if (nextRef) void saveUserRef(user.uid, nextRef);
    }

    setModalOpen(false);
    setEditingBet(null);
    notify(editingBet ? 'Apuesta actualizada' : 'Apuesta guardada');
  }

  function handleDeleteBet(id: string) {
    setState((prev) => ({
      ...prev,
      bets: prev.bets.filter((b) => b.id !== id),
    }));
    if (cloudActive && user) {
      void deleteUserBet(user.uid, id);
    }
    notify('Apuesta eliminada');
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
      void saveUserBet(user.uid, updated);
    }
  }

  function handleRefChange(ref: RefData) {
    setState((prev) => ({ ...prev, ref }));
    if (cloudActive && user) {
      void saveUserRef(user.uid, ref);
    }
  }

  function handleAddTransaction(tx: Omit<BankrollTransaction, 'id' | 'bankrollId'>) {
    const created: BankrollTransaction = {
      ...tx,
      id: `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      bankrollId: activeBankroll.id,
    };
    const nextRef: RefData = {
      ...state.ref,
      transactions: [...(state.ref.transactions ?? []), created],
    };
    handleRefChange(nextRef);
    const label =
      tx.type === 'deposit' ? 'Depósito' : tx.type === 'withdrawal' ? 'Retiro' : 'Bono';
    notify(`${label} de ${formatCurrency(tx.amount)} registrado en ${tx.sportsbook}`);
  }

  function handleDeleteTransaction(id: string) {
    const nextRef: RefData = {
      ...state.ref,
      transactions: (state.ref.transactions ?? []).filter((t) => t.id !== id),
    };
    handleRefChange(nextRef);
    notify('Movimiento eliminado');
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
    };
    const nextRef: RefData = {
      ...state.ref,
      bankrolls: [...bankrolls, created],
    };
    handleRefChange(nextRef);
    setActiveBankrollId(created.id);
    setNewBankrollName('');
    setBankrollMenuOpen(false);
    notify(`Bankroll "${created.name}" creado`);
  }

  function handleOnboardingComplete(payload: {
    bankrollName: string;
    sportsbooks: SportsbookRef[];
    prefs: BankrollPrefs;
  }) {
    const firstBook = payload.sportsbooks[0]?.name ?? '';
    if (firstBook) setPreferredSportsbook(firstBook);
    saveBankrollPrefs(payload.prefs);
    const firstBankroll: BankrollProfile = {
      id: 'default',
      name: payload.bankrollName,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const nextRef: RefData = {
      ...state.ref,
      sportsbooks: payload.sportsbooks,
      bankrolls: [firstBankroll],
      onboarded: true,
      preferredSportsbook: firstBook || undefined,
      bankrollPrefs: payload.prefs,
    };
    handleRefChange(nextRef);
    setActiveBankrollId('default');
    setShowOnboarding(false);
    notify('Tu cuenta en VaultKeeper está lista');
  }

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const imported = parseWorkbookBuffer(buf, state.ref);
      setState(imported);
      if (cloudActive && user) {
        await saveUserBetsBatch(user.uid, imported.bets);
        await saveUserRef(user.uid, imported.ref);
      }
      notify(`Importadas ${imported.bets.length} apuestas desde ${file.name}`);
    } catch {
      notify('No se pudo leer el archivo. Verifica que sea .xlsx o .csv válido.');
    } finally {
      e.target.value = '';
      setMenuOpen(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center text-sm text-muted">
        Cargando tu cuenta privada...
      </div>
    );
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
                onClick={() => setBankrollMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-paper-2/90 border border-rule text-xs font-semibold text-ink-2 hover:text-ink hover:border-white/25 transition-colors cursor-pointer"
                title="Cambiar o crear Bankroll"
              >
                <span className="max-w-[96px] truncate">{activeBankroll.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
              </button>

              {bankrollMenuOpen && (
                <div className="bj-card-solid absolute left-0 mt-2 w-64 p-2.5 z-40 space-y-2">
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
                      return (
                        <button
                          key={br.id}
                          type="button"
                          onClick={() => {
                            setActiveBankrollId(br.id);
                            setBankrollMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                            active
                              ? 'bg-accent-soft text-accent-hi border border-accent/35'
                              : 'text-ink-2 hover:bg-paper-2'
                          }`}
                        >
                          <span className="truncate">{br.name}</span>
                          {active && <span className="text-[10px]">Activo</span>}
                        </button>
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
                    onClick={() => {
                      exportToXlsx(state);
                      setMenuOpen(false);
                      notify('Archivo .xlsx exportado');
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>Exportar a .xlsx</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportToCsv(state);
                      setMenuOpen(false);
                      notify('Archivo .csv exportado');
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>Exportar Bet Log (.csv)</span>
                  </button>
                  <div className="my-1.5 border-t border-rule" />
                  <button
                    type="button"
                    onClick={() => {
                      const seed = getSeedState();
                      setState(seed);
                      if (cloudActive && user) {
                        void saveUserBetsBatch(user.uid, seed.bets);
                        void saveUserRef(user.uid, seed.ref);
                      }
                      setMenuOpen(false);
                      notify('Datos de ejemplo restaurados (45 apuestas)');
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink-2 hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    <span>Restaurar ejemplo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const toDelete = state.bets.map((b) => b.id);
                      setState((prev) => clearBetsOnly(prev));
                      if (cloudActive && user) {
                        for (const id of toDelete) void deleteUserBet(user.uid, id);
                      }
                      setMenuOpen(false);
                      notify('Bet Log vaciado (catálogos REF intactos)');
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
                        <div className="text-muted">Escaneos IA/mes</div>
                        <div className="num font-bold text-ink">
                          {userPlan === 'pro'
                            ? `${aiScansUsed} · ∞`
                            : `${aiScansUsed}/${FREE_MAX_AI_SCANS_PER_MONTH}`}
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

                    {userPlan !== 'pro' && (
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
                            void signOut(auth!);
                          }}
                          className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-error hover:bg-error-soft cursor-pointer whitespace-nowrap"
                        >
                          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Cerrar sesión</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tablet / Mobile scrollable pill strip for all 8 tabs */}
        <div className="xl:hidden border-t border-rule px-4 py-2 flex items-center gap-1.5 overflow-x-auto bg-paper-2/60">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-pill text-xs font-semibold shrink-0 whitespace-nowrap transition-colors ${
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

      {/* Main Content */}
      <main
        key={activeTab}
        className="relative z-10 flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-6 nb-animate-in"
      >
        {activeTab === 'summary' && (
          <SummaryView
            bets={computedBets}
            refData={state.ref}
            transactions={bankrollTransactions}
            onOpenScan={() => openNewBet('scan')}
          />
        )}
        {activeTab === 'betlog' && (
          <BetLogView
            bets={computedBets}
            refData={state.ref}
            onAdd={() => openNewBet('manual')}
            onEdit={(bet) => {
              setEditingBet(bet);
              setModalMode('manual');
              setModalOpen(true);
            }}
            onDelete={handleDeleteBet}
            onQuickResult={handleQuickResult}
          />
        )}
        {activeTab === 'bankroll' && (
          <BankrollTrendedView
            bets={computedBets}
            refData={state.ref}
            transactions={bankrollTransactions}
            onAddTransaction={handleAddTransaction}
            onDeleteTransaction={handleDeleteTransaction}
          />
        )}
        {activeTab === 'league' && <LeagueTrendedView bets={computedBets} refData={state.ref} />}
        {activeTab === 'teams' && (
          <ComparisonView mode="team" bets={computedBets} refData={state.ref} />
        )}
        {activeTab === 'tags' && (
          <ComparisonView mode="tag" bets={computedBets} refData={state.ref} />
        )}
        {activeTab === 'teamTrends' && (
          <TeamCompTrendedView bets={computedBets} refData={state.ref} />
        )}
        {activeTab === 'ref' && (
          <RefView
            refData={state.ref}
            onChange={handleRefChange}
            isAdmin={isAdmin}
            onSaveGlobalCatalog={handleSaveGlobalCatalog}
          />
        )}
      </main>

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
        <BetModal
          refData={state.ref}
          initialBet={editingBet}
          initialMode={modalMode}
          activeBankrollId={activeBankroll.id}
          currentBankroll={bankrollSummary.currentTotal}
          sportsbookBalances={sportsbookBalances}
          winStreak={winStreak}
          userPlan={userPlan}
          aiScansUsed={aiScansUsed}
          onTicketScanned={() =>
            setLocalScansUsed(incrementLocalMonthlyScanCount(scanUserKey))
          }
          onPaywallRequired={(reason, onFallbackLocalOcr) =>
            setPaywallState({ reason, onFallbackLocalOcr })
          }
          onSave={handleSaveBet}
          onClose={() => {
            setModalOpen(false);
            setEditingBet(null);
          }}
        />
      )}

      {showOnboarding && (
        <OnboardingModal
          onComplete={handleOnboardingComplete}
          onSkipDemo={() => {
            handleRefChange({ ...state.ref, onboarded: true });
            setShowOnboarding(false);
          }}
        />
      )}

      {paywallState && (
        <PaywallModal
          reason={paywallState.reason}
          aiScansUsed={aiScansUsed}
          bankrollCount={bankrolls.length}
          maxFreeBankrolls={freeMaxBankrolls}
          onClose={() => setPaywallState(null)}
          onFallbackLocalOcr={paywallState.onFallbackLocalOcr}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 right-5 z-50 bg-obsidian text-[#f4fbfa] border border-obsidian-edge text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
