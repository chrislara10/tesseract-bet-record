# Diseño: Cimientos SEO, GEO y Portada Pública Indexable (`vaultkeeper.bet`)

**Fecha:** 2026-12-23
**Estado:** Listo para aprobación (Builder Check superado)
**Dominio objetivo:** `https://vaultkeeper.bet/`

---

## 1. Intención y Por Qué

`https://vaultkeeper.bet/` ya está desplegado en producción (Cloudflare Workers Static Assets + Firebase `vaultkeeperbet`), pero hoy tiene **0 páginas indexadas en Google** y sufre tres bloqueos estructurales:

1. **Colisión de entidad y marca:** Buscar *"Vault Keeper"* en Google devuelve un juego de casino/slot (*Vault Keeper* de WorldMatch) y una app de cartas coleccionables (`vaultkeeper.app`). Google y los motores de respuesta con IA (ChatGPT, Perplexity, Google AI Overviews) no tienen texto ni datos estructurados para distinguir que `vaultkeeper.bet` es un software privado en español de **control de `Bankroll` y registro de apuestas deportivas**.
2. **Contenido invisible / *thin content* en `/`:** `index.html` entrega `<div id="root"></div>` vacío. Al hidratar React, `App.tsx` muestra primero una pantalla intermedia (`"Cargando tu cuenta privada..."` mientras resuelve `onAuthStateChanged`) y luego la tarjeta de login de `AuthGate.tsx` (~50 palabras). Para crawlers sin JS la página está en blanco; para crawlers con JS o visitantes nuevos es solo un muro de login sin explicación del producto, provocando alto rebote y un salto de diseño (`CLS`) al pasar del texto de carga al formulario.
3. **Ausencia de infraestructura técnica de descubrimiento y *soft-404* global:**
   - No existen `public/robots.txt`, `public/sitemap.xml`, `public/llms.txt`, `public/og-image.png` ni `public/404.html`.
   - Faltan etiquetas Open Graph (`og:description`, `og:image`, `og:type`, `og:locale`), Twitter Cards y JSON-LD Schema.org.
   - `wrangler.jsonc` usa `"not_found_handling": "single-page-application"` aunque la app no usa rutas por `pathname` (solo pestañas en estado React y `/?upgrade=success`). Como resultado, cualquier URL inexistente (incluidos sondeos a `/.well-known/*`) responde HTTP `200 OK` con `index.html`, generando *soft-404* en Google Search Console y fallos en Lighthouse Agentic Browsing (`http-404`).

El objetivo de esta Fase 1 es **dejar `https://vaultkeeper.bet/` técnicamente impecable, indexable sin depender de JavaScript y lista para convertir visitas orgánicas o de redes sociales en cuentas o sesiones demo**, sin agregar servidores ni costos mensuales (\$0 de infraestructura).

---

## 2. Metas, No-Metas y Anti-Metas

### Metas
- **Portada pública indexable (650–950 palabras útiles en español)** integrada en `/` junto al acceso (`AuthGate.tsx`), manteniendo **cero clics extra** para usuarios que llegan a iniciar sesión o crear cuenta.
- **Paridad HTML sin JavaScript + `CLS <= 0.05`:** Pre-renderizar en `index.html` (dentro de `<div id="root">`) la estructura semántica principal (`<header>`, `<main>`, `<h1>`, secciones clave y `<footer>`) y evitar que `!authReady` borre la portada con `"Cargando tu cuenta privada..."` en visitantes anónimos o bots.
- **Metadatos y vista previa social completos:** `<title>` (30–60 caracteres), `<meta name="description">` (120–160 caracteres, sin repetir el título), Open Graph + Twitter Card con imagen PNG real `1200x630` (`< 200 KB`) en `public/og-image.png`.
- **Datos estructurados JSON-LD verificados:** `@graph` con `Organization`, `WebSite` y `WebApplication` usando únicamente hechos y precios verificados del código (`Gratis \$0`, `PRO Mensual \$129 MXN`, `PRO Anual \$999 MXN`).
- **Descubrimiento para buscadores y agentes de IA + HTTP 404 real:** `public/robots.txt` (RFC 9309), `public/sitemap.xml`, `public/llms.txt` (compatible con Lighthouse 13.8), `public/404.html` (`noindex`) y `"not_found_handling": "404-page"` en `wrangler.jsonc`.
- **Tests automatizados de regresión SEO:** Suite en `src/lib/__tests__/seoAssets.test.ts` integrada en `npm run check`.

