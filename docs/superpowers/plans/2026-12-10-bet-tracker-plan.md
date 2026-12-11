# Bet Tracker Implementation Plan

**Goal:** Build a local-first React + Vite + TypeScript bet tracker implementing all 8 functional tabs of `SportsbookScout Bet Tracker v10.xlsx` with exact math parity, `.xlsx`/CSV import/export, and editorial ledger UI.

**Architecture:** Pure domain math & aggregation engine (`src/lib/betMath.ts`, `src/lib/analytics.ts`) decoupled from React state (`src/lib/storage.ts`) and Excel I/O (`src/lib/excelIO.ts`), consumed by 8 focused view components under `src/views/`.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, Recharts, SheetJS (`xlsx`), Lucide React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-bet-tracker-design.md`

## Global Constraints
- 100% client-side, `localStorage` persistence, zero backend.
- Spanish UI with standard English betting terms.
- Palette: `#F6F7F5`, `#FFFFFF`, `#DDE1E6`, `#121820`, `#55606E`, `#145C47`, `#B4342D`, `#9A6B16`.
- Fonts: `IBM Plex Sans` + `IBM Plex Mono` (`tabular-nums`).

## Review Focus
- Zero/negative/invalid American odds (`0`, `50`, `-50`) must not produce `Infinity` or `NaN`.
- Empty bet log (0 bets) must render cleanly across all 8 tabs without division-by-zero or chart crashes.
- Pending bets must deduct from current bankroll and be excluded from `Win %`, `Profit`, and `ROI`.
- Importing a `.xlsx` file with Excel serial dates (`44008`) or ISO strings must normalize cleanly to `YYYY-MM-DD`.
- Editing `REF` starting account balances must immediately recalculate bankroll KPIs and `Bankroll_Trended`.

---

### Task 1: Extract Seed Data & Scaffold Vite Project
- Extract the 45 sample bets + `REF` catalogs (sportsbooks, leagues, teams by league, bet types, game states, results, bet categories, tags) from `SportsbookScout Bet Tracker v10.xlsx` into `src/data/seedData.json`.
- Scaffold Vite + React + TypeScript + Tailwind CSS + Recharts + `xlsx` + `lucide-react` + `vitest`.

### Task 2: Domain Types, Math Engine & Analytics (TDD)
- Create `src/types/bet.ts`, `src/lib/betMath.ts`, `src/lib/analytics.ts`.
- Write unit tests in `src/lib/__tests__/betMath.test.ts` verifying exact parity against the 45 real Excel rows (row 1 Tigers +130 Win -> `toWin=13, clv=0.04545, hold=0.03361`; total bankroll `735.27278`; FanDuel `164.55687`, DraftKings `144.01078`, PointsBet `266.70513`; Tag `Jim` profit `41.048`), plus edge cases from Review Focus.

### Task 3: Storage & Excel/CSV Import-Export
- Create `src/lib/storage.ts` (`localStorage` load/save/reset to sample/clear all) and `src/lib/excelIO.ts` (parse `.xlsx` `Bet Log` + `REF` sheets, export `.xlsx` and `.csv`).

### Task 4: App Shell, Modal & All 8 Views
- `src/App.tsx`: Sticky header navigation, global `+ Nueva apuesta` modal, Import/Export menu, toast feedback.
- `src/components/BetModal.tsx`: Required (blue-accent) vs optional (collapsible/secondary) fields, live preview of `To Win`, `Potential Return`, `CLV`.
- `src/views/SummaryView.tsx`: League + Time Frame filters, Bet Type performance table, League Profit comparison matrix (`Overall`, `Moneyline`, `Spread`, `Total`, `Prop` x `7D/30D/All`), Bankroll by Sportsbook table + bar distribution.
- `src/views/BetLogView.tsx`: Searchable/filterable ledger table, quick Result status toggle (`Pending -> Win/Loss/Push`), edit/delete, inline calculated columns (`To Win`, `CLV`, `Profit/Loss`, `ROI`, `Bankroll`).
- `src/views/BankrollTrendedView.tsx`: `Last X Days` / `Last X Weeks` controls, sportsbook multi-select filter, Bankroll line chart + daily `$ Chg` / `% Chg` table + stacked sportsbook breakdown chart.
- `src/views/LeagueTrendedView.tsx`: League, Team, Metric (`Risk`, `Profit`, `ROI`, `CLV`), `Last X Days` / `Last X Weeks` charts.
- `src/views/TeamCompView.tsx`: League + Time Frame filter, Team comparison table across `Overall`, `Moneyline`, `Spread`, `Totals`, `Prop` (`Bets`, `Profit`, `ROI`, `CLV`).
- `src/views/TagCompView.tsx`: League + Time Frame filter, Tag comparison table across `Overall`, `Moneyline`, `Spread`, `Totals`, `Prop`.
- `src/views/TeamCompTrendedView.tsx`: League, Bet Type, Tag, Days/Weeks, Last X, Metric, multi-team selector + multi-line comparison chart.
- `src/views/RefView.tsx`: Manage Sportsbooks (name + starting balance), Leagues, Teams per league, and Tags.

### Task 5: Verification
- Run `npm test` (Vitest) and `npm run build` (TypeScript + Vite production build).
- Start dev server and verify live UI renders cleanly with zero console errors.
