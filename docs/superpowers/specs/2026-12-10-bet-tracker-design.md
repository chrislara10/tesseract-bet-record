# SportsbookScout Bet Tracker — Design Spec

**Date:** 2026-12-10
**Source Workbook:** `SportsbookScout Bet Tracker v10.xlsx`

## Intent & Scope
Build a local-first web app (React + Vite + TypeScript) replicating the 8 functional visible tabs of `SportsbookScout Bet Tracker v10.xlsx` with exact betting math parity, `localStorage` persistence, preloaded sample data from the workbook, and direct `.xlsx` / CSV import & export.

- **In scope (8 tabs):** `Summary`, `Bet Log`, `Bankroll_Trended`, `League_Trended`, `Team_Comp`, `Tag_Comp`, `Team_Comp_Trended`, `REF`.
- **Out of scope:** `Extra1–3`, hidden `TBA` sheets, backend/auth/cloud sync, affiliate sign-up links.
- **Language:** Spanish UI labels & navigation, keeping standard betting terms (`Bankroll`, `Moneyline`, `Spread`, `Odds`, `CLV`, `ROI`, `Push`, `Pending`, `O/U`).

## Visual Design (TypeUI Riso System)
Two-color risograph print aesthetic inspired by `https://www.typeui.sh/design-skills/riso`.
- **Palette:** Warm paper canvas `#F3EEE4`, soft paper `#F8F4EB`, card fill `#FBF6EC`, hairline `#DFD8CB`, federal-blue ink & offset shadow `#2C3FA7`, muted blue `#637EC2`, fluorescent pink interaction `#F237A1` (`#FDE3F0` soft tint), semantic `#4A8B3C` (Win), `#E04A3F` (Loss), `#B87914` (Pending).
- **Typography:** `Space Grotesk` (UI/headings) + `Overpass Mono` (`tabular-nums` for odds, money, percentages, ROI, CLV).
- **Layout:** Desktop sidebar rail (pink `BT` monogram, 8 tabs with active pink-tinted shadow pill, bottom Bankroll print card with registration corner marks) + sticky top bar (`Datos`, `+ Nueva apuesta` fluorescent pink tactile shadow button) + `.riso-card` panels with `4px 4px 0 #2C3FA7` hard offset shadows and subtle halftone accents.

## Exact Math Parity (from Excel formulas)
- `toWin`: `odds > 0 ? odds * (amount / 100) : (100 / Math.abs(odds)) * amount`
- `potentialReturn`: `amount + toWin`
- `impliedProb(odds)` (Break-Even %): `odds >= 100 ? 100 / (100 + odds) : Math.abs(odds) / (100 + Math.abs(odds))`
- `clv`: when `closingLine` present, `(impliedProb(closingLine) - impliedProb(odds)) / impliedProb(odds)`
- `holdPct`: when `opponentOdds` present, `1 - 1 / (impliedProb(odds) + impliedProb(opponentOdds))`
- `profit`: `Push -> 0`, `Pending -> null`, `Win -> toWin`, `Loss -> -amount`
- `roi`: `Pending -> null`, else `profit / amount`
- `currentBankroll`: `sum(REF starting balances) + sum(settled profit) - sum(pending risk)`
- `timeFrame` (`Last_7_Days`, `Last_30_Days`, `All_Time`): anchored to latest bet date in log (matching Excel `MAX(Days)-6` / `MAX(Days)-29`).
- Note: Fixes Excel bug in `Summary!F4` where Pending count filtered `bl_bet_type` by league instead of `bl_league`.

## Approaches Considered
1. **React + Vite + TypeScript + Recharts + SheetJS (`xlsx`) + Tailwind CSS (Selected)** — Reliable interactive charts and native `.xlsx` import/export.
2. **React + Vite with hand-rolled SVG charts and CSV only** — Fewer deps, but loses direct `.xlsx` import and interactive tooltips.
