import { DatePipe } from '@angular/common';
import type {
  LoanFinancialStatus,
  LoanInterestPeriodStatus,
  LoanPerson,
} from '../models/loan.model';

export { startOfDay } from '../../../core/utils/date';

export interface LoanStatusDisplay {
  label: string;
  severity: 'info' | 'danger' | 'success' | 'secondary';
  icon: string;
}

/** Aviso «por vencer» dentro de los próximos 7 días con interés pendiente (RN-37 v2, spec 018). */
export function dueSoonLabel(daysToDue: number | null, interestOutstanding: number): string | null {
  if (daysToDue === null || daysToDue < 0 || daysToDue > 7 || interestOutstanding <= 0) {
    return null;
  }

  return daysToDue === 0 ? 'Vence hoy' : `Vence en ${daysToDue} d`;
}

/** Etiqueta, color e icono del estado financiero según docs/UI_GUIDELINES.md. */
export const LOAN_STATUS_DISPLAY: Record<LoanFinancialStatus, LoanStatusDisplay> = {
  current: { label: 'Vigente', severity: 'info', icon: 'pi pi-clock' },
  overdue: { label: 'Vencido', severity: 'danger', icon: 'pi pi-exclamation-triangle' },
  paid: { label: 'Cancelado', severity: 'success', icon: 'pi pi-check-circle' },
  voided: { label: 'Anulado', severity: 'secondary', icon: 'pi pi-ban' },
};

/** Estado de un periodo de interés del cronograma (spec 009). */
export const INTEREST_PERIOD_STATUS_DISPLAY: Record<LoanInterestPeriodStatus, LoanStatusDisplay> = {
  pending: { label: 'Pendiente', severity: 'secondary', icon: 'pi pi-hourglass' },
  paid: { label: 'Pagado', severity: 'success', icon: 'pi pi-check-circle' },
  due: { label: 'Vencido', severity: 'danger', icon: 'pi pi-exclamation-triangle' },
  partial: { label: 'Parcial', severity: 'info', icon: 'pi pi-clock' },
};

const CURRENCY_FORMATTERS = new Map<string, Intl.NumberFormat>();
const RATE_FORMATTER = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const DATE_PIPE = new DatePipe('es-PE');

/** Formatea un importe con el locale es-PE, dos decimales y la moneda visible. */
export function formatCurrency(value: number, currencyCode: string | null = 'PEN'): string {
  const code = currencyCode && /^[A-Z]{3}$/.test(currencyCode) ? currencyCode : 'PEN';
  let formatter = CURRENCY_FORMATTERS.get(code);

  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat('es-PE', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    } catch {
      // Código no reconocido por Intl: se muestra el código y el importe.
      const amount = value.toLocaleString('es-PE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `${code} ${amount}`;
    }

    CURRENCY_FORMATTERS.set(code, formatter);
  }

  return formatter.format(value);
}

/** Formatea una tasa con hasta dos decimales y el símbolo %. */
export function formatRate(value: number): string {
  return `${RATE_FORMATTER.format(value)} %`;
}

/**
 * Presenta la tasa según el tipo de interés: porcentaje o monto fijo en la
 * moneda del préstamo (RN-01, RN-25).
 */
export function formatInterestTerms(
  rate: number | null,
  fixedAmount: number | null,
  currencyCode: string | null = 'PEN',
): string {
  if (fixedAmount !== null) {
    return `${formatCurrency(fixedAmount, currencyCode)} fijo`;
  }

  return rate !== null ? formatRate(rate) : '—';
}

/**
 * Convierte una fecha `YYYY-MM-DD` en una fecha local a medianoche.
 * Evita el desplazamiento de un día que produce `new Date('YYYY-MM-DD')` en UTC.
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

/** Convierte una fecha local en `YYYY-MM-DD` sin pasar por UTC. */
export function toDateOnly(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) {
    return null;
  }

  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

const LIMA_DATE_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Fecha de hoy a medianoche según la zona de negocio `America/Lima` (RN-17).
 * No usa la zona del navegador para que las fechas del formulario coincidan
 * con `public.today()`.
 */
export function startOfToday(): Date {
  const parts = LIMA_DATE_PARTS.formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);

  return new Date(value('year'), value('month') - 1, value('day'));
}

/** Presenta una fecha `YYYY-MM-DD` con DatePipe y el locale es-PE, sin hora. */
export function formatDateOnly(value: string | null | undefined): string {
  const date = parseDateOnly(value);
  return date ? (DATE_PIPE.transform(date, 'mediumDate') ?? '—') : '—';
}

/** Presenta la fecha de un timestamp con DatePipe y el locale es-PE, sin hora. */
export function formatTimestampDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : (DATE_PIPE.transform(date, 'mediumDate') ?? '—');
}

const LIMA_DATE_TIME_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Presenta el timestamp de una auditoría como `dd/MM/yyyy HH:mm` en la zona
 * de negocio `America/Lima` (única excepción a las fechas sin hora).
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  const parts = LIMA_DATE_TIME_PARTS.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
}

/** Etiqueta de una persona para selectores: apellidos, nombre y documento. */
export function personLabel(person: LoanPerson): string {
  const document = person.document_number ? ` — ${person.document_number}` : '';
  return `${person.last_name}, ${person.first_name}${document}`;
}
