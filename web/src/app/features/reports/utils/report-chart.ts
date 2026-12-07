import type { ChartData, ChartOptions } from 'primeng/types/chart';
import { ReportSummary } from '../models/report.model';

/** Colores de los gráficos, leídos de los tokens del tema de PrimeNG. */
export interface ChartPalette {
  current: string;
  overdue: string;
  paid: string;
  recovered: string;
  pending: string;
  text: string;
  grid: string;
}

/**
 * Lee los colores del tema en tiempo de ejecución. Chart.js dibuja sobre canvas
 * y no resuelve variables CSS, así que se convierten a valores concretos. Los
 * respaldos solo se usan si el tema aún no está cargado.
 */
export function readChartPalette(): ChartPalette {
  const styles = getComputedStyle(document.documentElement);

  /**
   * Chart.js pinta sobre canvas y no resuelve funciones CSS como `light-dark()`,
   * así que cada token se resuelve en un elemento real antes de entregarlo.
   */
  const read = (token: string, fallback: string): string => {
    if (!styles.getPropertyValue(token).trim()) {
      return fallback;
    }

    const probe = document.createElement('span');
    probe.style.position = 'absolute';
    probe.style.width = '0';
    probe.style.height = '0';
    probe.style.color = `var(${token})`;
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();

    return resolved || fallback;
  };

  return {
    current: read('--app-info', '#0284c7'),
    overdue: read('--app-danger', '#dc2626'),
    paid: read('--app-success', '#16a34a'),
    recovered: read('--app-brand', '#14684a'),
    pending: read('--p-text-muted-color', '#64748b'),
    text: read('--p-text-color', '#334155'),
    grid: read('--p-content-border-color', '#e2e8f0'),
  };
}

/** Distribución de préstamos por estado financiero. */
export function buildStatusChart(
  summary: ReportSummary,
  palette: ChartPalette,
): ChartData<'doughnut'> {
  return {
    labels: ['Vigentes', 'Vencidos', 'Cancelados'],
    datasets: [
      {
        data: [summary.current_count, summary.overdue_count, summary.paid_count],
        backgroundColor: [palette.current, palette.overdue, palette.paid],
        borderWidth: 0,
      },
    ],
  };
}

/** Recuperado frente a pendiente para la moneda elegida. */
export function buildRecoveredChart(
  summary: ReportSummary,
  palette: ChartPalette,
): ChartData<'bar'> {
  return {
    labels: ['Recuperado', 'Pendiente'],
    datasets: [
      {
        data: [summary.total_recovered, summary.pending_balance],
        backgroundColor: [palette.recovered, palette.pending],
        borderRadius: 4,
      },
    ],
  };
}

export function buildDoughnutOptions(palette: ChartPalette): ChartOptions<'doughnut'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '60%',
    plugins: {
      legend: { display: false },
    },
    color: palette.text,
  };
}

export function buildBarOptions(palette: ChartPalette): ChartOptions<'bar'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
    },
    scales: {
      x: {
        ticks: { color: palette.text },
        grid: { display: false },
      },
      y: {
        beginAtZero: true,
        ticks: { color: palette.text },
        grid: { color: palette.grid },
      },
    },
  };
}
