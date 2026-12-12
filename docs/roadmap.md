# Roadmap — De Beta Privada (\$0) a Producto Monetizable

## Fase 1: Beta privada con amigos (Actual — \$0/mes)
- [x] Paridad completa con las 8 pestañas de `SportsbookScout Bet Tracker v10.xlsx` + import/export `.xlsx`/`.csv`.
- [x] UX visual estilo BetJournal (`Summary` con calendario/destacados, `Bet Log` en Tarjetas + Tabla Excel, modal dividido de escaneo).
- [x] Escáner híbrido **Gemini 4 Vision (`gemini-4-hydrogen`)** + respaldo local **Tesseract.js** con soporte de Parlays y SGP.
- [x] Firebase Auth (Google + Correo), Firestore privado por usuario y `firestore.rules` endurecidas.
- [ ] Desplegar en Firebase Spark (`FIREBASE_SETUP.md`) y validar 2 semanas con grupo de amigos reales.

## Fase 2: Endurecimiento antes de abrir al público
- [ ] **Code-splitting en Vite (`manualChunks`):** separar `firebase`, `xlsx`, `recharts` y `tesseract.js` para reducir el bundle inicial (< 500 kB por chunk).
- [ ] **Proxy seguro para IA Visión:** mover `scanBetSlipWithGemini` a **Firebase AI Logic** o una Cloud Function autenticada para no pedir API Key al usuario final y aplicar límite diario de escaneos por plan.
- [ ] **Onboarding guiado (30s):** banco inicial por casa, moneda (`MXN` / `USD` / `EUR`) y meta mensual opcional.

## Fase 3: Monetización (Freemium → Pro)
- **Plan Gratis:** registro manual ilimitado, 8 pestañas analíticas, 5–10 escaneos IA/mes, 1 bankroll.
- **Plan Pro (Stripe Checkout + Webhook):**
  - Escaneos IA ilimitados de boletos (Parlays, SGP y cualquier casa).
  - Múltiples bankrolls + metas diarias/semanales/mensuales.
  - Exportación avanzada y alertas de CLV/racha.
  - Webhook de Stripe actualiza `users/{uid}.plan = "pro"` vía Admin SDK (ya protegido contra manipulación del cliente en `firestore.rules`).