### No-Metas (diferidas a Fase 2)
- Blog, artículos editoriales de 1,500+ palabras o ruteo multipágina (`/blog/...`, `/calculadora-clv`, `/vs-bet-analytix`).
- Migrar de Vite SPA a Next.js, Astro o SSR con servidor pagado.
- Internacionalización multi-idioma (`hreflang` en inglés/portugués); el producto hoy está enfocado 100% en hispanohablantes (`lang="es"`).

### Anti-Metas (lo que haría fallar este trabajo aunque compile)
- **Fricción para usuarios actuales:** Poner el formulario de login detrás de un modal oculto o en otra ruta `/login` que obligue a dar clics extra cada vez que alguien entra a `vaultkeeper.bet`.
- **Datos inventados o esquemas retirados:** Inventar `aggregateRating`, reseñas falsas, conteos de usuarios no verificados o perfiles sociales inexistentes (`sameAs`), o usar `HowTo` (deprecado sep 2023) / `FAQPage` buscando rich results (retirado por Google el 7 de mayo de 2026).
- **Romper invariantes de `AGENTS.md`:** Alterar fórmulas de `src/lib/betMath.ts`, romper el modo local sin variables de Firebase (`isFirebaseConfigured === false`), debilitar `Content-Security-Policy` o `firestore.rules`, o traducir términos estándar en inglés (`Bankroll`, `Moneyline`, `Spread`, `Odds`, `CLV`, `ROI`, `Win`, `Loss`, `Push`, `Pending`).

---

## 3. Restricciones Técnicas

1. **Invariantes de `AGENTS.md`:**
   - Español natural en UI manteniendo términos estándar de apuestas en inglés (`Bankroll`, `Moneyline`, `Spread`, `Odds`, `CLV`, `ROI`, `Win`, `Loss`, `Push`, `Pending`).
   - Infraestructura \$0 (Cloudflare Workers Static Assets + Firebase existente).
   - `npm run check` (`vitest run && tsc -b && vite build`) debe terminar con código `0`.
   - Si `isFirebaseConfigured === false`, la app local sigue entrando directo al tracker con `localStorage` sin bloquear tests ni demos offline.
2. **Content-Security-Policy (`public/_headers` y `firebase.json`):**
   - `script-src 'self' 'wasm-unsafe-eval' https://apis.google.com https://cdn.jsdelivr.net` no permite `<script>` ejecutables inline, pero **sí permite `<script type="application/ld+json">`** porque HTML5 y CSP3 lo tratan como bloque de datos no ejecutable. No se deben agregar scripts JS inline en `index.html` ni `404.html`.
   - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` e `img-src 'self' data: blob: https://*.googleusercontent.com` permiten estilos locales y `/og-image.png` / `/icon.svg` servidos desde el mismo origen.
3. **Calidad de metadatos y contenido (`claude-seo` Quality Gates):**
   - `<title>`: entre 30 y 60 caracteres.
   - `<meta name="description">`: entre 120 y 160 caracteres, sin abrir repitiendo el `<title>` ni usar plantillas genéricas.
   - Exactamente un `<h1>` en portada, jerarquía lógica `<h1>` → `<h2>` → `<h3>` sin saltos de nivel, y mínimo 600 palabras reales en la landing.

---

## 4. Enfoques Evaluados

