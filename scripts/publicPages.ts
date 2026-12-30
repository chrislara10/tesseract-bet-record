import type { Plugin } from 'vite';
import { calculate, type Calculator } from '../src/lib/calculators';

type Page = {
  slug: string;
  name: string;
  title: string;
  description: string;
  tool?: Calculator;
  fields?: [string, string, string?][];
  sections: [string, string][];
};

export const pages: Page[] = [
  {
    slug: 'calculadora-roi-apuestas', name: 'ROI', tool: 'roi',
    title: 'Calculadora de ROI en apuestas deportivas',
    description: 'Mide el rendimiento real de tus apuestas liquidadas comparando tu ganancia o pérdida neta frente al total apostado.',
    fields: [['Total apostado', '2000'], ['Total cobrado, incluido lo apostado', '2180']],
    sections: [
      ['Cómo calcular el ROI', 'Resta el total apostado del total cobrado. Divide esa diferencia entre el total apostado y multiplica por 100. Si apostaste 2,000 MXN y cobraste 2,180 MXN, el resultado neto es 180 MXN y el ROI es 9 %.'],
      ['Qué incluir en la suma', 'Usa una sola moneda. Un Loss aporta cero al cobro. Un Push devuelve lo apostado y cuenta en ambos totales. Deja fuera los Pending y, para este cálculo con dinero propio, las Freebets. Excluye depósitos y retiros.'],
      ['Por qué evitar el promedio simple', 'Si ganas 10 en una apuesta de 10 y pierdes 100 en otra de 100, promediar +100 % y −100 % daría cero. En realidad cobraste 20 de 110 y tu ROI real fue −81.82 %.'],
    ],
  },
  {
    slug: 'calculadora-bankroll', name: 'Bankroll', tool: 'bankroll',
    title: 'Calculadora de Bankroll y unidad fija',
    description: 'Calcula cuánto dinero arriesgar por unidad a partir de tu Bankroll disponible y tu porcentaje por apuesta.',
    fields: [['Bankroll disponible', '5000'], ['Tamaño de la unidad (%)', '1']],
    sections: [
      ['Cómo se calcula la unidad', 'Multiplica el Bankroll disponible por tu porcentaje y divide entre 100. VaultKeeper redondea la unidad a dos decimales. Con 5,000 MXN y 1 %, una unidad equivale a 50 MXN.'],
      ['Cómo evitar contar el mismo dinero dos veces', 'Si tu saldo antes de abrir dos tickets Pending era de 5,000 y tienes 200 comprometidos, calcula sobre 4,800. Si el saldo de tu cuenta ya descuenta las apuestas abiertas, úsalo tal cual.'],
      ['Qué ocurre cuando cambia el saldo', 'Con un saldo de 4,500 y el mismo 1 %, la unidad recalculada pasa a 45. Mantener una unidad fija durante la semana o mes conserva los 50 originales. El porcentaje del ejemplo es ilustrativo y no sugiere un nivel seguro de riesgo.'],
    ],
  },
  {
    slug: 'calculadora-cuotas', name: 'Cuotas', tool: 'cuotas',
    title: 'Conversor de cuotas americanas y decimales',
    description: 'Convierte Odds entre formato americano y decimal al instante y consulta la probabilidad implícita de equilibrio.',
    fields: [['Cuota de entrada', '+150', '2.50']],
    sections: [
      ['De Odds americanos a decimales', 'Para una cuota positiva, divide entre 100 y suma 1: +150 equivale a 2.50. Para una negativa, divide 100 entre su valor absoluto y suma 1: −200 equivale a 1.50.'],
      ['De decimales a americanos', 'Desde 2.00 en adelante, resta 1 y multiplica por 100. Para una cuota menor a 2.00, divide −100 entre la cuota menos 1: 1.80 equivale a −125.'],
      ['Cómo interpretar la probabilidad', 'Divide 100 entre la cuota decimal. Con 2.50 obtienes 40 %: es el porcentaje mínimo de acierto necesario para salir a mano a ese precio. Incluye el margen de la casa y no predice el resultado.'],
    ],
  },
  {
    slug: 'calculadora-clv', name: 'CLV', tool: 'clv',
    title: 'Calculadora de CLV (Closing Line Value)',
    description: 'Compara los Odds de tu ticket contra la cuota de cierre del mismo mercado y línea para saber si tomaste un mejor precio.',
    fields: [['Cuota tomada', '+120', '2.20'], ['Cuota de cierre', '+100', '2.00']],
    sections: [
      ['La fórmula de VaultKeeper', 'Convierte ambas cuotas en probabilidad implícita. Resta la probabilidad de tu cuota a la probabilidad de cierre, divide entre la inicial y multiplica por 100 usando precisión completa antes de redondear.'],
      ['Porcentaje frente a puntos porcentuales', 'Si entraste a cuota 2.20 y cerró en 2.00, la probabilidad implícita pasó de 45.45 % a 50 %. Son 4.55 puntos porcentuales de diferencia y un CLV relativo de +10.00 %.'],
      ['Cuándo descartar la comparación', 'Un Spread de −3 y otro de −3.5 liquidan distinto. Si la línea se movió, busca la cuota de cierre exacta de tu misma línea o deja el CLV vacío. Un CLV positivo no garantiza ganancias.'],
    ],
  },
  {
    slug: 'calculadora-parlay', name: 'Parlay', tool: 'parlay',
    title: 'Calculadora de Parlay y combinadas',
    description: 'Calcula los Odds combinados, la ganancia neta potencial y el cobro total de tu Parlay de 2 hasta 10 selecciones.',
    fields: [
      ['Monto apostado', '500'],
      ['Selección 1', '-110', '1.91'],
      ['Selección 2', '+120', '2.20'],
      ['Selección 3', '-125', '1.80'],
    ],
    sections: [
      ['Cómo se calcula un Parlay', 'Convierte cada selección a cuota decimal y multiplica todas entre sí. Luego multiplica esa cuota combinada por tu monto apostado para obtener el cobro total, y resta lo apostado para conocer tu ganancia neta.'],
      ['Cómo afecta un Push en tu Parlay', 'En la mayoría de sportsbooks, si una selección termina en Push (empate/anulada), esa pierna se elimina y el Parlay se recalcula multiplicando únicamente las selecciones restantes.'],
      ['Riesgo real frente a apuestas simples', 'Cada pierna que agregas multiplica la probabilidad combinada hacia abajo y acumula el margen de la casa. Registrar tus Parlays aparte de tus apuestas simples te muestra si realmente aportan ROI positivo a tu Bankroll.'],
    ],
  },
  {
    slug: 'calculadora-kelly', name: 'Kelly', tool: 'kelly',
    title: 'Calculadora de Criterio de Kelly para Bankroll',
    description: 'Estima cuánto apostar según tu Bankroll disponible, los Odds del mercado, tu probabilidad estimada y la fracción de Kelly.',
    fields: [
      ['Bankroll disponible', '10000'],
      ['Cuota del mercado', '+110', '2.10'],
      ['Tu probabilidad estimada (%)', '55'],
      ['Fracción de Kelly (0.25 = cuarto)', '0.25'],
    ],
    sections: [
      ['Cómo funciona el Criterio de Kelly', 'Compara tu probabilidad estimada de acierto frente a la probabilidad implícita de la cuota. Si tu probabilidad supera a la del mercado, Kelly calcula qué porcentaje de tu Bankroll maximiza el crecimiento a largo plazo; si no hay ventaja, sugiere 0.'],
      ['Por qué usar Kelly fraccional (0.25x o 0.5x)', 'El Kelly completo asume que conoces la probabilidad real con exactitud perfecta y produce caídas bruscas cuando sobrestimas tu ventaja. Usar un cuarto de Kelly (0.25) reduce drásticamente la varianza protegiendo tu Bankroll.'],
      ['Disciplina y límite de riesgo', 'Ninguna fórmula garantiza ganancias si tu estimación de probabilidad está sesgada. Usa el resultado como techo informativo y compáralo con tu historial real de CLV y ROI en VaultKeeper.'],
    ],
  },
  {
    slug: 'metodologia', name: 'Metodología',
    title: 'Cómo calcula VaultKeeper tus estadísticas',
    description: 'Criterios matemáticos de liquidación, ROI, Bankroll disponible, CLV y compatibilidad con Excel en VaultKeeper.',
    sections: [
      ['Liquidación y ROI', 'En un Win a +150 con 100 MXN propios, la ganancia neta es 150 y el cobro total es 250. Un Loss resta 100 y un Push aporta cero de ganancia. Un Pending queda fuera del ROI hasta liquidarse. En una Freebet (SNR) el bono no se devuelve y perderla no descuenta capital propio.'],
      ['Bankroll disponible', 'Parte del saldo inicial de cada sportsbook, suma o resta depósitos y retiros, agrega apuestas liquidadas y descuenta el dinero propio comprometido en tickets Pending. Un depósito sube tu saldo disponible sin inflar tu ganancia ni tu ROI.'],
      ['CLV y periodos de análisis', 'El CLV mide el cambio relativo en probabilidad implícita sobre la misma línea. Las ventanas de 7 y 30 días del diario se anclan a la fecha de tu apuesta más reciente: si tu último ticket es del 10 de mayo, la ventana de 7 días cubre del 4 al 10 de mayo.'],
      ['Excel y CSV', 'Desde el menú Datos puedes importar archivos compatibles, o descargar el libro completo en XLSX y el historial Bet Log en CSV. Son copias puntuales al momento de exportar; editar el archivo afuera no modifica tus registros automáticamente.'],
      ['Privacidad al escanear con IA', 'Las calculadoras gratuitas funcionan al 100 % en tu navegador sin enviar datos. Dentro del diario, el escáner con IA envía la captura a Google Gemini para llenar los campos del ticket (sujeto a las condiciones de Google); oculta datos personales antes de subirla y revisa cuotas, monto y mercado antes de guardar. Sin conexión, la lectura se procesa localmente en tu navegador.'],
    ],
  },
];

