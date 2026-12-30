import {
  BarChart3,
  Camera,
  Check,
  Crown,
  FileSpreadsheet,
  HelpCircle,
  Lock,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  FREE_MAX_BANKROLLS_BETA,
  FREE_MAX_BANKROLLS_STANDARD,
  FREE_RECURRING_SCANS_PER_MONTH,
  FREE_WELCOME_SCANS_PER_MONTH,
  PRO_FAIR_USE_SCANS_PER_MONTH,
  isEarlyAdopterTimestamp,
} from '../lib/cloudStore';
import type { InfoModalTab } from './InfoModal';

export const PRIMARY_H1_TEXT =
  'Control de Bankroll y registro de apuestas deportivas con IA';

export interface PublicLandingSectionsProps {
  onContinueDemo: () => void;
  onSelectAuthMode: (mode: 'login' | 'register') => void;
}

export interface PublicLandingFooterProps {
  onOpenInfo: (tab: InfoModalTab) => void;
}

const EXCEL_TABS: { name: string; summary: string }[] = [
  {
    name: 'Summary',
    summary:
      'Calendario mensual de ganancias, balance neto, racha activa y resumen de tus últimos 7 y 30 días.',
  },
  {
    name: 'Bet Log',
    summary:
      'Historial completo en tarjetas móviles o tabla tipo hoja de cálculo con filtros por fecha, liga o estado.',
  },
  {
    name: 'Bankroll',
    summary:
      'Evolución de tu capital, depósitos, retiros, bonos y saldo disponible separado por cada sportsbook.',
  },
  {
    name: 'League',
    summary:
      'Desglose de ROI, ganancias y volumen apostado por liga deportiva (NFL, NBA, Liga MX, MLB, fútbol europeo y más).',
  },
  {
    name: 'Teams',
    summary:
      'Rendimiento histórico por equipo o selección para detectar dónde generas ventaja real y dónde pierdes dinero.',
  },
  {
    name: 'Tags',
    summary:
      'Clasificación personalizada por estrategia, mercado (Moneyline, Spread, totales, props) o sistema propio.',
  },
  {
    name: 'Team Trends',
    summary:
      'Tendencias acumuladas por equipo y evolución de tus selecciones a lo largo de la temporada.',
  },
  {
    name: 'Ajustes y Catálogo',
    summary:
      'Configuración de moneda (MXN, USD, EUR), porcentaje de unidad fija, casas de apuestas y copias de respaldo.',
  },
];

const EXCEL_COMPARISON_ROWS: {
  dimension: string;
  vaultkeeper: string;
  spreadsheet: string;
}[] = [
  {
    dimension: 'Registro de tickets desde el celular',
    vaultkeeper:
      'Escanea tickets con IA para apuestas simples, Parlays y Freebets en segundos.',
    spreadsheet:
      'Captura manual celda por celda en pantalla pequeña, propensa a errores de dedo en Odds o montos.',
  },
  {
    dimension: 'Cálculo de ROI, CLV y ganancia neta',
    vaultkeeper:
      'Cálculo automático para cuotas americanas y decimales, Closing Line Value (CLV) y Freebets.',
    spreadsheet:
      'Fórmulas frágiles que suelen romperse al insertar filas, mezclar formatos de Odds o registrar un Push.',
  },
  {
    dimension: 'Control de Bankroll por sportsbook',
    vaultkeeper:
      'Saldos independientes por casa de apuestas con depósitos, retiros, bonos y tamaño de unidad fija.',
    spreadsheet:
      'Requiere pestañas auxiliares manuales para conciliar el saldo real disponible en cada cuenta.',
  },
  {
    dimension: 'Calendario visual y tarjetas compartibles',
    vaultkeeper:
      'Calendario diario integrado y tarjetas 9:16 y 4:5 listas para compartir en moneda o en unidades.',
    spreadsheet:
      'Tablas estáticas difíciles de consultar o compartir desde el teléfono.',
  },
  {
    dimension: 'Compatibilidad con archivos .xlsx y .csv',
    vaultkeeper:
      'Importa archivos compatibles de Excel o CSV, y descarga el libro completo en XLSX o tu historial en CSV cuando quieras.',
    spreadsheet:
      'Archivo aislado en un solo dispositivo sin captura rápida desde el móvil.',
  },
];

