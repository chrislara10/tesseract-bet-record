import type { Plugin } from 'vite';
import type { Calculator } from '../src/lib/calculators';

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
    description: 'Mide el rendimiento de tus apuestas liquidadas. Suma los cobros con el importe devuelto incluido y compara el resultado neto con el total apostado.',
    fields: [['Total apostado', '2000'], ['Total cobrado, incluido lo apostado', '2180']],
    sections: [
      ['Cómo calcular el ROI', 'Resta el total apostado del total cobrado. Divide esa diferencia entre el total apostado y multiplica por 100. Si apostaste 2,000 MXN y cobraste 2,180 MXN, el resultado neto es 180 MXN y el ROI es 9 %.'],
      ['Qué incluir en la suma', 'Usa una sola moneda. Un Loss aporta cero al cobro. Un Push devuelve lo apostado y cuenta en ambos totales. Deja fuera los Pending y, para este ejemplo con dinero propio, las Freebets. Excluye depósitos y retiros.'],
      ['Por qué evitar el promedio simple', 'Si ganas 10 en una apuesta de 10 y pierdes 100 en otra de 100, promediar +100 % y −100 % daría cero. En realidad cobraste 20 de 110 y tu ROI fue −81.82 %.'],
    ],
  },
  {
    slug: 'calculadora-bankroll', name: 'Bankroll', tool: 'bankroll',
    title: 'Calculadora de Bankroll y unidad fija',
    description: 'Convierte un porcentaje de tu saldo disponible en una unidad fija. Usa la misma moneda en todo el cálculo y elige tu propio porcentaje.',
    fields: [['Bankroll disponible', '5000'], ['Tamaño de la unidad (%)', '1']],
    sections: [
      ['Cómo se calcula la unidad', 'Multiplica el Bankroll disponible por el porcentaje y divide entre 100. VaultKeeper redondea la unidad a dos decimales. Con 5,000 MXN y 1 %, una unidad equivale a 50 MXN.'],
      ['Cómo evitar contar el mismo dinero dos veces', 'Si tu saldo antes de apartar dos tickets Pending era de 5,000 y hay 200 comprometidos, usa 4,800. Si el saldo que ves ya descuenta los tickets abiertos, úsalo tal cual.'],
      ['Qué ocurre cuando cambia el saldo', 'Con un saldo de 4,500 y el mismo 1 %, la unidad recalculada sería 45. Una unidad fija durante todo el periodo conservaría los 50 originales. El porcentaje del ejemplo es ilustrativo y no indica un nivel seguro de riesgo.'],
    ],
  },
  {
    slug: 'calculadora-cuotas', name: 'Cuotas', tool: 'cuotas',
    title: 'Conversor de cuotas americanas y decimales',
    description: 'Convierte Odds en ambos sentidos y consulta la probabilidad implícita de una cuota. Elige el formato de entrada antes de escribir.',
    fields: [['Cuota de entrada', '+150', '2.50']],
    sections: [
      ['De Odds americanos a decimales', 'Para una cuota positiva, divide entre 100 y suma 1. Así, +150 equivale a 2.50. Para una negativa, divide 100 entre su valor absoluto y suma 1. Por ejemplo, −200 equivale a 1.50.'],
      ['De decimales a americanos', 'Desde 2.00, resta 1 y multiplica por 100. Para una cuota entre 1 y 2, divide −100 entre la cuota menos 1. El valor 1.80 equivale a −125.'],
      ['Cómo interpretar la probabilidad', 'Divide 100 entre la cuota decimal. Con 2.50 obtienes 40 %. Ese porcentaje es el punto de equilibrio teórico de esa cuota. Incluye el efecto del margen de la casa y no predice el resultado.'],
    ],
  },
  {
    slug: 'calculadora-clv', name: 'CLV', tool: 'clv',
    title: 'Calculadora de CLV (Closing Line Value)',
    description: 'Compara los Odds de tu ticket con la cuota de cierre para la misma selección, mercado y línea. Usa el mismo formato en ambos campos.',
    fields: [['Cuota tomada', '+120', '2.20'], ['Cuota de cierre', '+100', '2.00']],
    sections: [
      ['La fórmula de VaultKeeper', 'Convierte cada cuota en probabilidad implícita. Resta la probabilidad inicial de la de cierre, divide entre la inicial y multiplica por 100. Calculamos con los valores completos antes de redondear.'],
      ['Porcentaje frente a puntos porcentuales', 'Al pasar de 2.20 a 2.00, la probabilidad pasa de 45.45 % a 50 %. La diferencia es de unos 4.55 puntos porcentuales y el cambio relativo (CLV) es +10 %.'],
      ['Cuándo descartar la comparación', 'Un Spread de −3 y otro de −3.5 liquidan de forma distinta. Si la línea cambió, busca el precio final del mismo Spread o deja el CLV sin calcular. Esta fórmula conserva el margen de la casa. Un CLV positivo no garantiza ganancias.'],
    ],
  },
  {
    slug: 'metodologia', name: 'Metodología',
    title: 'Cómo calcula VaultKeeper tus estadísticas',
    description: 'Consulta los criterios de cálculo del diario, los formatos de exportación y los límites de las herramientas gratuitas de VaultKeeper.',
    sections: [
      ['Liquidación y ROI', 'En un Win a +150 con 100 MXN propios, el beneficio es 150 y el cobro total es 250. Un Loss resta 100 y un Push aporta cero de beneficio. Un Pending queda fuera del ROI. En una Freebet SNR el importe promocional no se devuelve y perderla no resta capital propio.'],
      ['Bankroll disponible', 'Parte del saldo inicial de cada sportsbook, ajusta los movimientos de caja, suma los resultados liquidados y descuenta el dinero propio en tickets Pending. Un depósito aumenta el saldo sin aumentar el beneficio.'],
      ['CLV y periodos de análisis', 'El CLV compara el cambio relativo en probabilidad implícita para la misma línea. Los últimos 7 y 30 días del registro terminan en la fecha de la apuesta más reciente. Si el último ticket es del 10 de mayo, la ventana de 7 días empieza el 4 de mayo.'],
      ['Excel y CSV', 'En Datos puedes importar archivos compatibles. Exporta el libro en XLSX o el registro Bet Log en CSV. Son copias del momento de la descarga. Si editas una hoja en otro dispositivo, los cambios no se sincronizan automáticamente.'],
      ['Privacidad y revisión', 'Las calculadoras procesan los valores en tu navegador. El escáner opcional del diario puede enviar la imagen a Google Gemini. Oculta datos personales antes de subirla y revisa los Odds, el importe y el mercado antes de guardar. El OCR local se ejecuta en el navegador.'],
    ],
  },
];

