# AGENTS.md — VaultKeeper (`vaultkeeper.bet`)

## Non-Negotiable Invariants
- **Excel formula parity:** `src/lib/betMath.ts` must remain 100% faithful to `SportsbookScout Bet Tracker v10.xlsx` (`toWin`, `clv`, `holdPct`, `currentBankroll`, and `Last_7_Days`/`Last_30_Days` anchored to `MAX(BetDate)`). Keep all 8 visible Excel tabs intact.
- **Language & tone:** Write UI copy in Spanish while keeping standard English betting terms (`Bankroll`, `Moneyline`, `Spread`, `Odds`, `CLV`, `ROI`, `Win`, `Loss`, `Push`, `Pending`).
- **Zero-cost beta tier:** Default features must run on \$0 infrastructure (Firebase Spark + Google AI Studio free tier + local `tesseract.js` fallback).
- **Gemini SDK & model:** Use `@google/genai` `interactions.create` with `gemini-4-hydrogen` and `store: false`. Legacy `gemini-2.5-*`/`2.0-*`/`1.5-*` models and `@google/generative-ai` are retired.
- **Firestore privacy & billing boundary:** Never weaken owner isolation (`request.auth.uid == userId`) in `firestore.rules` or allow client writes to monetization fields (`plan`, `stripeCustomerId`, `subscriptionStatus`).

## Verification Gate (Required Before Completion)
Run `npm run check` (`vitest run` + `tsc -b && vite build`). Both must exit 0. Add or update unit tests in `src/lib/__tests__/` whenever changing math, Excel I/O, or OCR parsing.

## Context Pointers (Read On Demand)
- **Architecture, Firebase sync, or Vision/OCR scanner changes:** Read `docs/architecture.md` before modifying `src/lib/firebase.ts`, `src/lib/cloudStore.ts`, `src/lib/geminiScanner.ts`, `src/lib/ocrParser.ts`, or `src/components/BetModal.tsx`.
- **Betting formulas, Excel I/O, or `Bet`/`BetLeg`/`RefData` schema changes:** Read `docs/domain-glossary.md` before modifying `src/types/bet.ts`, `src/lib/betMath.ts`, `src/lib/analytics.ts`, or `src/lib/excelIO.ts`.
- **Feature prioritization, friend beta launch, or monetization (Stripe / Pro tier):** Read `docs/roadmap.md` to confirm what is in-scope now vs deferred.
- **Firebase provisioning, `.env.local`, or deploy:** Read `FIREBASE_SETUP.md`.

## Gotchas
- `tsconfig.json` excludes `src/**/__tests__` from `tsc -b`; Vitest executes test files directly in Node.
- Local dev runs cleanly without Firebase env vars (`isFirebaseConfigured === false` falls back to `localStorage`); preserve this fallback so tests and offline demos never break.
- `users/{uid}/config/ref` intentionally omits the static 1,765-team `teamsByLeague` catalog (bundled in `src/data/seedData.json`) to keep Firestore documents ~1 KB.