const FAQ_ITEMS: { question: string; answer: string }[] = [
  {
    question: '¿VaultKeeper es una casa de apuestas, un juego de casino o maneja dinero real?',
    answer:
      'No. VaultKeeper (vaultkeeper.bet) es exclusivamente un diario privado de analítica deportiva y gestión de Bankroll. No acepta apuestas, no capta depósitos de juego, no vende pronósticos ni tiene relación con juegos de tragamonedas o casinos en línea. Tampoco te pide contraseñas bancarias ni accesos de tus sportsbooks.',
  },
  {
    question: '¿Cómo funciona el escáner de tickets con IA?',
    answer:
      'Subes la captura de tu boleto y la IA (Google Gemini) lee Odds, monto apostado, mercado y selección para llenar el formulario por ti; tú solo revisas y confirmas antes de guardar. El tratamiento de imágenes en la nube sigue las condiciones de Google, por lo que recomendamos recortar u ocultar datos personales en la captura. Si estás sin conexión, incluye lectura directa en tu navegador.',
  },
  {
    question: '¿Qué es el CLV (Closing Line Value) y por qué importa en mi Bankroll?',
    answer:
      'El CLV compara la cuota (Odds) que tomaste al apostar contra la cuota de cierre justo antes de iniciar el evento para la misma línea. Un CLV positivo constante indica que estás consiguiendo mejores precios que el cierre del mercado. Es una métrica clave para evaluar tus decisiones junto al ROI, aunque no garantiza ganancias futuras.',
  },
  {
    question: '¿Puedo importar mi historial actual de Excel o descargar copias de seguridad?',
    answer:
      'Sí. Puedes importar archivos compatibles de Excel (.xlsx) o CSV para traer tu historial, y descargar en cualquier momento el libro completo de 8 pestañas en XLSX o tu registro Bet Log en CSV. Cada descarga es una copia puntual; los cambios que hagas después fuera de la app no se sincronizan solos.',
  },
  {
    question: '¿Qué incluye el Plan Gratis y cuándo conviene activar VaultKeeper PRO?',
    answer:
      'El Plan Gratis ($0 MXN, sin tarjeta) incluye registro manual ilimitado, las 8 vistas analíticas, importación y exportación Excel/CSV y 10 escaneos con IA durante tus primeros 30 días (después 3 al mes). VaultKeeper PRO ($129 MXN al mes o $999 MXN al año) está pensado para apostadores frecuentes que quieren hasta 500 escaneos con IA al mes, carga en lote de hasta 5 capturas simultáneas y Bankrolls ilimitados.',
  },
];