| Enfoque | Qué hace | Ventajas | Qué sacrifica | Decisión |
|---|---|---|---|---|
| **Opción 1 (Elegida): Landing + Acceso unificados en `/` + HTML pre-hidratación + Kit Técnico** | Combina Hero + tarjeta de acceso arriba del pliegue en `AuthGate.tsx`, secciones informativas debajo, fallback HTML semántico en `index.html` y archivos técnicos en `public/` + `404-page` en `wrangler.jsonc`. | \$0 costo, cero dependencias nuevas, 0 clics extra para iniciar sesión, contenido completo sin JS, `CLS` controlado y elimina *soft-404*. | Arranca con una sola URL indexable (`/`); futuras calculadoras o comparativas vivirán en rutas estáticas de Fase 2. | **Seleccionada por el usuario** |
| **Opción 2: Separar `/` (HTML estático) y `/app` (SPA React)** | Sirve una landing HTML pura en `/` sin cargar React y mueve el tracker a `/app`. | Cero JS de aplicación en `/`. | Añade un clic extra a usuarios recurrentes y obliga a reconfigurar rutas, PWA `start_url` y callbacks de Stripe (`/?upgrade=success`). | Descartada |
| **Opción 3: Solo archivos técnicos y `<head>` sin tocar `AuthGate`** | Añade `robots.txt`, `sitemap.xml`, `og-image.png` y JSON-LD dejando solo la caja de login. | Implementación mínima. | No corrige *thin content* (~50 palabras) ni diferencia la marca frente al slot de casino *Vault Keeper*. | Descartada |

---

## 5. Diseño Detallado

### 5.1 Arquitectura Visual y Semántica de `/` (`AuthGate.tsx` + pre-hidratación en `index.html`)

Se mantiene intacta la identidad visual existente (*NexBank Dark Glass*: fondo `#0a1628` → `#0f1d32`, acentos cobalto `#0066ff` y violeta `#6554c0`, tipografías `Space Grotesk`, `Inter` y `Space Mono`).

#### Boceto de disposición (Desktop 2 columnas arriba del pliegue; Mobile apilado con acceso inmediato)

```text
+-----------------------------------------------------------------------------------+
| [VK] VaultKeeper                     Funciones · Vs Excel · Planes · [Modo Demo]  |
+-----------------------------------------------------------------------------------+
|  HERO (Columna Izquierda - 7 cols)        |  TARJETA DE ACCESO (Derecha - 5 cols) |
|  [Seguridad bancaria · Diario privado]    |  +---------------------------------+  |
|  H1: Control de Bankroll y registro de    |  | Iniciar sesión / Crear cuenta   |  |
|      apuestas deportivas con IA Visión    |  | [ Continuar con Google ]        |  |
|  Subtítulo: Escanea tus tickets en        |  | -------- o con tu correo ------ |  |
|  segundos, separa tu Bankroll por         |  | Correo: [ tu@correo.com       ] |  |
|  sportsbook y mide ROI, CLV y rachas      |  | Clave:  [ ****************    ] |  |
|  con precisión 100% compatible con Excel. |  | [ Iniciar sesión ]              |  |
|                                           |  | ¿Primera vez? Crea cuenta gratis|  |
|  [Crear cuenta gratis] [Probar demo local]|  | Entrar en modo demo (sin nube)  |  |
|  ✓ MXN · USD · EUR  ✓ Parlays, SGP y      |  +---------------------------------+  |
|    Freebets  ✓ Privado (no somos bookie)  |                                       |
+-----------------------------------------------------------------------------------+
|  H2: Cómo funciona VaultKeeper (3 tarjetas: Escáner IA+OCR / Bankroll / CLV+ROI)  |
+-----------------------------------------------------------------------------------+
|  H2: 8 vistas analíticas con paridad total de Excel (.xlsx y .csv)                |
|      (Summary, Bet Log, Bankroll, League, Teams, Tags, Team Trends, Ajustes)      |
+-----------------------------------------------------------------------------------+
|  H2: VaultKeeper vs llevar tus apuestas en hojas de Excel (<table> semántica)     |
+-----------------------------------------------------------------------------------+
|  H2: Planes claros en MXN, sin letra chica (Gratis $0 vs PRO $129/mes · $999/año) |
+-----------------------------------------------------------------------------------+
|  H2: Preguntas frecuentes (<details>/<summary> HTML nativos, sin FAQPage schema)  |
+-----------------------------------------------------------------------------------+
|  FOOTER: Privacidad · Términos · Soporte (soporte@vaultkeeper.bet)                |
|          Aviso: Herramienta personal de analítica; no es casa de apuestas.        |
+-----------------------------------------------------------------------------------+
```

