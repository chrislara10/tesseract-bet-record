import { useEffect, useState } from 'react';
import { ArrowRight, Check, Info, ShieldCheck, Sparkles, Star, Wallet, X } from 'lucide-react';
import type { BankrollPrefs, CurrencyCode, SportsbookRef } from '../types/bet';
import { MEXICO_SPORTSBOOKS } from '../lib/ocrParser';
import { currencySymbolFor, formatCurrency } from '../lib/betMath';
import { getCurrency, setCurrency } from '../lib/storage';

export const UNIT_PCT_GUIDES: Record<number, { label: string; desc: string }> = {
  0.5: {
    label: 'Conservador',
    desc: 'Máxima protección de capital frente a rachas largas de varianza.',
  },
  1: {
    label: 'Estándar · Recomendado',
    desc: 'Equilibrio sano para crecer tu bankroll con disciplina sin quemar tu saldo.',
  },
  2: {
    label: 'Moderado',
    desc: 'Mayor crecimiento en buenas rachas, pero exige tolerar bajadas más fuertes.',
  },
  3: {
    label: 'Agresivo',
    desc: 'Solo para selecciones de muy alta convicción; mayor riesgo de caída rápida.',
  },
};

interface OnboardingModalProps {
  initialBankrollName?: string;
  initialSportsbooks?: SportsbookRef[];
  initialPrefs?: BankrollPrefs;
  initialCurrency?: CurrencyCode;
  onComplete: (payload: {
    bankrollName: string;
    sportsbooks: SportsbookRef[];
    prefs: BankrollPrefs;
    currency: CurrencyCode;
  }) => void;
  onSkipDemo?: () => void;
  onClose?: () => void;
}

