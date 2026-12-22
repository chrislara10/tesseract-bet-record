# Roadmap — De Beta Privada (\$0) a Producto Monetizable

## Fase 1: Beta privada con amigos (Completada — \$0/mes)
- [x] Paridad completa con las 8 pestañas de `SportsbookScout Bet Tracker v10.xlsx` + import/export `.xlsx`/`.csv`.
- [x] UX visual estilo BetJournal (`Summary` con calendario/destacados, `Bet Log` en Tarjetas + Tabla Excel, modal dividido de escaneo).
- [x] Escáner híbrido **Gemini 4 Vision (`gemini-4-hydrogen`)** + respaldo local **Tesseract.js** con soporte de Parlays y SGP.
- [x] Firebase Auth (Google + Correo), Firestore privado por usuario y `firestore.rules` endurecidas.
- [x] Desplegado en producción en `https://vaultkeeper.bet` (Cloudflare Workers + Firebase `vaultkeeperbet`).

## Fase 2: Endurecimiento antes de abrir al público (Completada)
- [x] **Code-splitting en Vite (`manualChunks` + `React.lazy` + `import()` dinámico):** separar `firebase-auth`, `firebase-firestore`, `xlsx`, `recharts`, `tesseract.js`, `@google/genai` y vistas/modales diferidos (`index.js` bajó a ~115 kB / 33 kB gzip).
- [x] **Onboarding guiado + Moneda + Freebets + Tarjetas virales:** selector `MXN / USD / EUR` sincronizado en nube, switch `Freebet` (SNR) y tarjetas compartibles 9:16 / 4:5 de racha, pick y resumen mensual con `vaultkeeper.bet`.
- [x] **Proxy seguro para IA Visión + Monetización Stripe (Firebase Blaze):** desplegadas las 5 Cloud Functions (`scanBetSlip`, `createCheckoutSession`, `createPortalSession`, `stripeWebhook`, `deleteMyAccount`) en `us-central1-vaultkeeperbet`.

## Fase 3: Monetización (Freemium → Pro)
- **Plan Gratis:** registro manual ilimitado, 8 pestañas analíticas, **10 escaneos de tickets en los primeros 30 días de bienvenida y 3 escaneos/mes recurrentes** (cuota unificada sin bypass de OCR local; requiere email verificado desde el 3er escaneo), 1 bankroll (2 para usuarios Beta Fundadores `< 2027-01-01`).
- **Plan Pro (\$129 MXN/mes · \$999 MXN/año — Stripe Checkout + Webhook):**
  - Escaneos de boletos ilimitados (*Fair-Use* 500/mes) + **Escaneo en Lote de hasta 5 capturas simultáneas**.
  - Múltiples bankrolls + metas diarias/semanales/mensuales.
  - Exportación avanzada y alertas de CLV/racha.
  - Webhook de Stripe actualiza `users/{uid}.plan = "pro"` vía Admin SDK (ya protegido contra manipulación del cliente en `firestore.rules`).