*(Decisión técnica / nuestra propuesta)* En **móvil (`< lg`)**, el bloque superior muestra compacto el badge + `<h1>` + resumen de 2 líneas e **inmediatamente debajo la tarjeta de acceso**, seguida por el resto de las secciones. Así un usuario móvil recurrente no tiene que hacer scroll largo para iniciar sesión, y Google Mobile-First sigue teniendo el `<h1>` y la propuesta de valor en el primer pantallazo.

#### Contenido verificado de cada sección (mínimo ~750 palabras totales)
1. **Hero (`<h1>` único):**
   - `<h1>`: *"Control de Bankroll y registro de apuestas deportivas con IA Visión"*
   - Explica claramente qué es VaultKeeper (diario privado y rastreador analítico para apostadores deportivos en `MXN`, `USD` y `EUR`) y qué **no** es (no es casa de apuestas, no vende picks ni pide credenciales bancarias).
   - En móvil y desktop incluye ancla rápida al formulario y botón directo *"Probar demo local (sin cuenta)"* (`onContinueDemo`).
2. **Cómo funciona (`<h2>` + 3 `<h3>`):**
   - **Escáner híbrido IA Visión + OCR local:** sube captura de tu boleto simple, Parlay, Same Game Parlay (SGP) o `Freebet` (SNR); extrae `Odds`, monto, mercado (`Moneyline`, `Spread`, totales, props) y calcula `toWin` automáticamente, con retención desactivada (`store: false`) o respaldo OCR en tu propio navegador.
   - **Gestión real de `Bankroll` por sportsbook:** registra depósitos, retiros y bonos por casa de apuestas, define tu unidad fija (`Flat Unit Stake`) y consulta saldo disponible en tiempo real.
   - **Analítica profesional (`ROI`, `CLV` y calendario):** evalúa si estás batiendo la línea de cierre (`CLV`), revisa tu calendario mensual de ganancias/pérdidas, rachas `Win`/`Loss`/`Push`/`Pending` y genera tarjetas compartibles 9:16 o 4:5.
3. **Las 8 vistas con paridad Excel (`<h2>`):**
   - Describe brevemente las 8 pestañas reales del producto (`Summary`, `Bet Log`, `Bankroll`, `League`, `Teams`, `Tags`, `Team Trends` y `Ajustes`) y la importación/exportación directa en `.xlsx` y `.csv` compatible con `SportsbookScout Bet Tracker v10.xlsx`.
4. **Tabla comparativa `VaultKeeper vs Hojas de Excel` (`<h2>` + `<table>` HTML real):**
   - Compara en 5 filas verificables: Captura de tickets desde el celular, Cálculo de `CLV` y `Flat Unit Stake`, Separación de saldos por sportsbook, Respaldo privado y acceso móvil PWA, e Importación/exportación `.xlsx`/`.csv`. Las tablas HTML reales facilitan citación directa en motores GEO (AI Overviews / Perplexity / ChatGPT).
5. **Planes y precios (`<h2>`):**
   - Usa exactamente las constantes exportadas de `src/lib/cloudStore.ts` (`FREE_WELCOME_SCANS_PER_MONTH = 10`, `FREE_RECURRING_SCANS_PER_MONTH = 3`, `FREE_MAX_BANKROLLS_BETA = 2` antes del `2027-01-01` / `1` estándar después) y precios de `PaywallModal.tsx`:
     - **Plan Gratis (\$0):** registro manual ilimitado, import/export `.xlsx`/`.csv`, las 8 vistas analíticas, 10 escaneos con IA los primeros 30 días (3/mes después) y hasta 2 bankrolls gratis para cuentas fundadoras antes del 31 de diciembre de 2026 (1 bankroll estándar después). Sin tarjeta.
     - **VaultKeeper PRO (\$129 MXN/mes o \$999 MXN/año — ahorro de 35%):** escaneos de tickets con IA ilimitados (*fair-use* 500/mes), escaneo en lote de hasta 5 capturas simultáneas y bankrolls ilimitados. Cancelación en cualquier momento vía Stripe.
