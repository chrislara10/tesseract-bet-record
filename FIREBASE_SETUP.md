# Guía rápida: Lanzar VaultKeeper (`vaultkeeper.bet`) gratis (\$0) para tus amigos

La beta funciona con Firebase Spark y OCR local. El proxy de IA y Stripe requieren Cloud Functions en Blaze y pueden generar cargos. El proyecto vaultkeeperbet conserva su proxy desplegado. En proyectos nuevos sin VITE_FUNCTIONS_URL se usa el modo local.

## 1. Crear tu proyecto en Firebase (2 minutos)
1. Entra a https://console.firebase.google.com y crea un proyecto (plan **Spark** gratis).
2. En **Authentication → Sign-in method**, activa:
   - **Correo electrónico / contraseña**
   - **Google**
3. En **Firestore Database**, haz clic en **Crear base de datos** (elige modo producción y región cercana, ej. `us-central1` o `nam5`).
4. En **Configuración del proyecto → Tus apps → Web (`</>`)**, registra la app y copia los 6 valores de `firebaseConfig`.

## 2. Configurar variables de entorno
1. Copia `.env.example` a `.env.local`:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Pega tus 6 valores `VITE_FIREBASE_*` en `.env.local`.
3. Para usar Gemini en modo local, introduce una clave personal en el escáner. Se conserva en memoria hasta recargar la página. Nunca incluyas una clave privada en variables del frontend. Si publicaste una clave anteriormente, revócala y reemplázala.

En instalaciones existentes, publica primero las reglas de Firestore que permiten el documento privado `users/{uid}/config/movements`. Después publica las funciones y el cliente. Recarga las pestañas abiertas antes de editar movimientos para evitar escrituras desde versiones anteriores.

## 3. Subir las reglas privadas y publicar la app en Spark (\$0)
Las reglas en `firestore.rules` bloquean estrictamente el acceso cruzado: **cada usuario solo puede leer y escribir `users/{su_uid}/bets/*` y `users/{su_uid}/config/ref`**, limitan el plan gratis a **1 Bankroll o 2 para fundadores**, y bloquean en cliente `plan`, `stripeCustomerId`, `subscriptionStatus` y `usage/{YYYY-MM}`.

```powershell
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use --add
npm run build
npx -y firebase-tools@latest deploy --only hosting,firestore
```

Al terminar, Firebase te da tu URL HTTPS (`https://tu-proyecto.web.app`) lista para compartir con tus amigos. Para regalarle **PRO** a un amigo beta, edita `users/{su_uid}` en Firestore Console y agrega `plan: "pro"`.

### Conectar tu dominio propio (`vaultkeeper.bet`)
1. En **Firebase Console → Hosting → Agregar dominio personalizado**, ingresa `vaultkeeper.bet` (y `www.vaultkeeper.bet` redirigido a `vaultkeeper.bet`) y copia los registros DNS (`A` / `TXT`) en tu registrador de dominio. Firebase emite el certificado SSL gratis automáticamente.
2. En **Firebase Console → Authentication → Settings → Authorized domains**, agrega `vaultkeeper.bet` (sin `https://`) para que **Google Sign-In** funcione en tu dominio.

## 4. Etapa 2: Activar cobros con Stripe y proxy IA (`functions/`)
Cuando valides con tus amigos y quieras monetizar (plan Blaze pago por uso):
1. Instala dependencias y compila `functions/`:
   ```powershell
   cd functions
   npm install
   npm run build
   cd ..
   ```
2. Guarda los secretos en Firebase Secret Manager:
   ```powershell
   npx -y firebase-tools@latest functions:secrets:set GEMINI_API_KEY
   npx -y firebase-tools@latest functions:secrets:set STRIPE_SECRET_KEY
   npx -y firebase-tools@latest functions:secrets:set STRIPE_WEBHOOK_SECRET
   npx -y firebase-tools@latest functions:secrets:set STRIPE_PRO_PRICE_ID
   npx -y firebase-tools@latest functions:secrets:set STRIPE_PRO_ANNUAL_PRICE_ID
   ```
3. Despliega `functions` (`scanBetSlip`, `createCheckoutSession`, `stripeWebhook`), pega la URL base en `VITE_FUNCTIONS_URL` dentro de `.env.local` y vuelve a correr `npm run build` + `firebase deploy --only hosting`.
