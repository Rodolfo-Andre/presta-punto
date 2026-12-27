import { expect, type Locator, type Page } from '@playwright/test';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function limaDate(offsetDays: number): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [year, month, day] = formatter.format(new Date()).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + offsetDays);

  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export async function pickDate(page: Page, inputId: string, offsetDays: number): Promise<void> {
  const target = limaDate(offsetDays);
  const monthName = MONTHS[target.month - 1];
  const datepicker = page.locator('p-datepicker').filter({ has: page.locator(inputId) });
  const trigger = datepicker.getByRole('button', { name: 'Elegir fecha' });

  // Abre siempre con el botón del calendario: el clic en el input también abre
  // el panel y volver a pulsar el botón lo cerraría.
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
    await trigger.click();
  }

  const panel = page
    .locator('.p-datepicker-panel:visible')
    .filter({ has: page.locator('span[data-date]') })
    .first();
  await expect(panel).toBeVisible();

  for (let attempt = 0; attempt < 36; attempt++) {
    const [shownMonth, shownYear] = (await panel.innerText()).split('\n');
    if (shownMonth.trim().toLowerCase() === monthName && Number(shownYear) === target.year) {
      break;
    }

    const shown = MONTHS.indexOf(shownMonth.trim().toLowerCase());
    const shownIndex = Number(shownYear) * 12 + shown;
    const wantedIndex = target.year * 12 + (target.month - 1);
    const direction = shownIndex < wantedIndex ? 'Mes siguiente' : 'Mes anterior';
    await panel.getByRole('button', { name: direction }).click();
  }

  const day = panel.locator(
    `span.p-datepicker-day:not(.p-disabled)[data-date="${target.year}-${target.month - 1}-${target.day}"]`,
  );
  await expect(day).toHaveCount(1);
  await page.waitForTimeout(250);
  await day.evaluate((element) => (element as HTMLElement).click());

  await page.waitForTimeout(300);
  if (await panel.isVisible().catch(() => false)) {
    await page.keyboard.press('Escape');
  }
  await expect(panel).toBeHidden();
}

export async function gotoLoans(page: Page): Promise<void> {
  await page.goto('/loans');
  await expect(page.locator('table tbody tr')).toHaveCount(10);
  await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 16');
}

/** Abre el dashboard y espera a que las tarjetas de cartera estén visibles. */
export async function gotoDashboard(page: Page): Promise<void> {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await expect(page.locator('section[aria-label="Indicadores de cartera"]')).toBeVisible();
}

/** Abre el reporte y espera a que la tabla tenga la primera página del seed QA. */
export async function gotoReports(page: Page): Promise<void> {
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Reportes', level: 1 })).toBeVisible();
  await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 14');
}

/** Abre un `p-select` y espera a que el desplegable quede expandido. */
export async function openSelect(page: Page, inputId: string): Promise<Locator> {
  const select = page.locator(inputId);
  await expect(select).toHaveAttribute('aria-expanded', 'false');

  // El primer clic puede caer fuera si el mensaje de validación de otro campo
  // aparece al perder el foco y desplaza el formulario; se reintenta. Se espera
  // a que el panel quede realmente expandido antes de volver a pulsar para no
  // alternar entre abierto y cerrado por leer el atributo antes de que Angular
  // renderice el cambio.
  for (let attempt = 0; attempt < 4; attempt++) {
    if ((await select.getAttribute('aria-expanded')) === 'true') {
      return select;
    }

    await select.click();
    await page.waitForTimeout(150);

    if ((await select.getAttribute('aria-expanded')) === 'true') {
      return select;
    }
  }

  await expect(select).toHaveAttribute('aria-expanded', 'true');
  return select;
}

/** Elige una opción de un `p-select` por el id del control. */
export async function pickOption(
  page: Page,
  inputId: string,
  name: string | RegExp,
): Promise<void> {
  const select = await openSelect(page, inputId);

  // El panel de otro desplegable puede seguir visible durante su animación;
  // se elige la opción dentro del panel que controla este control.
  const controls = await select.getAttribute('aria-controls');
  const option = controls
    ? page.locator(`#${controls}`).getByRole('option', { name })
    : page.locator('.p-select-overlay:visible').getByRole('option', { name });
  await option.click();
  await expect(select).toHaveAttribute('aria-expanded', 'false');
}

export function detailDialog(page: Page): Locator {
  return page.getByRole('dialog').filter({ hasText: 'Detalle del préstamo' });
}

export function paymentDialog(page: Page): Locator {
  return page.getByRole('dialog').filter({ has: page.locator('#payment_amount') });
}

export function voidPaymentDialog(page: Page): Locator {
  return page.getByRole('dialog').filter({ has: page.locator('#void_payment_reason') });
}

export function deleteLoanDialog(page: Page): Locator {
  return page.getByRole('dialog').filter({ has: page.locator('#delete_loan_reason') });
}

export function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('.p-toast-message').filter({ hasText: text });
}

export async function openFirstDetail(page: Page): Promise<Locator> {
  await page.locator('table tbody tr').first().getByRole('button').first().click();
  const dialog = detailDialog(page);
  await expect(dialog).toBeVisible();

  return dialog;
}
