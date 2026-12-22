# Arquitectura — VaultKeeper (`vaultkeeper.bet`)

## 1. Almacenamiento dual (Local vs Nube)
La app opera en dos modos transparentes desde `src/App.tsx`:
- **Modo local (`isFirebaseConfigured === false` o `demoMode === true`):** persiste `AppState` (`bets` + `ref`) en `localStorage` (`src/lib/storage.ts`), inicializado con `src/data/seedData.json`.
- **Modo nube privada (Firebase Auth + Cloud Firestore):** cuando las 6 variables `VITE_FIREBASE_*` existen y el usuario inicia sesión en `src/components/AuthGate.tsx`:
  - `users/{uid}` — perfil básico (`displayName`, `email`, `createdAt`, `updatedAt`). Los campos de monetización (`plan`, `stripeCustomerId`, `subscriptionStatus`) son de solo lectura para el cliente y se escribirán únicamente desde backend/Admin SDK.
  - `users/{uid}/bets/{betId}` — apuestas privadas del dueño, sincronizadas en tiempo real con `onSnapshot` (`src/lib/cloudStore.ts`).
  - `users/{uid}/config/ref` — casas de apuestas, saldos iniciales y tags del dueño. El catálogo estático de 1,765 equipos (`teamsByLeague`) se mantiene empaquetado localmente para que el documento en Firestore pese ~1 KB.

### Reglas de seguridad (`firestore.rules`)
- Aislamiento estricto por dueño (`request.auth != null && request.auth.uid == userId`).
- Validación de esquema con `hasOnly` y límites de rango/longitud tanto en `create` como en `update`.
- Denegación por defecto (`match /{document=**} { allow read, write: if false; }`).

## 2. Escáner híbrido de boletos (VLM + Respaldo Local + Lote PRO)
Orquestado en `src/components/BetModal.tsx` y `functions/src/index.ts` (`scanBetSlip`):
1. **Motor principal — Gemini 4 Vision (`src/lib/geminiScanner.ts` + `scanBetSlip` Cloud Function):**
   - SDK `@google/genai`, método `ai.interactions.create`, modelo primario `gemini-4-hydrogen` con cascada de alta disponibilidad en Free Tier (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`), `thinking_level: 'low'`, `store: false` (privacidad) y `response_format` JSON con esquema estricto.
   - Extrae íconos visuales (`✅` = `Win`, `❌` = `Loss`), deportes (`league`), decimales con coma (`4,5`), momio total (`odds`), importe (`betAmount`) y todas las selecciones `legs[]` para **Parlays** y **Same Game Parlays (SGP)**.
   - **Cuota unificada y candados anti-abuso en servidor (`users/{uid}/usage/{YYYY-MM}`):**
     - **Plan Gratis:** `10` escaneos en los primeros 30 días desde `createdAt` y `3` escaneos/mes en meses siguientes (sin bypass de OCR local en `PaywallModal`; captura manual siempre gratis e ilimitada). Exige `email_verified === true` a partir del 3er escaneo y bloquea dominios de correo desechable.
     - **Plan PRO:** escaneos ilimitados para uso humano con tope *Fair-Use* de `500`/mes, ventana anti-ráfaga (`6` escaneos / `15s`) y **Escaneo en Lote PRO (hasta 5 capturas simultáneas)**.
2. **Respaldo invisible de alta disponibilidad — Tesseract.js (`src/lib/ocrParser.ts`):**
   - Únicamente actúa como respaldo técnico cuando la API de Gemini presenta un error transitorio (`502`/`503`/`504`) o en modo desarrollo local sin nube (`isCloudAiProxyConfigured === false`), respetando siempre la misma cuota mensual de escaneos del usuario.
   - Protegido por pruebas de regresión en `src/lib/__tests__/ocrParser.test.ts` usando salidas reales de Tesseract.

## 3. Pipeline de analítica
`state.bets` + `state.ref` → `computeBets()` (`src/lib/betMath.ts`) → `ComputedBet[]` → agregadores en `src/lib/analytics.ts` → las 8 vistas en `src/views/`. Toda la matemática derivada vive en funciones puras testeadas; nunca se duplica lógica de cálculo dentro de componentes React.