export function OnboardingModal({
  initialBankrollName,
  initialSportsbooks,
  initialPrefs,
  initialCurrency,
  onComplete,
  onSkipDemo,
  onClose,
}: OnboardingModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [bankrollName, setBankrollName] = useState(initialBankrollName || 'Principal');
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => initialCurrency ?? getCurrency());
  const [selectedBooks, setSelectedBooks] = useState<string[]>(() =>
    initialSportsbooks && initialSportsbooks.length > 0
      ? initialSportsbooks.map((s) => s.name)
      : [],
  );
  const [customBook, setCustomBook] = useState('');
  const [balances, setBalances] = useState<Record<string, string>>(() => {
    if (!initialSportsbooks || initialSportsbooks.length === 0) return {};
    return Object.fromEntries(
      initialSportsbooks.map((s) => [s.name, String(s.startingBalance ?? 0)]),
    );
  });
  const [unitPct, setUnitPct] = useState<number>(initialPrefs?.unitPct ?? 1);
  const [basis, setBasis] = useState<'total' | 'sportsbook'>(initialPrefs?.basis ?? 'total');

  const dismissHandler = onClose ?? onSkipDemo;

  useEffect(() => {
    if (!dismissHandler) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') dismissHandler?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismissHandler]);

  function toggleBook(name: string) {
    setSelectedBooks((prev) => {
      if (prev.includes(name)) {
        return prev.filter((b) => b !== name);
      }
      if (balances[name] === undefined) {
        setBalances((b) => ({ ...b, [name]: prev.length === 0 ? '1000' : '500' }));
      }
      return [...prev, name];
    });
  }

  function setPrimaryBook(name: string) {
    setSelectedBooks((prev) => {
      if (!prev.includes(name)) return prev;
      return [name, ...prev.filter((b) => b !== name)];
    });
  }

  function addCustomBook() {
    const clean = customBook.trim();
    if (!clean) return;
    if (!selectedBooks.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setSelectedBooks((prev) => {
        if (balances[clean] === undefined) {
          setBalances((b) => ({ ...b, [clean]: prev.length === 0 ? '1000' : '500' }));
        }
        return [...prev, clean];
      });
    }
    setCustomBook('');
  }

  const totalStarting = selectedBooks.reduce((s, name) => s + (Number(balances[name]) || 0), 0);
  const primaryBookName = selectedBooks[0] ?? '';
  const primaryBookBalance = Number(balances[primaryBookName]) || 0;
  const previewBaseAmount = basis === 'total' ? totalStarting : primaryBookBalance;
  const unitGuide = UNIT_PCT_GUIDES[unitPct] ?? UNIT_PCT_GUIDES[1];
  const sym = currencySymbolFor(currency);

  function handleCurrencyPick(next: CurrencyCode) {
    setCurrency(next);
    setCurrencyState(next);
  }

  function handleFinish() {
    setCurrency(currency);
    const sportsbooks: SportsbookRef[] = selectedBooks.map((name) => ({
      name,
      startingBalance: Math.max(0, Number(balances[name]) || 0),
    }));
    onComplete({
      bankrollName: bankrollName.trim() || 'Principal',
      sportsbooks,
      prefs: {
        unitPct,
        basis,
        defaultStrategy: 'flat',
      },
      currency,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Configurar tu cuenta en VaultKeeper"
    >
      <div className="bj-card-solid w-full max-w-xl sm:my-auto rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in">
        {/* Header */}
        <div className="px-6 py-5 bj-row-divider bg-[#111f38]/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill bg-accent-soft text-accent-hi text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paso {step} de 2 · Configuración inicial</span>
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className={`w-6 h-1.5 rounded-full ${step >= 1 ? 'bg-accent' : 'bg-paper-3'}`} />
                <span className={`w-6 h-1.5 rounded-full ${step >= 2 ? 'bg-accent' : 'bg-paper-3'}`} />
              </div>
              {dismissHandler && (
                <button
                  type="button"
                  onClick={dismissHandler}
                  aria-label="Cerrar asistente"
                  className="p-1 rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <h2 className="font-display text-xl font-bold text-ink">
            {step === 1
              ? 'Bienvenido a VaultKeeper — Elige tus casas'
              : 'Tu bankroll inicial y unidad de referencia'}
          </h2>
          <p className="text-xs text-muted">
            {step === 1
              ? 'Tu cuenta es 100% privada. Selecciona dónde apuestas para arrancar con tu catálogo limpio.'
              : 'Usaremos esto para calcular tu saldo real y sugerirte importes sanos (nunca bloqueamos tus jugadas).'}
          </p>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[68vh] overflow-y-auto">
          {step === 1 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1.5">
                    Nombre de tu primer Bankroll
                  </label>
                  <input
                    value={bankrollName}
                    onChange={(e) => setBankrollName(e.target.value)}
                    placeholder="Ej. Principal, NBA 2026..."
                    className="bj-input w-full"
                    maxLength={40}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1.5">
                    Moneda de tu Bankroll
                  </label>
                  <div className="grid grid-cols-3 bg-paper-2 p-1 rounded-pill border border-rule h-10 items-center">
                    {(
                      [
                        { code: 'MXN', label: 'MXN ($)' },
                        { code: 'USD', label: 'USD (US$)' },
                        { code: 'EUR', label: 'EUR (€)' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => handleCurrencyPick(c.code)}
                        className={`py-1 rounded-pill text-xs font-semibold transition-colors cursor-pointer ${
                          currency === c.code
                            ? 'bg-accent text-white shadow-sm'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-muted">
                    Casas populares en México (elige una o varias)
                  </label>
                  {selectedBooks.length > 0 && (
                    <span className="text-[11px] text-accent-hi font-semibold">
                      ★ Principal: {selectedBooks[0]}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-faint">
                  La primera casa que selecciones será tu casa principal (podrás cambiarla en el siguiente paso).
                </p>
                <div className="flex flex-wrap gap-2">
                  {MEXICO_SPORTSBOOKS.map((book) => {
                    const active = selectedBooks.includes(book);
                    const isPrimary = selectedBooks[0] === book;
                    return (
                      <button
                        key={book}
                        type="button"
                        data-active={active}
                        onClick={() => toggleBook(book)}
                        className="bj-chip"
                      >
                        {isPrimary ? (
                          <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        ) : (
                          active && <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{book}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={customBook}
                  onChange={(e) => setCustomBook(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomBook();
                    }
                  }}
                  placeholder="Otra casa (ej. Pinnacle, DraftKings...)"
                  className="bj-input flex-1 text-xs"
                />
                <button type="button" onClick={addCustomBook} className="bj-btn-secondary text-xs">
                  Agregar
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink inline-flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-accent-hi" aria-hidden="true" />
                    <span>Saldo inicial por casa</span>
                  </span>
                  <span className="num font-bold text-success">
                    Total: {formatCurrency(totalStarting, false, sym)}
                  </span>
                </div>
                {selectedBooks.length > 1 && (
                  <p className="text-[11px] text-muted">
                    Toca la estrella (<span className="text-accent-hi">★</span>) en cualquier casa para elegirla como tu casa principal al registrar apuestas.
                  </p>
                )}
                <div className="space-y-2">
                  {selectedBooks.map((book, idx) => {
                    const isPrimary = idx === 0;
                    return (
                      <div
                        key={book}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-paper-2/80 border border-rule"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => setPrimaryBook(book)}
                            title={isPrimary ? 'Casa principal' : 'Marcar como casa principal'}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              isPrimary
                                ? 'bg-accent-soft text-accent-hi border border-accent/35'
                                : 'text-muted hover:text-ink hover:bg-paper-3'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isPrimary ? 'fill-current' : ''}`}
                              aria-hidden="true"
                            />
                            {isPrimary && <span className="text-[10px]">Principal</span>}
                          </button>
                          <span className="text-sm font-semibold text-ink truncate">{book}</span>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={balances[book] ?? '0'}
                          onChange={(e) =>
                            setBalances((prev) => ({ ...prev, [book]: e.target.value }))
                          }
                          className="bj-input num w-32 text-right font-bold shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl bg-accent-soft/50 border border-accent/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-accent-hi" aria-hidden="true" />
                    <span>Unidad sugerida (Flat Units)</span>
                  </span>
                  <span className="num font-bold text-ink">
                    {unitPct}%{' '}
                    {basis === 'sportsbook' && primaryBookName ? `(${primaryBookName}) ` : ''}=
                    {' '}
                    {formatCurrency((previewBaseAmount * unitPct) / 100, false, sym)}
                  </span>
                </div>

                <p className="text-[11px] text-ink-2 leading-relaxed">
                  Una <strong>unidad</strong> es el monto base que te sugerimos apostar en cada jugada para proteger tu dinero y evitar perder el control en rachas buenas o malas.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {[0.5, 1, 2, 3].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      data-active={unitPct === pct}
                      onClick={() => setUnitPct(pct)}
                      className="bj-chip num"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-paper/70 border border-rule px-3 py-2 text-[11px] text-ink-2">
                  <Info className="w-3.5 h-3.5 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-ink">{unitGuide.label}:</strong> {unitGuide.desc}
                  </span>
                </div>

                <div className="grid grid-cols-2 bg-paper p-1 rounded-pill border border-rule">
                  <button
                    type="button"
                    onClick={() => setBasis('total')}
                    className={`py-1.5 rounded-pill text-xs font-semibold cursor-pointer ${
                      basis === 'total' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                    }`}
                  >
                    Sobre Bankroll total
                  </button>
                  <button
                    type="button"
                    onClick={() => setBasis('sportsbook')}
                    className={`py-1.5 rounded-pill text-xs font-semibold cursor-pointer ${
                      basis === 'sportsbook' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                    }`}
                  >
                    Sobre Saldo de casa
                  </button>
                </div>

                <p className="text-[11px] text-muted leading-relaxed">
                  {basis === 'total' ? (
                    <>
                      <strong className="text-ink">Sobre Bankroll total:</strong> calcula tu unidad sumando todas tus casas ({formatCurrency(totalStarting, false, sym)}). Ideal si administras todo tu capital como un solo fondo.
                    </>
                  ) : (
                    <>
                      <strong className="text-ink">Sobre Saldo de casa:</strong> calcula tu unidad usando solo el saldo disponible en la casa donde apuestas (ej. {primaryBookName || 'tu casa'}: {formatCurrency(primaryBookBalance, false, sym)}). Ideal si separas presupuestos por casa.
                    </>
                  )}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-rule bg-[#111f38]/80 flex items-center justify-between gap-3">
          {step === 1 ? (
            onSkipDemo ? (
              <button
                type="button"
                onClick={onSkipDemo}
                className="text-xs text-muted hover:text-ink cursor-pointer"
              >
                Omitir por ahora
              </button>
            ) : (
              <span />
            )
          ) : (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="bj-btn-secondary text-xs"
            >
              Atrás
            </button>
          )}

          {step === 1 ? (
            <button
              type="button"
              disabled={selectedBooks.length === 0}
              onClick={() => setStep(2)}
              className="bj-btn-primary"
              title={selectedBooks.length === 0 ? 'Elige al menos una casa de apuestas' : undefined}
            >
              <span>Continuar</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={handleFinish} className="bj-btn-primary">
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Empezar con mi Bankroll</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
