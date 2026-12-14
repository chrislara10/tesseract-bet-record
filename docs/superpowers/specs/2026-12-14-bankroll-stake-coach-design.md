# Diseño: Asistente de Stake y Disciplina de Bankroll (Opción C — Sin Restricciones)

## Intención y por qué
Ayudar al usuario a administrar su bankroll con disciplina (evitando subir el importe impulsivamente tras rachas ganadoras o por intuición), mostrando información clara y sugerencias prácticas **sin bloquear ni regañar** — el usuario siempre decide cuánto apostar.

## Objetivos, No-Objetivos y Anti-Objetivos
- **Objetivos:**
  - Permitir elegir en `REF / Casas` la unidad base (`0.5%`, `1%` por defecto, `2%`, o personalizada) y la base de cálculo (**Bankroll total** por defecto, o **Saldo de la casa elegida**).
  - En `BetModal`, distinguir con un toggle ligero **`Ya la aposté`** (default en `Escanear cupón` y al editar) vs **`Aún no ingreso la apuesta`**.
  - En modo `Aún no ingreso la apuesta`, mostrar tarjeta compacta de **Gestión de Bankroll** con **`Flat (X%)`** y **`Kelly 0.25×`** (comparando probabilidad implícita del momio vs probabilidad estimada por el usuario) y botón **`Aplicar $X`** en 1 clic.
  - En modo `Ya la aposté`, mostrar una nota sutil informativa bajo `Importe` con el `%` real del bankroll que representa la jugada y su referencia de unidad; si detecta una **racha activa de 3+ victorias seguidas**, añadir un recordatorio calmado (*"Buena racha (NG) — mantener tu unidad ayuda a proteger lo ganado"*).
- **No-objetivos:** modificar el esquema de `Bet` o las fórmulas del Excel (`toWin`, `clv`, `holdPct`, `currentBankroll`).
- **Anti-objetivos:** bloquear el envío del formulario, imponer topes obligatorios, usar tono de regaño o colores de error rojo sobre el monto elegido por el usuario.

## Restricciones
- Paridad 100% intacta con `SportsbookScout Bet Tracker v10.xlsx` (`npm run check` en verde).
- Preferencias guardadas en `localStorage` (`bettracker.bankroll_prefs`), compatibles con modo local y Firebase sin tocar `firestore.rules`.
- Copy en español manteniendo términos estándar (`Bankroll`, `Odds`, `Kelly`, `Flat Units`, `Win`).

## Enfoques evaluados
- **Opción A:** Toggle dentro de `BetModal` con unidad fija en 1%. Simple, pero rígido para amigos con perfiles distintos.
- **Opción B:** Tercera pestaña aparte en `BetModal` (`Calcular Stake`). Agrega fricción al obligar a cambiar de pestaña.
- **Opción C (Elegida):** Opción A + configuración ligera en `REF / Casas` (`unidad %` + base `Bankroll total` vs `Saldo de la casa`), 100% informativa y sin restricciones.

## Diseño técnico (qué cambia)
1. **Fórmulas puras (`src/lib/betMath.ts` + tests en `betMath.test.ts`):**
   - `calcFlatUnitStake(bankroll, unitPct)` → `Math.max(0, bankroll * (unitPct / 100))`
   - `calcKellyStake(bankroll, odds, winProbPct, fraction = 0.25)` → calcula `b` decimal neto (`odds > 0 ? odds/100 : 100/Math.abs(odds)`), `edge = p - calcBE(odds)`, fracción Kelly `f* = (b * p - (1 - p)) / b`; si `f* <= 0` devuelve `0` (sin ventaja matemática sobre el momio) y sugiere revisar o usar Flat; si `f* > 0`, devuelve `bankroll * f* * fraction` junto con `% del bankroll` y `edge`.
   - `getCurrentWinStreak(bets)` → cuenta victorias consecutivas al final del historial liquidado (ignora `Pending` y `Push`).
2. **Preferencias (`src/lib/storage.ts`):**
   - `BankrollPrefs`: `{ unitPct: number; basis: 'total' | 'sportsbook'; defaultStrategy: 'flat' | 'kelly' }` (default `{ unitPct: 1, basis: 'total', defaultStrategy: 'flat' }`).
3. **Configuración en `REF / Casas` (`src/views/RefView.tsx`):**
   - Tarjeta compacta **Gestión de Bankroll**: pills `0.5% | 1% | 2% | 3%` (+ input libre) y toggle `Bankroll total | Saldo de cada casa`.
4. **Asistente en `BetModal.tsx` (alimentado desde `src/App.tsx`):**
   - `App.tsx` pasa `currentBankroll`, `sportsbookBalances` (mapa por casa) y `winStreak` a `BetModal`.
   - Toggle superior discreto: `Ya la aposté` | `Aún no ingreso la apuesta`.
   - Bloque de sugerencia calmado en azul/ámbar suave (nunca rojo, nunca deshabilita `Guardar apuesta`).
