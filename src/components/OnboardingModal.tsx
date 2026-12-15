import { useState } from 'react';
import { ArrowRight, Check, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import type { BankrollPrefs, SportsbookRef } from '../types/bet';
import { MEXICO_SPORTSBOOKS } from '../lib/ocrParser';
import { formatCurrency } from '../lib/betMath';

interface OnboardingModalProps {
  onComplete: (payload: {
    bankrollName: string;
    sportsbooks: SportsbookRef[];
    prefs: BankrollPrefs;
  }) => void;
  onSkipDemo?: () => void;
}

export function OnboardingModal({ onComplete, onSkipDemo }: OnboardingModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [bankrollName, setBankrollName] = useState('Principal');
  const [selectedBooks, setSelectedBooks] = useState<string[]>(['Caliente']);
  const [customBook, setCustomBook] = useState('');
  const [balances, setBalances] = useState<Record<string, string>>({ Caliente: '1000' });
  const [unitPct, setUnitPct] = useState<number>(1);
  const [basis, setBasis] = useState<'total' | 'sportsbook'>('total');

  function toggleBook(name: string) {
    setSelectedBooks((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((b) => b !== name) : prev;
      }
      if (!balances[name]) {
        setBalances((b) => ({ ...b, [name]: '500' }));
      }
      return [...prev, name];
    });
  }

  function addCustomBook() {
    const clean = customBook.trim();
    if (!clean) return;
    if (!selectedBooks.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setSelectedBooks((prev) => [...prev, clean]);
      setBalances((b) => ({ ...b, [clean]: '500' }));
    }
    setCustomBook('');
  }

  const totalStarting = selectedBooks.reduce((s, name) => s + (Number(balances[name]) || 0), 0);

  function handleFinish() {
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
            <div className="flex items-center gap-1.5">
              <span className={`w-6 h-1.5 rounded-full ${step >= 1 ? 'bg-accent' : 'bg-paper-3'}`} />
              <span className={`w-6 h-1.5 rounded-full ${step >= 2 ? 'bg-accent' : 'bg-paper-3'}`} />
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

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-muted">
                  Casas populares en México (elige una o varias)
                </label>
                <div className="flex flex-wrap gap-2">
                  {MEXICO_SPORTSBOOKS.map((book) => {
                    const active = selectedBooks.includes(book);
                    return (
                      <button
                        key={book}
                        type="button"
                        data-active={active}
                        onClick={() => toggleBook(book)}
                        className="bj-chip"
                      >
                        {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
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
                    Total: {formatCurrency(totalStarting)}
                  </span>
                </div>
                <div className="space-y-2">
                  {selectedBooks.map((book, idx) => (
                    <div
                      key={book}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-paper-2/80 border border-rule"
                    >
                      <span className="text-sm font-semibold text-ink">
                        {book}{' '}
                        {idx === 0 && (
                          <span className="text-[10px] text-accent-hi font-semibold ml-1">
                            ★ Principal
                          </span>
                        )}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={balances[book] ?? '0'}
                        onChange={(e) =>
                          setBalances((prev) => ({ ...prev, [book]: e.target.value }))
                        }
                        className="bj-input num w-32 text-right font-bold"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-accent-soft/50 border border-accent/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-accent-hi" aria-hidden="true" />
                    <span>Unidad sugerida (Flat Units)</span>
                  </span>
                  <span className="num font-bold text-ink">
                    {unitPct}% = {formatCurrency((totalStarting * unitPct) / 100)}
                  </span>
                </div>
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
              onClick={() => setStep(2)}
              className="bj-btn-primary"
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
