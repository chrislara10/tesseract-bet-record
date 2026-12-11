# Guía rápida: Lanzar BetTracker gratis (\$0) para tus amigos

Todo corre en el **plan Spark gratuito de Firebase (\$0/mes, sin tarjeta)** + **capa gratuita de Google AI Studio** para el escáner con Gemini 4.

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
3. *(Opcional)* Obtén tu API Key gratuita de Gemini en https://aistudio.google.com/apikey y pégala en `VITE_GEMINI_API_KEY` (o déjala vacía para que cada amigo pegue la suya en el modal de **Escanear**).

## 3. Subir las reglas privadas y publicar la app (1 comando)
Las reglas en `firestore.rules` bloquean estrictamente el acceso cruzado: **cada usuario solo puede leer y escribir `users/{su_uid}/bets/*` y `users/{su_uid}/config/ref`**, y los campos de suscripción (`plan`, `stripeCustomerId`, `subscriptionStatus`) quedan protegidos contra edición del cliente para cuando monetices.

```powershell
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use --add
npm run build
npx -y firebase-tools@latest deploy
```

Al terminar, Firebase te da tu URL HTTPS (`https://tu-proyecto.web.app`) lista para compartir con tus amigos.

## 4. Camino a monetización (cuando valides con tus amigos)
- **Plan Pro / límites:** agrega Stripe Checkout + una Cloud Function (webhook) que actualice `users/{uid}.plan = "pro"` (el cliente ya no puede falsificar ese campo gracias a `firestore.rules`).
- **Protección de Gemini API Key:** al pasar a producción pública, mueve la llamada de `geminiScanner.ts` a Firebase AI Logic o una Cloud Function para no exponer la key en el cliente y aplicar cuotas por plan (`free` vs `pro`).