export function PublicLandingSections({
  onContinueDemo,
  onSelectAuthMode,
}: PublicLandingSectionsProps) {
  const earlyAdopter = isEarlyAdopterTimestamp();
  const freeBankrollsLabel = earlyAdopter
    ? `Hasta ${FREE_MAX_BANKROLLS_BETA} Bankrolls gratis de por vida (promo lanzamiento)`
    : `${FREE_MAX_BANKROLLS_STANDARD} Bankroll activo`;

  return (
    <div className="space-y-16 pt-12">
      <section id="calculadoras" className="space-y-4">
        <div className="max-w-2xl space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
            Herramientas abiertas · Sin registro
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Calculadoras gratuitas de apuestas deportivas
          </h2>
          <p className="text-sm text-muted">
            Haz cálculos rápidos en tu navegador antes de meter un pick o auditar tu jornada.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-roi-apuestas/"
          >
            <strong className="text-accent-hi">Calculadora de ROI →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Conoce el rendimiento real sobre todo el dinero arriesgado.
            </span>
          </a>
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-bankroll/"
          >
            <strong className="text-accent-hi">Unidad de Bankroll →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Define cuánto apostar por unidad según tu capital disponible.
            </span>
          </a>
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-cuotas/"
          >
            <strong className="text-accent-hi">Conversor de cuotas →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Pasa entre Odds americanos y decimales con probabilidad implícita.
            </span>
          </a>
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-clv/"
          >
            <strong className="text-accent-hi">Calculadora de CLV →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Comprueba si tu cuota superó el precio de cierre del mercado.
            </span>
          </a>
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-parlay/"
          >
            <strong className="text-accent-hi">Calculadora de Parlay →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Combina cuotas de varias selecciones y calcula el pago exacto.
            </span>
          </a>
          <a
            className="block rounded-2xl border border-rule p-5 bg-paper-2 hover:border-accent-hi transition-colors no-underline"
            href="/calculadora-kelly/"
          >
            <strong className="text-accent-hi">Criterio de Kelly →</strong>
            <span className="block text-sm text-ink-2 mt-2">
              Calcula tu apuesta óptima según tu Bankroll, cuota y probabilidad.
            </span>
          </a>
        </div>
        <a className="inline-block text-sm font-semibold text-accent-hi hover:underline" href="/metodologia/">
          Ver cómo calculamos cada métrica →
        </a>
      </section>

      {/* Cómo funciona */}
      <section id="funciones" aria-labelledby="heading-funciones" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
            Menos captura manual, mejores decisiones
          </span>
          <h2 id="heading-funciones" className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Cómo funciona VaultKeeper en tu día a día
          </h2>
          <p className="text-sm text-muted leading-relaxed">
            Deja atrás las notas sueltas y las hojas rotas con un registro privado que toma segundos
            y mide tu rentabilidad real en <strong className="text-ink-2">MXN, USD o EUR</strong>.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <article className="bj-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent/40 flex items-center justify-center text-accent-hi">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">
              1. Escanea tickets con IA
            </h3>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              Sube la captura de tu casa de apuestas y extraemos automáticamente{' '}
              <strong className="text-ink-2">Odds</strong>, monto, ganancia potencial, liga y
              selección en apuestas simples (<strong className="text-ink-2">Moneyline</strong>,{' '}
              <strong className="text-ink-2">Spread</strong>, totales), Parlays y{' '}
              <strong className="text-ink-2">Freebets</strong>.
            </p>
          </article>

          <article className="bj-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent/40 flex items-center justify-center text-accent-hi">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">
              2. Separa tu Bankroll por sportsbook
            </h3>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              Conoce el saldo exacto de cada cuenta registrando depósitos, retiros y bonos. Define tu
              porcentaje de <strong className="text-ink-2">unidad fija</strong> para saber cuánto
              arriesgar en cada pick sin descontrolarte en una mala racha.
            </p>
          </article>

          <article className="bj-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent/40 flex items-center justify-center text-accent-hi">
              <BarChart3 className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">
              3. Detecta fugas con ROI y CLV
            </h3>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              Descubre al instante qué ligas, equipos y mercados hacen crecer tu{' '}
              <strong className="text-ink-2">Bankroll</strong> y cuáles te cuestan dinero. Mide tu{' '}
              <strong className="text-ink-2">ROI</strong> y <strong className="text-ink-2">CLV</strong>,
              y marca resultados <strong className="text-ink-2">Win, Loss, Push o Pending</strong> en
              un toque.
            </p>
          </article>
        </div>
      </section>

      {/* 8 Vistas compatibles con Excel */}
      <section id="vistas-excel" aria-labelledby="heading-vistas" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
              Control total de tus datos
            </span>
            <h2 id="heading-vistas" className="font-display text-2xl sm:text-3xl font-bold text-ink">
              8 vistas analíticas compatibles con Excel
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              Consulta ganancia potencial, <strong className="text-ink-2">ROI</strong>,{' '}
              <strong className="text-ink-2">CLV</strong> y resultados de los últimos 7 y 30 días.
              Importa tu archivo actual en <code className="text-ink-2">.xlsx</code> o{' '}
              <code className="text-ink-2">.csv</code> y descarga respaldos completos cuando quieras.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-pill bg-paper-2 border border-rule text-xs text-ink-2 self-start">
            <FileSpreadsheet className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
            <span>Importa y descarga .xlsx / .csv</span>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {EXCEL_TABS.map((tab) => (
            <div key={tab.name} className="bj-obsidian-tile p-4 space-y-1.5">
              <h3 className="font-display text-sm font-bold text-ink">{tab.name}</h3>
              <p className="text-xs text-muted leading-relaxed">{tab.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Comparativa VaultKeeper vs Excel */}
      <section id="vs-excel" aria-labelledby="heading-vs-excel" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
            Comparativa directa
          </span>
          <h2 id="heading-vs-excel" className="font-display text-2xl sm:text-3xl font-bold text-ink">
            VaultKeeper vs llevar tus apuestas en hojas de Excel
          </h2>
          <p className="text-sm text-muted leading-relaxed">
            Excel es ideal para revisar tablas en computadora, pero incómodo cuando quieres anotar
            varios picks desde el celular antes de que cambie la línea. VaultKeeper te da rapidez en
            el teléfono y exportación a Excel en un clic.
          </p>
        </div>

        <div className="bj-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-rule bg-paper-2/70 text-ink">
                <th scope="col" className="py-3.5 px-4 font-display font-bold w-1/4">
                  Criterio
                </th>
                <th scope="col" className="py-3.5 px-4 font-display font-bold text-accent-hi w-[37.5%]">
                  VaultKeeper (Móvil y Web)
                </th>
                <th scope="col" className="py-3.5 px-4 font-display font-bold text-muted w-[37.5%]">
                  Hoja de Excel / Sheets tradicional
                </th>
              </tr>
            </thead>
            <tbody>
              {EXCEL_COMPARISON_ROWS.map((row) => (
                <tr key={row.dimension} className="border-b last:border-b-0 border-rule/70">
                  <th scope="row" className="py-3.5 px-4 font-semibold text-ink align-top">
                    {row.dimension}
                  </th>
                  <td className="py-3.5 px-4 text-ink-2 leading-relaxed align-top">
                    {row.vaultkeeper}
                  </td>
                  <td className="py-3.5 px-4 text-muted leading-relaxed align-top">
                    {row.spreadsheet}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Planes Gratis vs PRO */}
      <section id="planes" aria-labelledby="heading-planes" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
            Precios transparentes
          </span>
          <h2 id="heading-planes" className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Planes claros en MXN, sin letra chica
          </h2>
          <p className="text-sm text-muted leading-relaxed">
            Empieza gratis sin tarjeta. El registro manual y las 8 vistas analíticas son ilimitados;
            pasa a PRO solo si quieres escanear todo tu volumen de tickets con IA.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Plan Gratis */}
          <article className="bj-card min-w-0 p-6 sm:p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-ink">Plan Gratis</h3>
                <span className="px-3 py-1 rounded-pill bg-paper-2 border border-rule text-xs font-semibold text-ink-2">
                  Sin tarjeta
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-bold text-ink num">$0</span>
                <span className="text-xs text-muted">MXN / siempre</span>
              </div>
              <ul className="space-y-2.5 text-xs sm:text-sm text-ink-2">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Registro manual ilimitado de apuestas simples, Parlays y Freebets</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-ink">{FREE_WELCOME_SCANS_PER_MONTH} escaneos con IA</strong>{' '}
                    en tus primeros 30 días y{' '}
                    <strong className="text-ink">{FREE_RECURRING_SCANS_PER_MONTH} escaneos/mes</strong>{' '}
                    después
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{freeBankrollsLabel}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Las 8 vistas analíticas, calendario mensual e importación/exportación Excel</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <a
                href="#acceso"
                onClick={() => onSelectAuthMode('register')}
                className="bj-btn-secondary flex-1 py-2.5 px-4 whitespace-normal text-center leading-snug no-underline"
              >
                Crear cuenta gratis
              </a>
              <button
                type="button"
                onClick={onContinueDemo}
                className="bj-btn-secondary flex-1 py-2.5 px-4 whitespace-normal text-center leading-snug"
              >
                Probar modo demo
              </button>
            </div>
          </article>

          {/* Plan PRO */}
          <article className="bj-obsidian min-w-0 p-6 sm:p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-ink inline-flex items-center gap-2">
                  <Crown className="w-5 h-5 text-[#ffab00]" aria-hidden="true" />
                  <span>VaultKeeper PRO</span>
                </h3>
                <span className="px-3 py-1 rounded-pill bg-success-soft text-success text-xs font-bold">
                  Ahorra 35% anual
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <div>
                  <span className="font-display text-3xl font-bold text-ink num">$129</span>{' '}
                  <span className="text-xs text-ink-2">MXN / mes</span>
                </div>
                <span className="text-xs text-muted">o</span>
                <div>
                  <span className="font-display text-xl font-bold text-accent-hi num">$999</span>{' '}
                  <span className="text-xs text-ink-2">MXN / año (~$83/mes)</span>
                </div>
              </div>
              <ul className="space-y-2.5 text-xs sm:text-sm text-ink-2">
                <li className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-ink">
                      Hasta {PRO_FAIR_USE_SCANS_PER_MONTH} escaneos de tickets con IA al mes
                    </strong>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-ink">Escaneo en lote de hasta 5 capturas</strong>{' '}
                    simultáneas para registrar toda tu jornada en un clic
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-ink">Bankrolls activos ilimitados</strong> para separar
                    deportes, estrategias o monedas
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-accent-hi shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Cobro seguro con Stripe · Cancela cuando quieras</span>
                </li>
              </ul>
            </div>

            <div className="pt-2">
              <a
                href="#acceso"
                onClick={() => onSelectAuthMode('register')}
                className="bj-btn-primary w-full py-3 px-4 whitespace-normal text-center leading-snug no-underline"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Empezar gratis y activar PRO en tu cuenta</span>
              </a>
            </div>
          </article>
        </div>
      </section>

      {/* Preguntas frecuentes (HTML semántico visible, sin FAQPage JSON-LD) */}
      <section id="preguntas-frecuentes" aria-labelledby="heading-faq" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-accent-hi">
            Resuelve tus dudas
          </span>
          <h2 id="heading-faq" className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Preguntas frecuentes sobre control de Bankroll y VaultKeeper
          </h2>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item) => (
            <details
              key={item.question}
              className="bj-card group px-5 py-4 open:bg-paper-2/70 transition-colors"
            >
              <summary className="font-display text-sm sm:text-base font-semibold text-ink cursor-pointer list-none flex items-center justify-between gap-3">
                <span>{item.question}</span>
                <HelpCircle
                  className="w-4 h-4 text-accent-hi shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="pt-3 text-xs sm:text-sm text-muted leading-relaxed border-t border-rule/60 mt-3">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

export function PublicLandingFooter({ onOpenInfo }: PublicLandingFooterProps) {
  return (
    <footer className="border-t border-rule mt-16 pt-8 pb-4 space-y-4 text-xs text-muted">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-accent-hi shrink-0" aria-hidden="true" />
          <span className="font-display font-bold text-ink">VaultKeeper</span>
          <span className="text-faint">·</span>
          <span>Diario privado de apuestas y gestión de Bankroll</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenInfo('privacy')}
            className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
          >
            Privacidad
          </button>
          <button
            type="button"
            onClick={() => onOpenInfo('terms')}
            className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
          >
            Términos
          </button>
          <button
            type="button"
            onClick={() => onOpenInfo('support')}
            className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
          >
            Soporte
          </button>
          <a
            href="mailto:soporte@vaultkeeper.bet?subject=Soporte%20VaultKeeper"
            className="min-h-[44px] px-2 inline-flex items-center text-accent-hi hover:underline font-semibold"
          >
            soporte@vaultkeeper.bet
          </a>
        </div>
      </div>

      <p className="text-[11px] text-faint leading-relaxed">
        Aviso de uso informativo y juego responsable (+18): VaultKeeper es una herramienta personal
        de registro estadístico y control de Bankroll. No opera como casa de apuestas, no procesa
        apuestas con dinero real ni ofrece asesoría financiera o garantías de ganancia. Apuesta
        únicamente montos que puedas permitirte perder.
      </p>
    </footer>
  );
}
