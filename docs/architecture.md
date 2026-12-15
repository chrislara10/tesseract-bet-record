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

## 2. Escáner híbrido de boletos (VLM + OCR local)
Orquestado en `src/components/BetModal.tsx`:
1. **Motor principal — Gemini 4 Vision (`src/lib/geminiScanner.ts`):**
   - SDK `@google/genai`, método `ai.interactions.create`, modelo `gemini-4-hydrogen`, `store: false` (privacidad), `response_format` JSON con esquema estricto.
   - Extrae íconos visuales (`✅` = `Win`, `❌` = `Loss`), balones de deporte para inferir `league`, decimales exactos, momio total del boleto (`odds`), importe (`betAmount`) y el arreglo completo `legs[]` para **Parlays** y **Same Game Parlays (SGP)**.
   - Lee la API Key desde `localStorage` (`bettracker.gemini_api_key`) o `VITE_GEMINI_API_KEY`.
2. **Respaldo automático — Tesseract.js (`src/lib/ocrParser.ts`):**
   - Si no hay API Key o Gemini falla/agota cuota, cae automáticamente a `recognize(file, 'eng+spa')` en el navegador.
   - Normaliza errores frecuentes de Tesseract en boletos MX (`0+186` / `0-294` por `@`, `©` entre equipos, `más de225` sin espacio, `CREADOR DE APUESTAS`, `Apuesta Combinada`).
   - Protegido por pruebas de regresión en `src/lib/__tests__/ocrParser.test.ts` usando salidas reales de Tesseract.

## 3. Pipeline de analítica
`state.bets` + `state.ref` → `computeBets()` (`src/lib/betMath.ts`) → `ComputedBet[]` → agregadores en `src/lib/analytics.ts` → las 8 vistas en `src/views/`. Toda la matemática derivada vive en funciones puras testeadas; nunca se duplica lógica de cálculo dentro de componentes React.
