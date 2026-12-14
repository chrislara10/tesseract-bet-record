import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Camera,
  Cloud,
  Download,
  LogOut,
  Plus,
  RotateCcw,
  Trash,
  Upload,
} from 'lucide-react';
import type { AppState, Bet, BetResult, RefData } from './types/bet';
import { computeBets, formatCurrency, getCurrentWinStreak } from './lib/betMath';
import { buildBankrollBySportsbook } from './lib/analytics';
import { clearBetsOnly, getSeedState, loadState, saveState } from './lib/storage';
import { exportToCsv, exportToXlsx, parseWorkbookBuffer } from './lib/excelIO';
import { auth, isFirebaseConfigured } from './lib/firebase';
import {
  deleteUserBet,
  ensureUserProfile,
  saveUserBet,
  saveUserBetsBatch,
  saveUserRef,
  subscribeUserBets,
  subscribeUserRef,
} from './lib/cloudStore';
import { AuthGate } from './components/AuthGate';
import { BetModal } from './components/BetModal';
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
  { id: 'ref', label: 'REF', shortLabel: 'Casas' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState(false);

  const [state, setState] = useState<AppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'scan'>('manual');
  const [editingBet, setEditingBet] = useState<Bet | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cloudActive = Boolean(isFirebaseConfigured && user && !demoMode);

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setDemoMode(false);
        void ensureUserProfile(nextUser);
      }
    });
  }, []);

  // Private per-user Firestore subscriptions when signed in
  useEffect(() => {
    if (!cloudActive || !user) return;
    const defaultRef = getSeedState().ref;
    const unsubBets = subscribeUserBets(
      user.uid,
      (bets) => setState((prev) => ({ ...prev, bets })),
      () => notify('Error al sincronizar tus apuestas con la nube.'),
    );
    const unsubRef = subscribeUserRef(user.uid, defaultRef, (ref) =>
      setState((prev) => ({ ...prev, ref })),
    );
    return () => {
      unsubBets();
      unsubRef();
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

  const computedBets = useMemo(
    () => computeBets(state.bets, state.ref),
    [state.bets, state.ref],
  );
  const bankrollSummary = useMemo(
    () => buildBankrollBySportsbook(computedBets, state.ref),
    [computedBets, state.ref],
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
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0052cc] to-[#6554c0] text-white flex items-center justify-center font-display font-bold text-sm shadow-[0_4px_16px_rgba(0,82,204,0.45)]">
              BT
            </div>
            <div className="leading-tight">
              <div className="font-display font-bold text-base tracking-tight text-ink">
                Bet<span className="nb-gradient-text">Tracker</span>
              </div>
              <div className="num text-[11px] font-bold text-success">
                {formatCurrency(bankrollSummary.currentTotal)}
              </div>
            </div>
          </div>

          {/* Centered Segmented Pill Bar for all 8 tabs (Desktop) */}
          <nav
            className="hidden xl:flex items-center gap-0.5 bg-paper-2 p-1 rounded-pill border border-rule"
            aria-label="Pestañas principales"
          >
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-card text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                  {t.id === 'betlog' && (
                    <span className="ml-1.5 num text-[10px] px-1.5 py-0.5 rounded-pill bg-accent-soft text-accent-hi">
                      {state.bets.length}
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
              className="bj-btn-secondary hidden sm:inline-flex"
              title="Subir o pegar captura de apuesta (OCR gratuito)"
            >
              <Camera className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Escanear</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="bj-btn-secondary"
              >
                <Download className="w-4 h-4 text-muted" aria-hidden="true" />
                <span className="hidden sm:inline">Datos</span>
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
                  {cloudActive && user && auth && (
                    <>
                      <div className="my-1.5 border-t border-rule" />
                      <div className="px-4 py-1.5 text-[11px] text-muted flex items-center gap-1.5 truncate">
                        <Cloud className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                        <span className="truncate">{user.email || user.displayName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOut(auth!);
                        }}
                        className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                        <span>Cerrar sesión</span>
                      </button>
                    </>
                  )}
                  {isFirebaseConfigured && demoMode && (
                    <>
                      <div className="my-1.5 border-t border-rule" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setDemoMode(false);
                        }}
                        className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-accent font-semibold hover:bg-accent-soft cursor-pointer whitespace-nowrap"
                      >
                        <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Iniciar sesión en la nube</span>
                      </button>
                    </>
                  )}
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
              <span>Nueva apuesta</span>
            </button>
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
          <BankrollTrendedView bets={computedBets} refData={state.ref} />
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
          <RefView refData={state.ref} onChange={handleRefChange} />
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
          Casas
        </button>
      </div>

      {modalOpen && (
        <BetModal
          refData={state.ref}
          initialBet={editingBet}
          initialMode={modalMode}
          currentBankroll={bankrollSummary.currentTotal}
          sportsbookBalances={sportsbookBalances}
          winStreak={winStreak}
          onSave={handleSaveBet}
          onClose={() => {
            setModalOpen(false);
            setEditingBet(null);
          }}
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
