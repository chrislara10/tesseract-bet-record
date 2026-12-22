import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Gift,
  KeyRound,
  Loader2,
  MinusCircle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { Bet, BetLeg, BetResult, RefData } from '../types/bet';
import {
  calcCLV,
  calcFlatUnitStake,
  calcHold,
  calcKellyStake,
  calcToWin,
  formatCurrency,
  formatPct,
  impliedProbability,
} from '../lib/betMath';
import {
  canonicalizeLeague,
  canonicalizeSportsbook,
  formatLegsSummary,
  MEXICO_SPORTSBOOKS,
  parseBetSlipText,
  type ParsedBetSlip,
} from '../lib/ocrParser';
import {
  getGeminiApiKey,
  isCloudAiProxyConfigured,
  PaywallRequiredError,
  scanBetSlipViaProxy,
  scanBetSlipWithGemini,
  setGeminiApiKey,
} from '../lib/geminiScanner';
import { auth } from '../lib/firebase';
import { FREE_MAX_AI_SCANS_PER_MONTH } from '../lib/cloudStore';
import { canScanTicket, getRemainingFreeScans } from '../lib/scanQuota';
import { trackEvent } from '../lib/telemetry';
import {
  getBankrollPrefs,
  getPreferredSportsbook,
  setPreferredSportsbook,
} from '../lib/storage';
import type { PaywallReason } from './PaywallModal';

interface BetModalProps {
  refData: RefData;
  initialBet?: Bet | null;
  initialMode?: 'manual' | 'scan';
  activeBankrollId?: string;
  currentBankroll?: number;
  sportsbookBalances?: Record<string, number>;
  winStreak?: number;
  userPlan?: 'free' | 'pro';
  aiScansUsed?: number;
  onTicketScanned?: () => void;
  onPaywallRequired?: (reason: PaywallReason, onFallbackLocalOcr?: () => void) => void;
  onSave: (bet: Bet) => void;
  onClose: () => void;
}

const RESULT_PILLS: Array<{
  value: BetResult;
  label: string;
  icon: typeof Clock;
  activeCls: string;
}> = [
  {
    value: 'Pending',
    label: 'Pendiente',
    icon: Clock,
    activeCls: 'bg-pending-soft text-pending border-pending/40 ring-1 ring-pending/20',
  },
  {
    value: 'Win',
    label: 'Ganada',
    icon: Check,
    activeCls: 'bg-success-soft text-success border-success/40 ring-1 ring-success/20',
  },
  {
    value: 'Loss',
    label: 'Perdida',
    icon: XCircle,
    activeCls: 'bg-error-soft text-error border-error/40 ring-1 ring-error/20',
  },
  {
    value: 'Push',
    label: 'Nula',
    icon: MinusCircle,
    activeCls: 'bg-paper-3 text-ink border-ink/30 ring-1 ring-ink/15',
  },
];