6. **Preguntas frecuentes (`<h2>` + 5 bloques `<details><summary>`):**
   - Responde dudas reales de búsqueda: *¿VaultKeeper es una casa de apuestas o maneja dinero real?*, *¿Cómo funciona el escáner de boletos con IA Visión y OCR?*, *¿Qué es el CLV (Closing Line Value) y cómo lo calcula VaultKeeper?*, *¿Puedo importar o exportar mi archivo de Excel actual?*, *¿Qué incluye el plan Gratis y cuánto cuesta VaultKeeper PRO?*.
   - **Regla estricta Schema:** Se renderiza como HTML semántico visible, **sin** bloque `FAQPage` en JSON-LD (retirado de resultados enriquecidos de Google el 7 de mayo de 2026).
7. **Footer legal y de confianza (`<footer>`):**
   - Botones/enlaces que abren `InfoModal` en `Privacidad`, `Términos` y `Soporte`, enlace directo `mailto:soporte@vaultkeeper.bet`, y leyenda explícita de uso informativo y juego responsable (+18).

### 5.2 Transición sin Salto Visual (`CLS`) entre `index.html` y `App.tsx`

1. **Fallback semántico en `index.html`:** Dentro de `<div id="root">...</div>` se incluye una versión estática limpia del mismo encabezado, `<h1>`, propuesta de valor, resumen de funciones, tabla comparativa, planes, preguntas frecuentes y footer (usando clases utilitarias/CSS ya presentes en `src/index.css` más reglas mínimas de layout para que luzca ordenado incluso antes de hidratar). Cuando `createRoot(document.getElementById('root')!).render(...)` monta React, reemplaza el contenido de `#root`.
2. **Protección contra borrado en `!authReady` (`src/App.tsx`):**
   - Se guarda en `localStorage` una bandera ligera no sensible `vk_auth_hint = '1'` cuando `onAuthStateChanged` detecta usuario autenticado, y se limpia cuando recibe `null` o al cerrar sesión.
   - Si `!authReady` y `vk_auth_hint === '1'` (usuario recurrente con sesión activa): se muestra la pantalla discreta `"Cargando tu cuenta privada..."` para no parpadear la landing antes de abrir `Summary`.
   - Si `!authReady` y `vk_auth_hint !== '1'` (visitante nuevo, sesión cerrada o Googlebot / crawler): `App.tsx` renderiza directamente `<AuthGate onContinueDemo={() => setDemoMode(true)} authInitializing />`, donde toda la landing permanece estática en pantalla (`CLS` cercano a `0`) y solo los botones de Firebase Auth se habilitan apenas `authReady` pasa a `true` (~150 ms). Si un bot bloquea llamadas externas a Firebase Auth, la landing completa permanece renderizada en el DOM.

### 5.3 Metadatos `<head>` y JSON-LD en `index.html`

- **`<title>` (56 caracteres):**
  `Control de Bankroll y Registro de Apuestas | VaultKeeper`
- **`<meta name="description">` (152 caracteres):**
  `Escanea tickets con IA Visión u OCR, mide tu ROI y CLV por sportsbook y sincroniza con Excel. Crea tu diario privado gratis o prueba la demo sin cuenta.`
