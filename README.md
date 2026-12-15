# VaultKeeper (`vaultkeeper.bet`)

Diario de apuestas deportivas y analítica de bankroll basado en las 8 pestañas de `SportsbookScout Bet Tracker v10.xlsx`, con escáner híbrido de boletos (**IA Visión Gemini 4** + respaldo local **Tesseract.js**) y sincronización privada por usuario en **Firebase Spark (\$0)**.

## Qué incluye
- **8 vistas completas con paridad de fórmulas Excel:** `Summary`, `Bet Log` (Tarjetas estilo BetJournal + Tabla Excel de 17 columnas), `Bankroll`, `League`, `Teams`, `Tags`, `Team Trends` y `REF`.
- **Escáner de boletos híbrido (Parlays y SGP):**
  - **IA Visión (`gemini-4-hydrogen`):** lee íconos `✅`/`❌`, deportes, decimales exactos, momios totales y todas las selecciones de combinadas y Same Game Parlays en JSON estructurado.
  - **Respaldo local (`tesseract.js`):** 100% gratis en el navegador si no hay API Key configurada.
- **Importación y exportación directa:** soporta `.xlsx` y `.csv` sin perder fórmulas ni catálogos.
- **Cuentas privadas multi-usuario (Firebase Spark \$0):** autenticación con Google o correo y aislamiento estricto por dueño en `firestore.rules` (campos de suscripción bloqueados en cliente para futura monetización).

## Inicio rápido
```bash
npm install
npm run dev
```

Abre `http://localhost:5173/`. Funciona al instante en modo local (`localStorage`) sin configurar variables de entorno.

## Scripts
- `npm run dev` — servidor de desarrollo Vite.
- `npm test` — pruebas unitarias (`betMath`, `excelIO`, `ocrParser`).
- `npm run build` — verificación TypeScript (`tsc -b`) + build de producción.
- `npm run check` — ejecuta tests y build completo.

## Publicar gratis para amigos (Firebase Spark)
Sigue la guía paso a paso en [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) y usa [.env.example](./.env.example) como plantilla para tu `.env.local`.

## Documentación técnica
- [AGENTS.md](./AGENTS.md) — reglas del proyecto y punteros de contexto para agentes de IA.
- [docs/architecture.md](./docs/architecture.md) — arquitectura de datos, Firebase y escáner híbrido.
- [docs/domain-glossary.md](./docs/domain-glossary.md) — fórmulas de apuestas y modelo de dominio.
- [docs/roadmap.md](./docs/roadmap.md) — plan de beta privada a monetización Pro.