export function BetModal({
  refData,
  initialBet,
  initialMode = 'manual',
  activeBankrollId = 'default',
  currentBankroll = 0,
  sportsbookBalances = {},
  winStreak = 0,
  userPlan = 'free',
  aiScansUsed = 0,
  onTicketScanned,
  onPaywallRequired,
  onSave,
  onClose,
}: BetModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [mode, setMode] = useState<'manual' | 'scan'>(initialBet ? 'manual' : initialMode);
  const bankrollPrefs = useMemo(
    () => refData.bankrollPrefs ?? getBankrollPrefs(),
    [refData.bankrollPrefs],
  );
  const [betTiming, setBetTiming] = useState<'placed' | 'planning'>(
    initialBet || initialMode === 'scan' ? 'placed' : 'planning',
  );
  const [stakeStrategy, setStakeStrategy] = useState<'flat' | 'kelly'>(
    bankrollPrefs.defaultStrategy,
  );
  const [estWinProb, setEstWinProb] = useState('56');

  // Form fields — default to the user's preferred/primary sportsbook first
  const [betDate, setBetDate] = useState(initialBet?.betDate ?? today);
  const preferredBook = useMemo(() => {
    const saved = getPreferredSportsbook();
    if (saved) {
      const match = refData.sportsbooks.find(
        (s) => s.name.toLowerCase() === saved.toLowerCase(),
      );
      if (match) return match.name;
    }
    return refData.sportsbooks[0]?.name ?? saved ?? 'Caliente';
  }, [refData.sportsbooks]);

  const orderedUserBooks = useMemo(() => {
    const names = refData.sportsbooks.map((s) => s.name);
    if (!preferredBook) return names;
    const idx = names.findIndex((n) => n.toLowerCase() === preferredBook.toLowerCase());
    if (idx <= 0) return names;
    return [names[idx], ...names.slice(0, idx), ...names.slice(idx + 1)];
  }, [refData.sportsbooks, preferredBook]);

  const [sportsbook, setSportsbook] = useState(initialBet?.sportsbook ?? preferredBook);
  const [league, setLeague] = useState(initialBet?.league ?? refData.leagues[0] ?? 'NBA');
  const [betType, setBetType] = useState(initialBet?.betType ?? refData.betTypes[0] ?? 'Moneyline');
  const [team, setTeam] = useState(initialBet?.team ?? '');
  const [betAmount, setBetAmount] = useState(
    initialBet?.betAmount != null ? String(initialBet.betAmount) : '10',
  );
  const [odds, setOdds] = useState(initialBet?.odds != null ? String(initialBet.odds) : '-110');
  const [result, setResult] = useState<BetResult>(initialBet?.result ?? 'Pending');
  const [gameState, setGameState] = useState(initialBet?.gameState ?? 'Pregame');
  const [betCategory, setBetCategory] = useState(initialBet?.betCategory ?? 'Straight');

  const [showOptional, setShowOptional] = useState(
    Boolean(
      initialBet?.closingLine != null ||
        initialBet?.opponentOdds != null ||
        initialBet?.spread != null ||
        initialBet?.total != null ||
        initialBet?.tag ||
        initialBet?.player ||
        initialBet?.description,
    ),
  );
  const [showBookPicker, setShowBookPicker] = useState(false);

  const [opponentOdds, setOpponentOdds] = useState(
    initialBet?.opponentOdds != null ? String(initialBet.opponentOdds) : '',
  );
  const [spread, setSpread] = useState(initialBet?.spread != null ? String(initialBet.spread) : '');
  const [total, setTotal] = useState(initialBet?.total != null ? String(initialBet.total) : '');
  const [overUnder, setOverUnder] = useState<'' | 'Over' | 'Under'>(initialBet?.overUnder ?? '');
  const [closingLine, setClosingLine] = useState(
    initialBet?.closingLine != null ? String(initialBet.closingLine) : '',
  );
  const [closingSpread, setClosingSpread] = useState(
    initialBet?.closingSpread != null ? String(initialBet.closingSpread) : '',
  );
  const [closingTotal, setClosingTotal] = useState(
    initialBet?.closingTotal != null ? String(initialBet.closingTotal) : '',
  );
  const [opponent, setOpponent] = useState(initialBet?.opponent ?? '');
  const [gameDate, setGameDate] = useState(initialBet?.gameDate ?? '');
  const [player, setPlayer] = useState(initialBet?.player ?? '');
  const [propTarget, setPropTarget] = useState(initialBet?.propTarget ?? '');
  const [tag, setTag] = useState(initialBet?.tag ?? '');
  const [description, setDescription] = useState(initialBet?.description ?? '');
  const [legs, setLegs] = useState<BetLeg[]>(initialBet?.legs ?? []);
  const [isFreebet, setIsFreebet] = useState(Boolean(initialBet?.isFreebet));

  // OCR / Vision state
  const [scanImageUrl, setScanImageUrl] = useState<string | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanEngine, setScanEngine] = useState<'gemini' | 'tesseract' | null>(null);
  const [scanResult, setScanResult] = useState<ParsedBetSlip | null>(null);
  const [scanError, setScanError] = useState('');
  const [scanFallbackNotice, setScanFallbackNotice] = useState('');
  const [geminiKey, setGeminiKeyState] = useState(() => getGeminiApiKey());
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => getGeminiApiKey());
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const scanSeqRef = useRef(0);
  const scanUrlRef = useRef<string | null>(null);
  const runOcrRef = useRef<((file: File) => Promise<void>) | null>(null);

  // Close modal on Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (scanUrlRef.current) {
        URL.revokeObjectURL(scanUrlRef.current);
        scanUrlRef.current = null;
      }
    };
  }, []);

  const teamsForLeague = useMemo(
    () => refData.teamsByLeague[league] ?? [],
    [refData.teamsByLeague, league],
  );

  const allSportsbookNames = useMemo(
    () =>
      Array.from(
        new Set([...MEXICO_SPORTSBOOKS, ...refData.sportsbooks.map((sb) => sb.name)]),
      ),
    [refData.sportsbooks],
  );

  // Support Ctrl+V pasting a screenshot directly in scan mode
  useEffect(() => {
    if (mode !== 'scan') return;
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            void runOcrRef.current?.(file);
            break;
          }
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [mode]);

  function resetFormForNewScan() {
    setError('');
    setBetDate(new Date().toISOString().slice(0, 10));
    setSportsbook(preferredBook);
    setLeague(refData.leagues[0] ?? 'NBA');
    setBetType(refData.betTypes[0] ?? 'Moneyline');
    setTeam('');
    setBetAmount('10');
    setOdds('-110');
    setResult('Pending');
    setBetCategory('Straight');
    setSpread('');
    setTotal('');
    setOverUnder('');
    setPlayer('');
    setPropTarget('');
    setDescription('');
    setLegs([]);
    setIsFreebet(false);
    setShowOptional(false);
  }

  function applyParsedToForm(parsed: ParsedBetSlip) {
    resetFormForNewScan();
    const resolvedBook = canonicalizeSportsbook(parsed.sportsbook, refData);
    const resolvedLeague = canonicalizeLeague(parsed.league, refData);
    if (resolvedBook) setSportsbook(resolvedBook);
    if (resolvedLeague) setLeague(resolvedLeague);
    if (parsed.team) setTeam(parsed.team.slice(0, 100));
    if (parsed.betType) setBetType(parsed.betType);
    if (parsed.betCategory) setBetCategory(parsed.betCategory);
    if (parsed.betAmount != null) setBetAmount(String(parsed.betAmount));
    if (parsed.odds != null) setOdds(String(parsed.odds));
    if (parsed.result) setResult(parsed.result);
    if (parsed.betDate) setBetDate(parsed.betDate);
    if (parsed.spread != null) {
      setSpread(String(parsed.spread));
      setShowOptional(true);
    }
    if (parsed.total != null) {
      setTotal(String(parsed.total));
      setShowOptional(true);
    }
    if (parsed.overUnder) {
      setOverUnder(parsed.overUnder);
      setShowOptional(true);
    }
    if (parsed.player) {
      setPlayer(parsed.player);
      setShowOptional(true);
    }
    if (parsed.propTarget) {
      setPropTarget(parsed.propTarget);
      setShowOptional(true);
    }
    // Always replace legs cleanly (never keep stale legs or duplicate leg 1 on straight bets)
    setLegs(parsed.legs.length >= 2 ? parsed.legs : []);
    if (parsed.description) {
      setDescription(parsed.description);
    }
  }

  async function runOcr(file: File, overrideKey?: string, forceLocal = false) {
    // Validate file type and size (max 10 MB) before reading into memory
    const MAX_SCAN_IMAGE_BYTES = 10 * 1024 * 1024;
    if (file.type && !file.type.startsWith('image/')) {
      setScanError('Solo se admiten archivos de imagen (PNG, JPG, WebP).');
      return;
    }
    if (file.size > MAX_SCAN_IMAGE_BYTES) {
      setScanError('La imagen excede el tamaño máximo permitido (10 MB).');
      return;
    }

    // Enforce monthly scan limit for non-PRO users when using AI Vision (never block forced local Tesseract fallback)
    if (!forceLocal && !canScanTicket(userPlan, aiScansUsed)) {
      setScanning(false);
      onPaywallRequired?.('ai_scans', () => {
        void runOcr(file, undefined, true);
      });
      return;
    }

    const seq = ++scanSeqRef.current;
    setError('');
    setScanError('');
    setScanFallbackNotice('');
    setScanResult(null);
    setScanning(true);
    setScanProgress(12);
    setLastFile(file);

    if (scanUrlRef.current) {
      URL.revokeObjectURL(scanUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    scanUrlRef.current = url;
    setScanImageUrl(url);

    const activeKey = (overrideKey ?? geminiKey).trim();
    const useCloudProxy = Boolean(isCloudAiProxyConfigured && auth?.currentUser && !forceLocal);
    let aiFallbackTriggered = false;

    if (useCloudProxy) {
      setScanEngine('gemini');
      try {
        setScanProgress(45);
        const token = await auth!.currentUser!.getIdToken();
        const parsed = await scanBetSlipViaProxy(file, token, refData);
        if (seq !== scanSeqRef.current) return;
        setScanResult(parsed);
        applyParsedToForm(parsed);
        onTicketScanned?.();
        trackEvent('ticket_scanned', { engine: 'proxy', status: 'success' });
        setScanProgress(100);
        setScanning(false);
        return;
      } catch (err) {
        if (seq !== scanSeqRef.current) return;
        if (err instanceof PaywallRequiredError) {
          setScanning(false);
          onPaywallRequired?.('ai_scans', () => {
            void runOcr(file, undefined, true);
          });
          return;
        }
        // Automatic zero-cost fallback to local Tesseract OCR without consuming AI scan quota!
        trackEvent('ticket_scanned', { engine: 'proxy', status: 'fallback_tesseract' });
        aiFallbackTriggered = true;
      }
    }

    if (activeKey && !forceLocal && !useCloudProxy) {
      setScanEngine('gemini');
      try {
        setScanProgress(45);
        const parsed = await scanBetSlipWithGemini(file, activeKey, refData);
        if (seq !== scanSeqRef.current) return;
        setScanResult(parsed);
        applyParsedToForm(parsed);
        onTicketScanned?.();
        trackEvent('ticket_scanned', { engine: 'byok', status: 'success' });
        setScanProgress(100);
        setScanning(false);
        return;
      } catch {
        if (seq !== scanSeqRef.current) return;
        trackEvent('ticket_scanned', { engine: 'byok', status: 'fallback_tesseract' });
        aiFallbackTriggered = true;
      }
    }

    setScanEngine('tesseract');
    try {
      const { recognize } = await import('tesseract.js');
      const timeoutPromise = new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('Tiempo de espera agotado en OCR local')), 35000),
      );
      const res = await Promise.race([
        recognize(url, 'eng+spa', {
          logger: (m) => {
            if (seq !== scanSeqRef.current) return;
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              setScanProgress(Math.max(15, Math.round(m.progress * 100)));
            }
          },
        }),
        timeoutPromise,
      ]);
      if (seq !== scanSeqRef.current) return;
      const parsed = parseBetSlipText(res.data.text || '', refData);
      setScanResult(parsed);
      applyParsedToForm(parsed);
      if (aiFallbackTriggered) {
        setScanFallbackNotice(
          'IA Visión tuvo alta demanda temporal — leímos tu cupón gratis con OCR local sin descontar de tu cuota.',
        );
      } else if (!forceLocal) {
        onTicketScanned?.();
      }
      trackEvent('ticket_scanned', { engine: 'tesseract', status: 'success' });
      setScanProgress(100);
    } catch {
      if (seq !== scanSeqRef.current) return;
      trackEvent('ticket_scanned', { engine: 'tesseract', status: 'error' });
      setScanError(
        'No se pudo procesar la imagen. Intenta con otra captura o llena los campos manualmente.',
      );
    } finally {
      if (seq === scanSeqRef.current) {
        setScanning(false);
      }
    }
  }

  runOcrRef.current = runOcr;

  function handleSaveGeminiKey() {
    setGeminiApiKey(keyDraft);
    const clean = keyDraft.trim();
    setGeminiKeyState(clean);
    setShowKeyInput(false);
    if (clean && lastFile) {
      void runOcr(lastFile, clean);
    }
  }

  const parsedAmount = Number(betAmount);
  const parsedOdds = Number(odds);
  const parsedClose = closingLine !== '' ? Number(closingLine) : null;
  const parsedOppOdds = opponentOdds !== '' ? Number(opponentOdds) : null;

  const previewToWin = calcToWin(parsedAmount, parsedOdds);
  const previewReturn = isFreebet
    ? previewToWin
    : (Number.isFinite(parsedAmount) ? parsedAmount : 0) + previewToWin;
  const previewClv = calcCLV(parsedOdds, parsedClose);
  const previewHold = calcHold(parsedOdds, parsedOppOdds);

  // Bankroll stake coach calculations (purely informational, never blocks)
  const bookBalance = sportsbookBalances[sportsbook];
  const activeBankroll =
    bankrollPrefs.basis === 'sportsbook' && typeof bookBalance === 'number' && bookBalance > 0
      ? bookBalance
      : currentBankroll;
  const activeBankrollLabel =
    bankrollPrefs.basis === 'sportsbook' && typeof bookBalance === 'number' && bookBalance > 0
      ? `saldo en ${sportsbook}`
      : 'bankroll total';
  const flatStake = calcFlatUnitStake(activeBankroll, bankrollPrefs.unitPct);
  const impliedProb = impliedProbability(parsedOdds);
  const kellyRec = calcKellyStake(activeBankroll, parsedOdds, Number(estWinProb), 0.25);
  const currentRiskPct =
    !isFreebet && activeBankroll > 0 && Number.isFinite(parsedAmount) && parsedAmount > 0
      ? (parsedAmount / activeBankroll) * 100
      : null;
  const isAboveRefUnit =
    currentRiskPct != null && currentRiskPct > bankrollPrefs.unitPct * 1.5;

  const [error, setError] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!betDate || !sportsbook || !league || !betType) {
      setError('Completa los campos requeridos (fecha, sportsbook, liga y tipo).');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('El importe apostado debe ser mayor a 0.');
      return;
    }
    if (!Number.isFinite(parsedOdds) || parsedOdds === 0) {
      setError('Ingresa odds americanos válidos (ej. -110 o +130).');
      return;
    }

    const cleanLegs = legs
      .map((l) => ({
        matchup: l.matchup.trim(),
        selection: l.selection.trim(),
        odds: l.odds != null && Number.isFinite(l.odds) ? l.odds : null,
        result: l.result ?? 'Pending',
      }))
      .filter((l) => l.selection || l.matchup);

    const finalDescription =
      description.trim() || (cleanLegs.length > 0 ? formatLegsSummary(cleanLegs) : '');

    const cleanSportsbook = sportsbook.trim();
    setPreferredSportsbook(cleanSportsbook);

    onSave({
      id: initialBet?.id ?? `bet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bankrollId: initialBet?.bankrollId ?? activeBankrollId,
      betDate,
      sportsbook: cleanSportsbook,
      league,
      betType,
      team: team.trim(),
      betAmount: parsedAmount,
      odds: parsedOdds,
      result,
      gameState,
      betCategory: cleanLegs.length >= 2 && betCategory === 'Straight' ? 'Parlay' : betCategory,
      opponentOdds: parsedOppOdds,
      spread: spread !== '' ? Number(spread) : null,
      total: total !== '' ? Number(total) : null,
      overUnder: overUnder || null,
      closingLine: parsedClose,
      closingSpread: closingSpread !== '' ? Number(closingSpread) : null,
      closingTotal: closingTotal !== '' ? Number(closingTotal) : null,
      opponent: opponent.trim(),
      gameDate,
      player: player.trim(),
      propTarget: propTarget.trim(),
      tag: tag.trim(),
      description: finalDescription,
      legs: cleanLegs.length > 0 ? cleanLegs : undefined,
      isFreebet: isFreebet || undefined,
    });
  }

  const inputCls = 'bj-input w-full';
  const labelCls = 'block text-xs font-semibold text-muted mb-1';
  const isSplitScan = mode === 'scan' && Boolean(scanImageUrl);
  const cloudAiActive = Boolean(isCloudAiProxyConfigured && auth?.currentUser);

  const formFields = (
    <div className="space-y-4">
      {error && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-error-soft text-error">{error}</div>
      )}

      {/* 1. Sportsbook Selector — ALWAYS first choice; shows user's books as 1-click pills */}
      <div className="rounded-2xl bg-paper-2/70 border border-rule p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label className="text-xs font-semibold text-ink">
              Casa de apuestas (Sportsbook) *
            </label>
            {orderedUserBooks.length > 1 && (
              <p className="text-[11px] text-muted">
                Tienes {orderedUserBooks.length} casas — elige a cuál cargar esta apuesta
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowBookPicker((v) => !v)}
            className="text-[11px] font-semibold text-accent-hi hover:underline cursor-pointer"
          >
            {showBookPicker ? 'Ocultar otras casas' : '+ Otra casa / Populares MX'}
          </button>
        </div>

        {orderedUserBooks.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {orderedUserBooks.map((book, idx) => {
              const active = sportsbook.toLowerCase() === book.toLowerCase();
              return (
                <button
                  key={book}
                  type="button"
                  data-active={active}
                  onClick={() => setSportsbook(book)}
                  className="bj-chip"
                >
                  <span>{book}</span>
                  {idx === 0 && (
                    <span className="text-[10px] opacity-75">★</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {(showBookPicker || orderedUserBooks.length === 0) && (
          <div className="space-y-2 pt-2 border-t border-rule">
            <input
              list="modal-book-list"
              value={sportsbook}
              onChange={(e) => setSportsbook(e.target.value)}
              placeholder="Escribe otra casa (ej. Bet365, Caliente, Novibet, Stake...)"
              className={inputCls}
              required
            />
            <datalist id="modal-book-list">
              {allSportsbookNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-1.5">
              {MEXICO_SPORTSBOOKS.map((book) => {
                const active = sportsbook.toLowerCase() === book.toLowerCase();
                return (
                  <button
                    key={book}
                    type="button"
                    data-active={active}
                    onClick={() => {
                      setSportsbook(book);
                      setShowBookPicker(false);
                    }}
                    className="bj-chip text-xs"
                  >
                    {book}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Sugerencia de Bankroll — visible solo cuando "Aún no ingreso la apuesta" */}
      {!initialBet && betTiming === 'planning' && mode === 'manual' && activeBankroll > 0 && (
        <div className="rounded-2xl bg-accent-soft/60 border border-accent/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-ink">
                Sugerencia de Bankroll ({formatCurrency(activeBankroll)} · {activeBankrollLabel})
              </div>
              <div className="text-[11px] text-muted">
                Referencia orientativa — tú siempre decides el importe final
              </div>
            </div>
            <div className="inline-flex bg-paper p-0.5 rounded-pill border border-rule">
              <button
                type="button"
                onClick={() => setStakeStrategy('flat')}
                className={`px-2.5 py-1 rounded-pill text-[11px] font-semibold transition-colors cursor-pointer ${
                  stakeStrategy === 'flat' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                }`}
              >
                Flat {bankrollPrefs.unitPct}%
              </button>
              <button
                type="button"
                onClick={() => setStakeStrategy('kelly')}
                className={`px-2.5 py-1 rounded-pill text-[11px] font-semibold transition-colors cursor-pointer ${
                  stakeStrategy === 'kelly' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                }`}
              >
                Kelly 0.25×
              </button>
            </div>
          </div>

          {stakeStrategy === 'flat' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink-2">
                Unidad sugerida ({bankrollPrefs.unitPct}%):{' '}
                <strong className="num text-sm text-ink">{formatCurrency(flatStake)}</strong>
              </div>
              {flatStake > 0 && (
                <button
                  type="button"
                  onClick={() => setBetAmount(String(flatStake))}
                  className="px-3 py-1.5 rounded-xl bg-accent text-white text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                >
                  Aplicar {formatCurrency(flatStake)}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-muted">
                  Probabilidad implícita del momio:{' '}
                  <strong className="num text-ink">
                    {impliedProb != null ? `${(impliedProb * 100).toFixed(1)}%` : '-'}
                  </strong>
                </span>
                <label className="inline-flex items-center gap-1.5 text-muted">
                  <span>Tu prob. estimada:</span>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    step="1"
                    value={estWinProb}
                    onChange={(e) => setEstWinProb(e.target.value)}
                    className="bj-input num w-16 py-0.5 text-center text-xs"
                  />
                  <span>%</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {kellyRec.stake > 0 ? (
                  <>
                    <div className="text-xs text-ink-2">
                      Kelly 0.25×:{' '}
                      <strong className="num text-sm text-ink">
                        {formatCurrency(kellyRec.stake)}
                      </strong>{' '}
                      <span className="num text-[11px] text-muted">
                        ({kellyRec.bankrollPct.toFixed(2)}% · ventaja{' '}
                        {kellyRec.edge != null ? `+${(kellyRec.edge * 100).toFixed(1)}%` : ''})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBetAmount(String(kellyRec.stake))}
                      className="px-3 py-1.5 rounded-xl bg-accent text-white text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                    >
                      Aplicar {formatCurrency(kellyRec.stake)}
                    </button>
                  </>
                ) : (
                  <div className="text-xs text-muted">
                    Con esa probabilidad estimada no habría ventaja matemática sobre el momio
                    (puedes ajustar tu estimación o usar tu unidad Flat de{' '}
                    <strong className="num text-ink">{formatCurrency(flatStake)}</strong>).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main row: Equipo/Evento + Liga + Tipo */}
      <div className="rounded-2xl bg-paper-2/70 border border-rule p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className={labelCls}>
              {legs.length >= 2 ? 'Nombre de la combinada / SGP' : 'Equipo / Selección'}
            </label>
            <input
              list="modal-team-list"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              placeholder="Ej. Detroit Pistons o Parlay NBA"
              className={inputCls}
            />
            <datalist id="modal-team-list">
              {teamsForLeague.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div>
            <label className={labelCls}>League *</label>
            <select
              value={league}
              onChange={(e) => setLeague(e.target.value)}
              className={inputCls}
            >
              {refData.leagues.map((lg) => (
                <option key={lg} value={lg}>
                  {lg}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Bet Type *</label>
            <select
              value={betType}
              onChange={(e) => setBetType(e.target.value)}
              className={inputCls}
            >
              {refData.betTypes.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Categoría</label>
            <select
              value={betCategory}
              onChange={(e) => setBetCategory(e.target.value)}
              className={inputCls}
            >
              {refData.betCategories.map((bc) => (
                <option key={bc} value={bc}>
                  {bc}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Odds (American) *</label>
            <input
              type="number"
              step="1"
              value={odds}
              onChange={(e) => setOdds(e.target.value)}
              placeholder="-110 o +205"
              className={`${inputCls} num font-semibold`}
              required
            />
          </div>
        </div>
      </div>

      {/* Eventos / Selecciones (Parlay & Same Game Parlay) */}
      {(legs.length > 0 || betCategory === 'Parlay' || betCategory === 'Teaser') ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-ink">
                Selecciones ({legs.length})
              </span>
              {scanResult?.isSgp && (
                <span className="px-2 py-0.5 rounded-pill text-[10px] font-semibold bg-accent-soft text-accent">
                  Same Game Parlay
                </span>
              )}
            </div>
            <span className="text-[11px] text-muted">
              Edita, agrega o quita patas del boleto
            </span>
          </div>

          <div className="space-y-2">
            {legs.map((leg, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-paper-2/80 border border-rule p-3 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-accent-soft text-accent text-[11px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    value={leg.matchup}
                    onChange={(e) =>
                      setLegs((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, matchup: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Partido (ej. CHI Bulls @ ORL Magic)"
                    className="bj-input flex-1 text-xs py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => setLegs((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg text-muted hover:text-error hover:bg-error-soft/60 cursor-pointer"
                    aria-label="Eliminar selección"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_92px_108px] gap-2">
                  <input
                    value={leg.selection}
                    onChange={(e) =>
                      setLegs((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, selection: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Selección (ej. Franz Wagner - Puntos · Más de 22.5)"
                    className="bj-input text-xs py-1.5 bg-accent-soft/30 border-accent/25 text-ink font-medium"
                  />
                  <input
                    type="number"
                    value={leg.odds ?? ''}
                    onChange={(e) =>
                      setLegs((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, odds: e.target.value === '' ? null : Number(e.target.value) }
                            : item,
                        ),
                      )
                    }
                    placeholder="Odds"
                    className="bj-input num text-xs py-1.5 text-center font-semibold"
                  />
                  <select
                    value={leg.result ?? 'Pending'}
                    onChange={(e) =>
                      setLegs((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, result: e.target.value as BetResult } : item,
                        ),
                      )
                    }
                    className="bj-input text-xs py-1.5"
                  >
                    <option value="Pending">Pendiente</option>
                    <option value="Win">Ganada</option>
                    <option value="Loss">Perdida</option>
                    <option value="Push">Nula</option>
                  </select>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setLegs((prev) => [
                  ...prev,
                  {
                    matchup: prev[prev.length - 1]?.matchup ?? '',
                    selection: '',
                    odds: null,
                    result: 'Pending',
                  },
                ])
              }
              className="w-full rounded-2xl border-2 border-dashed border-accent/35 hover:border-accent bg-accent-soft/20 hover:bg-accent-soft/40 px-4 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer"
            >
              <span className="w-7 h-7 rounded-full bg-accent text-white flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs font-bold text-ink">Añadir selección</div>
                <div className="text-[11px] text-muted">
                  ¿Faltó una pata del parlay o SGP? Agrégala manualmente
                </div>
              </div>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setBetCategory('Parlay');
            setLegs([{ matchup: team, selection: '', odds: null, result: 'Pending' }]);
          }}
          className="w-full rounded-2xl border border-dashed border-rule hover:border-accent/50 px-4 py-2 text-xs font-semibold text-muted hover:text-accent flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>¿Es un Parlay o Same Game Parlay? Añadir selecciones</span>
        </button>
      )}

      {/* Importe, Switch Freebet & Fecha — BetJournal pill cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl bg-paper-2/70 border border-rule px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-semibold text-ink shrink-0">
              {isFreebet ? 'Monto Freebet' : 'Importe ($)'}
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={betAmount}
              onChange={(e) => setBetAmount(e.target.value)}
              className="bj-input num font-bold text-right w-32"
              required
            />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rule/60">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <Gift className="w-3.5 h-3.5 text-accent-hi shrink-0" aria-hidden="true" />
              <span>¿Es Freebet / Bono gratis?</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isFreebet}
              onClick={() => setIsFreebet((v) => !v)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                isFreebet ? 'bg-accent' : 'bg-paper-3 border border-rule'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  isFreebet ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
        <div className="rounded-2xl bg-paper-2/70 border border-rule px-4 py-3 flex items-center justify-between gap-3">
          <label className="text-xs font-semibold text-ink shrink-0">Fecha</label>
          <input
            type="date"
            value={betDate}
            onChange={(e) => setBetDate(e.target.value)}
            className="bj-input text-right w-40"
            required
          />
        </div>
      </div>

      {isFreebet && (
        <div className="rounded-xl px-3.5 py-2.5 text-xs bg-accent-soft/45 border border-accent/35 text-ink-2">
          <strong className="text-accent-hi">Modo Freebet activo:</strong> si ganas suma solo la ganancia neta (<strong>+{formatCurrency(previewToWin)}</strong>) y si pierdes o está pendiente no descuenta de tu saldo real.
        </div>
      )}

      {/* Subtle, calm bankroll context note (never scolding, never blocking) */}
      {activeBankroll > 0 && currentRiskPct != null && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs border ${
            isAboveRefUnit
              ? 'bg-pending-soft/50 border-pending/25 text-ink-2'
              : 'bg-paper-2/60 border-rule text-muted'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Esta jugada representa{' '}
              <strong className="num text-ink">{currentRiskPct.toFixed(2)}%</strong> de tu{' '}
              {activeBankrollLabel}
              {flatStake > 0 && (
                <>
                  {' '}
                  · tu referencia de {bankrollPrefs.unitPct}% es{' '}
                  <strong className="num text-ink">{formatCurrency(flatStake)}</strong>
                </>
              )}
              .
            </span>
            {isAboveRefUnit && flatStake > 0 && betTiming === 'planning' && (
              <button
                type="button"
                onClick={() => setBetAmount(String(flatStake))}
                className="text-accent-hi font-semibold hover:underline cursor-pointer shrink-0"
              >
                Usar {formatCurrency(flatStake)}
              </button>
            )}
          </div>
          {winStreak >= 3 && (
            <div className="mt-1 text-[11px] text-accent-hi">
              Buena racha ({winStreak}G seguidas) — mantener tu unidad habitual ayuda a cuidar lo
              ganado.
            </div>
          )}
        </div>
      )}

      {/* Estado — BetJournal segmented pills */}
      <div className="rounded-2xl bg-paper-2/70 border border-rule p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ink">Estado</span>
            {scanResult?.result && (
              <span className="text-[11px] font-medium text-accent">del boleto</span>
            )}
          </div>
          <span className="text-[11px] text-muted num">
            To Win: <strong className="text-ink">{formatCurrency(previewToWin)}</strong> · Retorno:{' '}
            <strong className="text-ink">{formatCurrency(previewReturn)}</strong>
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {RESULT_PILLS.map((pill) => {
            const Icon = pill.icon;
            const active = result === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setResult(pill.value)}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? pill.activeCls
                    : 'bg-card text-muted border-rule hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Detalles opcionales */}
      <div className="rounded-2xl bg-paper-2/70 border border-rule overflow-hidden">
        <button
          type="button"
          onClick={() => setShowOptional((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer hover:bg-paper-2 transition-colors"
        >
          <div>
            <div className="text-xs font-semibold text-ink">Detalles opcionales</div>
            <div className="text-[11px] text-muted">
              Tag, Closing Line (CLV {formatPct(previewClv, 1, true)}), Spread, Total, Props, Notas
            </div>
          </div>
          {showOptional ? (
            <ChevronUp className="w-4 h-4 text-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted" aria-hidden="true" />
          )}
        </button>

        {showOptional && (
          <div className="px-4 pb-4 pt-2 border-t border-rule grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Tag</label>
              <input
                list="modal-tag-list"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Ej. Jim, 2H"
                className={inputCls}
              />
              <datalist id="modal-tag-list">
                {refData.tags.map((tg) => (
                  <option key={tg} value={tg} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>Game State</label>
              <select
                value={gameState}
                onChange={(e) => setGameState(e.target.value)}
                className={inputCls}
              >
                {refData.gameStates.map((gs) => (
                  <option key={gs} value={gs}>
                    {gs}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Closing Line</label>
              <input
                type="number"
                value={closingLine}
                onChange={(e) => setClosingLine(e.target.value)}
                placeholder="-115"
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>Opponent Odds (Hold {formatPct(previewHold, 1)})</label>
              <input
                type="number"
                value={opponentOdds}
                onChange={(e) => setOpponentOdds(e.target.value)}
                placeholder="-110"
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>Spread</label>
              <input
                type="number"
                step="0.5"
                value={spread}
                onChange={(e) => setSpread(e.target.value)}
                placeholder="-5.5"
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>Total</label>
              <input
                type="number"
                step="0.5"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                placeholder="223.5"
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>O/U</label>
              <select
                value={overUnder}
                onChange={(e) => setOverUnder(e.target.value as '' | 'Over' | 'Under')}
                className={inputCls}
              >
                <option value="">Sin definir</option>
                <option value="Over">Over</option>
                <option value="Under">Under</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Closing Spread</label>
              <input
                type="number"
                step="0.5"
                value={closingSpread}
                onChange={(e) => setClosingSpread(e.target.value)}
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>Closing Total</label>
              <input
                type="number"
                step="0.5"
                value={closingTotal}
                onChange={(e) => setClosingTotal(e.target.value)}
                className={`${inputCls} num`}
              />
            </div>
            <div>
              <label className={labelCls}>Opponent</label>
              <input
                value={opponent}
                onChange={(e) => setOpponent(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Game Date</label>
              <input
                type="date"
                value={gameDate}
                onChange={(e) => setGameDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Player</label>
              <input
                value={player}
                onChange={(e) => setPlayer(e.target.value)}
                placeholder="Ej. LeBron James"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Prop Target</label>
              <input
                value={propTarget}
                onChange={(e) => setPropTarget(e.target.value)}
                placeholder="Ej. Puntos"
                className={inputCls}
              />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className={labelCls}>Description / Notas</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contexto o selecciones de la combinada"
                className={inputCls}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={initialBet ? 'Editar apuesta' : 'Añadir nueva apuesta'}
    >
      <div
        className={`bj-card-solid w-full sm:my-auto overflow-hidden flex flex-col max-h-[96vh] sm:max-h-[92vh] rounded-b-none sm:rounded-3xl transition-all nb-animate-in ${
          isSplitScan ? 'max-w-5xl' : 'max-w-2xl'
        }`}
      >
        {/* Top bar */}
        <div className="px-5 py-4 bj-row-divider bg-[#111f38]/80 shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-ink">
              {initialBet ? 'Editar apuesta' : 'Añadir nueva apuesta'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-paper-2 text-muted hover:text-ink hover:bg-paper-3 flex items-center justify-center cursor-pointer"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Full-width 3-way flow selector — front & center, impossible to miss */}
          {!initialBet && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('manual');
                  setBetTiming('planning');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'manual' && betTiming === 'planning'
                    ? 'bg-gradient-to-r from-[#0052cc] to-[#0066ff] text-white border-transparent shadow-[0_4px_14px_rgba(0,82,204,0.4)]'
                    : 'bg-paper-2/80 text-muted border-rule hover:text-ink hover:border-white/25'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Aún no ingreso la apuesta</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('manual');
                  setBetTiming('placed');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'manual' && betTiming === 'placed'
                    ? 'bg-gradient-to-r from-[#0052cc] to-[#0066ff] text-white border-transparent shadow-[0_4px_14px_rgba(0,82,204,0.4)]'
                    : 'bg-paper-2/80 text-muted border-rule hover:text-ink hover:border-white/25'
                }`}
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Ya la aposté (Manual)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('scan');
                  setBetTiming('placed');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'scan'
                    ? 'bg-gradient-to-r from-[#0052cc] to-[#6554c0] text-white border-transparent shadow-[0_4px_14px_rgba(101,84,192,0.45)]'
                    : 'bg-paper-2/80 text-muted border-rule hover:text-ink hover:border-white/25'
                }`}
              >
                <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Escanear cupón (OCR / IA)</span>
              </button>
            </div>
          )}
        </div>

        {/* Hidden file input shared by dropzone & Replace image */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onClick={(e) => {
            // Reset BEFORE dialog opens so re-selecting even the same file always triggers onChange
            e.currentTarget.value = '';
          }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void runOcr(file);
          }}
          className="hidden"
        />

        {/* BODY */}
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="overflow-y-auto flex-1 p-5">
            {mode === 'scan' && !scanImageUrl ? (
              /* Initial upload dropzone */
              <div className="space-y-4">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file && file.type.startsWith('image/')) void runOcr(file);
                  }}
                  className="rounded-2xl border-2 border-dashed border-accent/40 bg-accent-soft/40 p-8 text-center space-y-4"
                >
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-16 h-16 mx-auto rounded-full bg-accent text-white flex items-center justify-center shadow-md hover:bg-accent-hi transition-colors cursor-pointer"
                    aria-label="Seleccionar captura"
                  >
                    <Upload className="w-7 h-7" aria-hidden="true" />
                  </button>

                  <div>
                    <h3 className="font-display text-lg font-bold text-ink">
                      Escanea tu cupón de apuesta
                    </h3>
                    <p className="text-xs text-muted mt-1">
                      Sube una captura de Caliente, Novibet, Bet365, DraftKings o pégala directo con{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-card border border-rule font-mono text-[11px]">
                        Ctrl+V
                      </kbd>
                      .
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="bj-btn-primary"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>Elegir captura</span>
                  </button>
                  {userPlan !== 'pro' && (
                    <p className="text-[11px] text-muted num">
                      Escaneos gratis este mes: {aiScansUsed}/{FREE_MAX_AI_SCANS_PER_MONTH} (
                      {getRemainingFreeScans(userPlan, aiScansUsed)} disponibles)
                    </p>
                  )}
                </div>

                <div className="rounded-2xl bg-paper-2 border border-rule px-4 py-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-ink">
                        {cloudAiActive || geminiKey
                          ? 'IA Visión (Gemini 4) activa — lee íconos ✅/❌, deportes, Parlays y cualquier casino'
                          : 'Modo OCR local (Tesseract) — activa IA Visión gratis para leer ✅/❌'}
                      </span>
                    </div>
                    {!cloudAiActive && (
                      <button
                        type="button"
                        onClick={() => setShowKeyInput((v) => !v)}
                        className="inline-flex items-center gap-1 font-semibold text-accent hover:text-accent-hi cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{geminiKey ? 'Cambiar API Key' : 'Activar IA Visión gratis'}</span>
                      </button>
                    )}
                  </div>

                  {!cloudAiActive && showKeyInput && (
                    <div className="pt-2 border-t border-rule space-y-2">
                      <p className="text-[11px] text-muted">
                        Obtén una API Key gratuita (\$0, sin tarjeta) en{' '}
                        <a
                          href="https://aistudio.google.com/apikey"
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent underline font-medium"
                        >
                          aistudio.google.com/apikey
                        </a>{' '}
                        y pégala aquí (se guarda solo en tu navegador).
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder="AIzaSy..."
                          className="bj-input flex-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleSaveGeminiKey}
                          className="bj-btn-primary text-xs py-1.5"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : isSplitScan ? (
              /* BetJournal Split-Screen Review Layout */
              <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-5 items-start">
                {/* Left pane: Slip preview + status card (also supports drag & drop to replace) */}
                <div
                  className="space-y-3 lg:sticky lg:top-0"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file && file.type.startsWith('image/')) void runOcr(file);
                  }}
                >
                  <div className="rounded-2xl bg-paper-2 border border-rule p-3">
                    <img
                      src={scanImageUrl ?? ''}
                      alt="Captura del cupón"
                      className="w-full max-h-[420px] rounded-xl object-contain bg-card"
                    />
                  </div>

                  {/* Status pill card matching BetJournal */}
                  <div className="rounded-2xl bg-paper-2 border border-rule px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {scanning ? (
                        <Loader2
                          className="w-6 h-6 text-accent animate-spin shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="w-6 h-6 text-accent shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink truncate">
                          {scanning
                            ? scanEngine === 'gemini'
                              ? 'Analizando con IA Visión...'
                              : 'Leyendo boleto (OCR local)...'
                            : 'Listo para guardar'}
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {scanning
                            ? scanEngine === 'gemini'
                              ? 'Leyendo íconos ✅/❌, selecciones y momios'
                              : `Analizando imagen (${scanProgress}%)`
                            : scanResult && scanResult.detectedFields.length > 0
                              ? `${scanEngine === 'gemini' ? 'Gemini 4' : 'OCR local'} · ${scanResult.detectedFields.length} campos`
                              : 'Revisa los detalles y guarda'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="text-xs font-semibold text-accent hover:text-accent-hi shrink-0 cursor-pointer"
                    >
                      Cambiar imagen
                    </button>
                  </div>

                  {scanFallbackNotice && !scanError && (
                    <div className="text-xs px-3.5 py-2.5 rounded-xl bg-accent-soft/45 border border-accent/35 text-ink-2">
                      {scanFallbackNotice}
                    </div>
                  )}

                  {scanError && (
                    <div className="text-xs px-3.5 py-2.5 rounded-xl bg-error-soft text-error space-y-2">
                      <div className="break-words">{scanError}</div>
                      {lastFile && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {geminiKey && (
                            <button
                              type="button"
                              onClick={() => void runOcr(lastFile, geminiKey, false)}
                              className="px-2.5 py-1 rounded-lg bg-card border border-error/30 text-error font-semibold cursor-pointer"
                            >
                              Reintentar Gemini
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void runOcr(lastFile, '', true)}
                            className="px-2.5 py-1 rounded-lg bg-card border border-rule text-ink font-semibold cursor-pointer"
                          >
                            Usar OCR local (Tesseract)
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Gemini 4 Vision status / optional BYOK toggle in offline demo mode */}
                  <div className="rounded-xl bg-paper-2 border border-rule px-3.5 py-2.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <Sparkles className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                        <span>
                          {cloudAiActive || geminiKey ? 'Gemini 4 Vision activo' : 'IA Visión inactiva'}
                        </span>
                      </span>
                      {!cloudAiActive && (
                        <button
                          type="button"
                          onClick={() => setShowKeyInput((v) => !v)}
                          className="font-semibold text-accent hover:text-accent-hi cursor-pointer"
                        >
                          {geminiKey ? 'Cambiar Key' : 'Activar gratis'}
                        </button>
                      )}
                    </div>
                    {!cloudAiActive && showKeyInput && (
                      <div className="space-y-1.5 pt-1.5 border-t border-rule">
                        <p className="text-[11px] text-muted">
                          Key gratis en{' '}
                          <a
                            href="https://aistudio.google.com/apikey"
                            target="_blank"
                            rel="noreferrer"
                            className="text-accent underline"
                          >
                            aistudio.google.com/apikey
                          </a>
                        </p>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="password"
                            value={keyDraft}
                            onChange={(e) => setKeyDraft(e.target.value)}
                            placeholder="AIzaSy..."
                            className="bj-input flex-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleSaveGeminiKey}
                            className="bj-btn-primary text-xs py-1 px-3 min-h-[34px]"
                          >
                            Usar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {scanResult && !scanning && (
                    <details className="rounded-xl bg-paper-2 border border-rule px-3.5 py-2 text-xs text-muted">
                      <summary className="cursor-pointer font-medium hover:text-ink">
                        Ver texto crudo detectado
                      </summary>
                      <pre className="mt-2 p-2 rounded-lg bg-card border border-rule whitespace-pre-wrap max-h-28 overflow-y-auto font-mono text-[10px]">
                        {scanResult.rawText.trim() || '(Sin texto legible)'}
                      </pre>
                    </details>
                  )}
                </div>

                {/* Right pane: Skeleton while scanning, editable form once ready */}
                <div>
                  {scanning ? (
                    <div className="space-y-4 animate-pulse">
                      <div className="rounded-2xl bg-paper-2 border border-rule p-4 space-y-3">
                        <div className="h-3 w-32 rounded bg-paper-3" />
                        <div className="h-10 rounded-xl bg-paper-3" />
                        <div className="grid grid-cols-3 gap-3">
                          <div className="h-10 rounded-xl bg-paper-3" />
                          <div className="h-10 rounded-xl bg-paper-3" />
                          <div className="h-10 rounded-xl bg-paper-3" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="h-14 rounded-2xl bg-paper-2 border border-rule" />
                        <div className="h-14 rounded-2xl bg-paper-2 border border-rule" />
                      </div>
                      <div className="h-24 rounded-2xl bg-paper-2 border border-rule" />
                      <div className="h-20 rounded-2xl bg-paper-2 border border-rule" />
                    </div>
                  ) : (
                    formFields
                  )}
                </div>
              </div>
            ) : (
              /* Manual mode */
              formFields
            )}
          </div>

          {/* Sticky Footer */}
          {(mode === 'manual' || isSplitScan) && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-rule bg-[#111f38]/80 shrink-0">
              <span className="text-xs text-muted">
                {scanning
                  ? 'Leyendo tu boleto...'
                  : isSplitScan
                    ? 'Todo lo que leemos es editable. Verifica que coincida con tu boleto.'
                    : 'Los cálculos de To Win, ROI y CLV son idénticos al Excel.'}
              </span>
              <div className="flex items-center gap-2.5 ml-auto">
                <button type="button" onClick={onClose} className="bj-btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={scanning} className="bj-btn-primary">
                  {initialBet ? 'Guardar cambios' : 'Guardar apuesta'}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
