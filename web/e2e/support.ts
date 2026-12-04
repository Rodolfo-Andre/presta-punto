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

  await page.locator(inputId).click();
  const panel = page
    .locator('.p-datepicker:visible')
    .filter({ has: page.locator('span[data-date]') })
    .first();

  if (!(await panel.isVisible().catch(() => false))) {
    await datepicker.getByRole('button', { name: 'Elegir fecha' }).click();
  }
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
  await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 13');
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

export function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('.p-toast-message').filter({ hasText: text });
}

export async function openFirstDetail(page: Page): Promise<Locator> {
  await page.locator('table tbody tr').first().getByRole('button').first().click();
  const dialog = detailDialog(page);
  await expect(dialog).toBeVisible();

  return dialog;
}
