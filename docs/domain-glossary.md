# Glosario de Dominio y Paridad Excel

Referencia canónica para `src/types/bet.ts`, `src/lib/betMath.ts`, `src/lib/analytics.ts` y `src/lib/excelIO.ts`.

## Entidades principales
- **`Bet`:** registro de una apuesta (1 fila del Excel `Bet Log`). Puede incluir `legs?: BetLeg[]` para combinadas y Same Game Parlays; si `description` está vacía al guardar, se serializa el resumen de `legs` para preservarlo en exportaciones `.xlsx`/`.csv`.
- **`BetLeg`:** pata individual de un Parlay o SGP (`matchup`, `selection`, `odds`, `result`).
- **`ComputedBet`:** `Bet` enriquecida con métricas derivadas (`toWin`, `potentialReturn`, `betBE`, `clv`, `holdPct`, `profit`, `roi`, `cumulativeProfit`, `startingBankroll`, `endingBankroll`, ventanas `inLast7Days` / `inLast30Days`).
- **`RefData`:** catálogos de referencia (`sportsbooks` con `startingBalance`, `leagues`, `betTypes`, `results`, `gameStates`, `betCategories`, `tags`, `teamsByLeague`).

## Fórmulas exactas de paridad con `SportsbookScout Bet Tracker v10.xlsx`
- **To Win (cuota americana):**
  - Si `odds > 0`: `odds * (betAmount / 100)`
  - Si `odds < 0`: `(100 / Math.abs(odds)) * betAmount`
- **Breakeven Probability (`calcBE`):**
  - Si `odds > 0`: `100 / (odds + 100)`
  - Si `odds < 0`: `Math.abs(odds) / (Math.abs(odds) + 100)`
- **CLV (Closing Line Value):** `(closingBE - betBE) / betBE`
- **Hold %:** `1 - 1 / (betBE + opponentBE)`
- **Profit:**
  - `Win`: `+toWin`
  - `Loss`: `-betAmount`
  - `Push`: `0`
  - `Pending`: `null` (excluido de ROI/Profit acumulado)
- **Current Bankroll:** `sum(REF.sportsbooks.startingBalance) + sum(settled profit) - sum(pending betAmount)`
- **Ventanas temporales (`Last_7_Days`, `Last_30_Days`):** ancladas a `MAX(BetDate)` del log (no a `new Date()`), igual que el Excel.

## Clasificación de boletos (México / LATAM / US)
- **Parlay (Combinada):** `legs.length >= 2` con 2+ partidos distintos (`Apuesta Combinada`, `X Selecciones`).
- **Same Game Parlay (SGP):** `legs.length >= 2` en un mismo partido o encabezado explícito (`Creador de Apuestas`, `Crear Apuesta`, `Bet Builder`, `SGP`). En `betCategory` se guarda como `'Parlay'` para compatibilidad con el catálogo `REF` del Excel.
- **Casas populares en México (`MEXICO_SPORTSBOOKS`):** `Bet365`, `Betano`, `Stake`, `PlayDoIt`, `Draftea`, `Caliente`, `Novibet`, `Codere`, `Winpot`, `Rushbet`.