- **`<meta name="robots">`:** `index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1`
- **Canonical:** `https://vaultkeeper.bet/`
- **Open Graph completo:**
  - `og:type`: `website`
  - `og:locale`: `es_MX`
  - `og:site_name`: `VaultKeeper`
  - `og:title`: `Control de Bankroll y Registro de Apuestas | VaultKeeper`
  - `og:description`: misma descripción de 152 caracteres
  - `og:url`: `https://vaultkeeper.bet/`
  - `og:image`: `https://vaultkeeper.bet/og-image.png`
  - `og:image:type`: `image/png`
  - `og:image:width`: `1200`
  - `og:image:height`: `630`
  - `og:image:alt`: `VaultKeeper — Diario privado de apuestas deportivas, escáner con IA Visión y control de Bankroll`
- **Twitter Card:**
  - `twitter:card`: `summary_large_image`
  - `twitter:title`: `Control de Bankroll y Registro de Apuestas | VaultKeeper`
  - `twitter:description`: misma descripción de 152 caracteres
  - `twitter:image`: `https://vaultkeeper.bet/og-image.png`
  - `twitter:image:alt`: mismo texto alternativo descriptivo
- **JSON-LD (`<script type="application/ld+json">`):**
  Un único bloque `@context: "https://schema.org"` con `@graph` conteniendo:
  1. `Organization` (`@id: "https://vaultkeeper.bet/#organization"`, `name: "VaultKeeper"`, `url: "https://vaultkeeper.bet/"`, `logo: "https://vaultkeeper.bet/og-image.png"`, `email: "soporte@vaultkeeper.bet"`, `contactPoint` de soporte en español). Sin `sameAs` inventados.
  2. `WebSite` (`@id: "https://vaultkeeper.bet/#website"`, `url: "https://vaultkeeper.bet/"`, `name: "VaultKeeper"`, `inLanguage: "es"`, `publisher: { "@id": "https://vaultkeeper.bet/#organization" }`).
  3. `WebApplication` (`@id: "https://vaultkeeper.bet/#app"`, `name: "VaultKeeper"`, `url: "https://vaultkeeper.bet/"`, `inLanguage: "es"`, `applicationCategory: "FinanceApplication"`, `operatingSystem: "Web, PWA (iOS, Android, Windows, macOS)"`, `browserRequirements: "Navegador moderno compatible con HTML5"`, `image: "https://vaultkeeper.bet/og-image.png"`, `publisher: { "@id": "https://vaultkeeper.bet/#organization" }`, `featureList` verificada y `offers` con los 3 planes reales en `MXN`: Gratis `"0"`, PRO Mensual `"129"`, PRO Anual `"999"`).

### 5.4 Archivos Estáticos en `public/` y Configuración de Edge (`wrangler.jsonc`)

1. **`public/og-image.png` (`1200x630`, PNG optimizado `< 200 KB`):**
   - Imagen Open Graph generada con la estética oscura `#0a1628` / `#0052cc` / `#6554c0` de VaultKeeper, insignia `VK`, titular legible en móvil (*"Control de Bankroll y Registro de Apuestas con IA"*), píldoras `ROI · CLV · Excel` y dominio `vaultkeeper.bet`. (Los SVG como `/icon.svg` son ignorados por WhatsApp, X/Twitter y Facebook en `og:image`, por lo que PNG `1200x630` es obligatorio).
2. **`public/robots.txt`:**
   - Permite indexación completa a buscadores y motores de respuesta con IA (`User-agent: *` con `Allow: /`, más grupos explícitos RFC 9309 para `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User` con `Content-Signal: search=yes, ai-input=yes, ai-train=no` como señal de preferencia) y declara `Sitemap: https://vaultkeeper.bet/sitemap.xml`. *(Decisión nuestra: no bloqueamos bots de entrenamiento por defecto, siguiendo la guía de `seo-agentic`, salvo que el propietario lo pida explícitamente).*
3. **`public/sitemap.xml`:**
   - XML UTF-8 válido listando `https://vaultkeeper.bet/` con `<lastmod>` en formato ISO 8601 (`YYYY-MM-DD`). (Sin `<changefreq>` ni `<priority>`, que Google ignora oficialmente).