const origin = 'https://vaultkeeper.bet';
const pathFor = (page: Page) => '/' + page.slug + '/';

export function renderPage(page: Page, script: string) {
  const path = pathFor(page);
  const title = page.title + ' | VaultKeeper';
  const nav = pages.map(p => `<a href="${pathFor(p)}" ${p === page ? 'aria-current="page"' : ''}>${p.name}</a>`).join('');
  const fields = page.fields?.map(([label, value, decimal]) =>
    `<label>${label}<input type="text" inputmode="${decimal ? 'text' : 'decimal'}" autocomplete="off" maxlength="20" value="${value}" data-decimal="${decimal ?? ''}"></label>`).join('');
  const format = page.fields?.[0][2] ? `<label>Formato de entrada<select><option value="american">Americano</option><option value="decimal">Decimal</option></select></label>` : '';
  return `<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${page.description}">
<link rel="canonical" href="${origin + path}"><link rel="icon" href="/icon.svg">
<meta property="og:title" content="${title}"><meta property="og:description" content="${page.description}">
<meta property="og:type" content="website"><meta property="og:url" content="${origin + path}">
<meta property="og:image" content="${origin}/og-image.png">
<link rel="stylesheet" href="/tools.css">
</head><body>
<header><a href="/"><img src="/icon.svg" width="32" height="32" alt="">VaultKeeper</a><a href="/#acceso">Entrar al diario →</a></header>
<main><nav aria-label="Herramientas gratuitas">${nav}</nav>
<small>${page.tool ? 'Calculadora gratuita · Sin registro' : 'Método de cálculo'}</small>
<h1>${page.title}</h1><p>${page.description}</p>
${page.tool ? `<section data-tool="${page.tool}" aria-label="Calculadora">
<div>${format}${fields}<button type="button">Restablecer ejemplo</button></div>
<output aria-live="polite" aria-atomic="true"><noscript>Activa JavaScript para calcular o consulta el ejemplo de abajo.</noscript></output>
</section><p class="note">Cálculo local en tu navegador. Los valores no se guardan ni se envían.</p>
<script type="module" src="${script}"></script>` : ''}
<article>${page.sections.map(([heading, text]) => `<h2>${heading}</h2><p>${text}</p>`).join('')}</article>
<aside><div><strong>Tu historial en VaultKeeper</strong><br>Registra tus tickets y compara resultados por liga y sportsbook.</div><a href="/#registro">Empezar gratis →</a></aside>
</main><footer>VaultKeeper · +18 · Uso informativo. Puedes perder el dinero apostado. Sin garantías de ganancias.<br>
<a href="mailto:soporte@vaultkeeper.bet">Contactar con soporte</a></footer>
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