const origin = 'https://vaultkeeper.bet';
const pathFor = (page: Page) => '/' + page.slug + '/';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildJsonLd(page: Page, url: string, title: string): string {
  const mainNode = page.tool
    ? {
        '@type': 'WebApplication',
        '@id': `${url}#tool`,
        name: page.title,
        url,
        inLanguage: 'es',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web (iOS, Android, Windows, macOS)',
        description: page.description,
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'MXN',
          availability: 'https://schema.org/InStock',
          url,
        },
        publisher: {
          '@type': 'Organization',
          name: 'VaultKeeper',
          url: `${origin}/`,
        },
      }
    : {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        name: title,
        url,
        inLanguage: 'es',
        description: page.description,
        isPartOf: {
          '@type': 'WebSite',
          name: 'VaultKeeper',
          url: `${origin}/`,
        },
      };

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VaultKeeper', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: page.title, item: url },
        ],
      },
      mainNode,
    ],
  });
}

export function renderPage(page: Page, script: string) {
  const path = pathFor(page);
  const url = origin + path;
  const title = page.title + ' | VaultKeeper';
  const nav = pages.map(p => `<a href="${pathFor(p)}" ${p === page ? 'aria-current="page"' : ''}>${p.name}</a>`).join('');
  const fields = page.fields?.map(([label, value, decimal]) =>
    `<label>${label}<input type="text" inputmode="${decimal ? 'text' : 'decimal'}" autocomplete="off" maxlength="20" value="${value}" data-decimal="${decimal ?? ''}"></label>`).join('');
  const format = page.fields?.some(field => Boolean(field[2]))
    ? `<label>Formato de cuotas<select><option value="american">Americano</option><option value="decimal">Decimal</option></select></label>`
    : '';
  const addLegControl = page.tool === 'parlay'
    ? `<button type="button" data-add-leg="1">+ Agregar selección</button>`
    : '';
  const initialOutput = page.tool
    ? calculate(page.tool, page.fields!.map(field => field[1]))
        .map(([label, value]) => `<span>${escapeHtml(label)}<strong>${escapeHtml(value)}</strong></span>`)
        .join('')
    : '';
  const jsonLd = buildJsonLd(page, url, title);

  return `<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${page.description}">
<link rel="canonical" href="${url}"><link rel="icon" href="/icon.svg">
<meta property="og:site_name" content="VaultKeeper"><meta property="og:locale" content="es_MX">
<meta property="og:title" content="${title}"><meta property="og:description" content="${page.description}">
<meta property="og:type" content="website"><meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/og-image.png">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${page.description}"><meta name="twitter:image" content="${origin}/og-image.png">
<script type="application/ld+json">${jsonLd}</script>
<link rel="stylesheet" href="/tools.css">
</head><body>
<header><a href="/"><img src="/icon.svg" width="32" height="32" alt="">VaultKeeper</a><a href="/#registro">Crear cuenta gratis →</a></header>
<main><nav aria-label="Herramientas gratuitas">${nav}</nav>
<small>${page.tool ? 'Calculadora gratuita · Sin registro' : 'Método de cálculo'}</small>
<h1>${page.title}</h1><p>${page.description}</p>
${page.tool ? `<section data-tool="${page.tool}" aria-label="Calculadora">
<div>${format}${fields}${addLegControl}<button type="button" data-reset="1">Restablecer ejemplo</button></div>
<output aria-live="polite" aria-atomic="true">${initialOutput}</output>
</section><p class="note">Cálculo instantáneo en tu navegador. No guardamos ni enviamos estos valores.</p>
<script type="module" src="${script}"></script>` : ''}
<article>${page.sections.map(([heading, text]) => `<h2>${heading}</h2><p>${text}</p>`).join('')}</article>
<aside><div><strong>¿Cansado de calcular apuesta por apuesta?</strong><br>Escanea tus tickets con IA y lleva tu Bankroll, ROI y CLV automáticos por sportsbook en VaultKeeper.</div><a href="/#registro">Crear cuenta gratis →</a></aside>
</main><footer>VaultKeeper · +18 · Herramienta informativa de registro estadístico. No es casa de apuestas ni garantiza ganancias.<br>
<a href="mailto:soporte@vaultkeeper.bet">soporte@vaultkeeper.bet</a></footer>
</body></html>`;
}

export function publicPages(): Plugin {
  return {
    name: 'vaultkeeper-public-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0];
        const page = pages.find(p => path === pathFor(p) || path === '/' + p.slug);
        if (!page) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(renderPage(page, '/src/calculator.ts'));
      });
    },
    generateBundle(_, bundle) {
      const entry = Object.values(bundle).find(item => item.type === 'chunk' && item.name === 'calculator');
      if (!entry) this.error('Falta el módulo de calculadoras');
      for (const page of pages) {
        this.emitFile({ type: 'asset', fileName: page.slug + '/index.html', source: renderPage(page, '/' + entry.fileName) });
      }
    },
  };
}