4. **`public/llms.txt`:**
   - Cumple las reglas de Lighthouse 13.8 (`llms-txt`): encabezado `# VaultKeeper`, resumen en `>` blockquote, descripción concisa de capacidades reales, precios verificados, privacidad/seguridad y sección `## Enlaces principales` con links Markdown válidos (`https://vaultkeeper.bet/` y soporte).
5. **`public/404.html` + `wrangler.jsonc`:**
   - `public/404.html`: página ligera en español con estética VaultKeeper, `<meta name="robots" content="noindex" />`, sin JS inline (cumple CSP) y botón `"Volver a VaultKeeper"` hacia `/`.
   - `wrangler.jsonc`: cambiar `"not_found_handling": "single-page-application"` a `"not_found_handling": "404-page"` para que Cloudflare Workers sirva `/` (incluyendo `/?upgrade=success` de Stripe) con `index.html` (`200 OK`) y devuelva un verdadero HTTP `404 Not Found` con `404.html` en cualquier ruta desconocida.
   - `public/_headers`: añadir cabeceras explícitas `Content-Type: text/plain; charset=utf-8` para `/llms.txt` y `/robots.txt` y `Cache-Control` apropiado para `/og-image.png`.

### 5.5 Verificación y Criterios de Éxito / Falsabilidad

1. **Gate local obligatorio (`npm run check`):**
   - Nuevo test `src/lib/__tests__/seoAssets.test.ts` que valida determinísticamente:
     - Longitud de `<title>` (30–60) y `<meta name="description">` (120–160, sin repetir título).
     - Presencia de `canonical`, Open Graph completo, Twitter Card y dimensiones reales `1200x630` + tamaño `< 200 KB` del PNG `public/og-image.png`.
     - Parseo estricto del JSON-LD en `index.html` verificando `@context === "https://schema.org"`, ausencia de `HowTo`/`FAQPage`/placeholders, URLs absolutas y coincidencia de precios con las constantes del producto.
     - Conteo mínimo de `>= 600` palabras visibles y un único `<h1>` en el HTML pre-hidratado de `index.html`.
     - Existencia y formato válido de `public/robots.txt`, `public/sitemap.xml`, `public/llms.txt`, `public/404.html` (`noindex`) y `"not_found_handling": "404-page"` en `wrangler.jsonc`.
   - `npm run check` (`vitest run && tsc -b && vite build`) en verde (`exit 0`).
2. **Cómo sabríamos si falló en producción (Falsabilidad / `ACCEPT`):**
   - `curl -I https://vaultkeeper.bet/ruta-que-no-existe` devuelve `200` en vez de `404`.
   - `curl -s https://vaultkeeper.bet/` (sin ejecutar JS) contiene menos de 600 palabras o carece de `<h1>` y JSON-LD.
   - Google Rich Results Test / Schema.org Validator reporta errores de sintaxis en el JSON-LD, o el validador de WhatsApp/X no carga `https://vaultkeeper.bet/og-image.png`.
3. **Paso manual post-despliegue (Google Search Console — 3 minutos):**
   - Dar de alta la propiedad de dominio `vaultkeeper.bet` en Google Search Console (vía registro DNS TXT en Cloudflare), enviar `https://vaultkeeper.bet/sitemap.xml` y solicitar indexación de `https://vaultkeeper.bet/`.
   - **Indicador adelantado (30 días):** `site:vaultkeeper.bet` muestra el nuevo título y snippet en español, e impresiones de marca/categoría aparecen en Search Console.

---

## 6. Lo que Queda a Criterio del Implementador (Builder)

- Redacción exacta línea por línea del copy en español dentro de las secciones definidas (respetando estrictamente los términos en inglés de `AGENTS.md` y cifras verificadas de `cloudStore.ts` / `PaywallModal.tsx`).
- Composición gráfica exacta de `public/og-image.png` (siempre que sea `1200x630` PNG `< 200 KB`, alto contraste, marca `VaultKeeper` y estética `#0a1628` / `#0066ff` / `#6554c0`).
- Organización interna de subcomponentes o helpers dentro de `src/components/AuthGate.tsx` (o un módulo presentacional adjunto) para mantener el código limpio y legible.
