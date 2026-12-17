# Roadmap — De Beta Privada (\$0) a Producto Monetizable

## Fase 1: Beta privada con amigos (Actual — \$0/mes)
- [x] Paridad completa con las 8 pestañas de `SportsbookScout Bet Tracker v10.xlsx` + import/export `.xlsx`/`.csv`.
- [x] UX visual estilo BetJournal (`Summary` con calendario/destacados, `Bet Log` en Tarjetas + Tabla Excel, modal dividido de escaneo).
- [x] Escáner híbrido **Gemini 4 Vision (`gemini-4-hydrogen`)** + respaldo local **Tesseract.js** con soporte de Parlays y SGP.
- [x] Firebase Auth (Google + Correo), Firestore privado por usuario y `firestore.rules` endurecidas.
- [ ] Desplegar en Firebase Spark (`FIREBASE_SETUP.md`) y validar 2 semanas con grupo de amigos reales.

## Fase 2: Endurecimiento antes de abrir al público
- [x] **Code-splitting en Vite (`manualChunks` + `React.lazy` + `import()` dinámico):** separar `firebase-auth`, `firebase-firestore`, `xlsx`, `recharts`, `tesseract.js`, `@google/genai` y vistas/modales diferidos (`index.js` bajó a ~115 kB / 33 kB gzip).
- [x] **Onboarding guiado + Moneda + Freebets + Tarjetas virales:** selector `MXN / USD / EUR` sincronizado en nube, switch `Freebet` (SNR) y tarjetas compartibles 9:16 / 4:5 de racha, pick y resumen mensual con `vaultkeeper.bet`.
- [ ] **Proxy seguro para IA Visión + Monetización Stripe (Firebase Blaze):** desplegar Cloud Functions (`scanBetSlip`, `createCheckoutSession`, `stripeWebhook`) y configurar `VITE_FUNCTIONS_URL`.

## Fase 3: Monetización (Freemium → Pro)
- **Plan Gratis:** registro manual ilimitado, 8 pestañas analíticas, 5–10 escaneos IA/mes, 1 bankroll.
- **Plan Pro (Stripe Checkout + Webhook):**
  - Escaneos IA ilimitados de boletos (Parlays, SGP y cualquier casa).
  - Múltiples bankrolls + metas diarias/semanales/mensuales.
  - Exportación avanzada y alertas de CLV/racha.
  - Webhook de Stripe actualiza `users/{uid}.plan = "pro"` vía Admin SDK (ya protegido contra manipulación del cliente en `firestore.rules`).
