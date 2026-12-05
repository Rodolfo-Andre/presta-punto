import type { ChartData, ChartOptions } from 'primeng/types/chart';
import { ReportSummary } from './report.model';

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
  const read = (token: string, fallback: string): string =>
    styles.getPropertyValue(token).trim() || fallback;

  return {
    current: read('--p-primary-500', '#3b82f6'),
    overdue: read('--p-red-500', '#ef4444'),
    paid: read('--p-green-500', '#22c55e'),
    recovered: read('--p-primary-500', '#3b82f6'),
    pending: read('--p-surface-300', '#cbd5e1'),
    text: read('--p-text-color', '#1f2937'),
    grid: read('--p-content-border-color', '#e5e7eb'),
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
