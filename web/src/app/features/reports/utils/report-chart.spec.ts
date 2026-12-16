import {
  ChartPalette,
  buildBarOptions,
  buildDoughnutOptions,
  buildRecoveredChart,
  buildStatusChart,
} from './report-chart';
import { ReportSummary } from '../models/report.model';

const PALETTE: ChartPalette = {
  current: '#111111',
  overdue: '#222222',
  paid: '#333333',
  recovered: '#444444',
  pending: '#555555',
  text: '#666666',
  grid: '#777777',
};

const SUMMARY: ReportSummary = {
  total_lent: 2600,
  total_recovered: 720,
  interest_generated: 260,
  interest_recovered: 135,
  interest_pending: 125,
  interest_prepaid: 0,
  pending_balance: 2140,
  current_count: 4,
  overdue_count: 1,
  paid_count: 1,
  loan_count: 6,
};

describe('buildStatusChart', () => {
  it('usa los conteos y los colores de estado del tema', () => {
    const chart = buildStatusChart(SUMMARY, PALETTE);

    expect(chart.labels).toEqual(['Vigentes', 'Vencidos', 'Cancelados']);
    expect(chart.datasets[0].data).toEqual([4, 1, 1]);
    expect(chart.datasets[0].backgroundColor).toEqual(['#111111', '#222222', '#333333']);
  });

  it('muestra ceros cuando no hay préstamos', () => {
    const chart = buildStatusChart(
      { ...SUMMARY, current_count: 0, overdue_count: 0, paid_count: 0 },
      PALETTE,
    );

    expect(chart.datasets[0].data).toEqual([0, 0, 0]);
  });
});

describe('buildRecoveredChart', () => {
  it('compara recuperado con pendiente', () => {
    const chart = buildRecoveredChart(SUMMARY, PALETTE);

    expect(chart.labels).toEqual(['Recuperado', 'Pendiente']);
    expect(chart.datasets[0].data).toEqual([720, 2140]);
    expect(chart.datasets[0].backgroundColor).toEqual(['#444444', '#555555']);
  });
});

describe('opciones de los gráficos', () => {
  it('el doughnut no muestra leyenda propia y usa un anillo', () => {
    const options = buildDoughnutOptions(PALETTE);

    expect(options.plugins?.legend?.display).toBeFalse();
    expect(options.cutout).toBe('60%');
  });

  it('la barra parte de cero y usa los colores del tema', () => {
    const options = buildBarOptions(PALETTE);
    const y = options.scales?.['y'] as
      { beginAtZero?: boolean; ticks?: { color?: string }; grid?: { color?: string } } | undefined;

    expect(options.plugins?.legend?.display).toBeFalse();
    expect(y?.beginAtZero).toBeTrue();
    expect(y?.ticks?.color).toBe('#666666');
    expect(y?.grid?.color).toBe('#777777');
  });
});
