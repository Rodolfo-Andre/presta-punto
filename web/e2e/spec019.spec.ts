import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  clearMultiselect,
  closeMultiselect,
  detailDialog,
  gotoDashboard,
  gotoLoans,
  gotoReports,
  multiChips,
  multiPlaceholder,
  openMultiselect,
  paymentDialog,
  pickDate,
  removeMultiOption,
  selectMultiOptions,
  toast,
  voidPaymentDialog,
} from './support';

const ANA_ID = '11111111-1111-4111-8111-000000000001';
const LUIS_ID = '11111111-1111-4111-8111-000000000002';
const SUMMARY_RPC = '**/rest/v1/rpc/get_report_summary**';
const UPDATE_DATE_RPC = '**/rest/v1/rpc/update_payment_date**';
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

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function limaDate(offsetDays: number): { year: number; month: number; day: number } {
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

function limaIso(offsetDays: number): string {
  const target = limaDate(offsetDays);
  return `${target.year}-${pad(target.month)}-${pad(target.day)}`;
}

/** Fecha en el formato de `formatDateOnly` (DatePipe `mediumDate` en es-PE). */
function mediumDate(offsetDays: number): string {
  const target = limaDate(offsetDays);
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(target.year, target.month - 1, target.day)));
}

function cards(page: Page): Locator {
  return page.locator('section[aria-label="Indicadores de cartera"] article');
}

function card(page: Page, label: string): Locator {
  return cards(page).filter({ hasText: label });
}

function statusSection(page: Page): Locator {
  return page.locator('section[aria-labelledby="chart-status-title"]');
}

function portfolioSection(page: Page): Locator {
  return page.locator('section[aria-labelledby="portfolio-title"]');
}

function beneficiarySection(page: Page): Locator {
  return page.locator('section[aria-labelledby="beneficiaries-title"]');
}

function upcomingSection(page: Page): Locator {
  return page.locator('section[aria-labelledby="upcoming-title"]');
}

function filterForm(page: Page): Locator {
  return page.locator('form[aria-label="Filtros de reportes"]');
}

function report(page: Page): Locator {
  return page.locator('.p-paginator').first();
}

function loanRow(page: Page, parts: string[]): Locator {
  let row = page.locator('table tbody tr');
  for (const part of parts) {
    row = row.filter({ hasText: part });
  }
  return row;
}

function scheduleTable(detail: Locator): Locator {
  return detail.locator('table').filter({ hasText: 'Fecha de Pago' });
}

function historyRows(detail: Locator): Locator {
  return detail.locator('ul.divide-y > li');
}

function editDateDialog(page: Page): Locator {
  return page.getByRole('dialog').filter({ has: page.locator('#payment_new_date') });
}

async function openLoan(page: Page, parts: string[], status?: string): Promise<Locator> {
  if (status) {
    await selectMultiOptions(page, '#loans-status', [status]);
  }
  const row = loanRow(page, parts);
  await expect(row).toHaveCount(1);
  await row.getByRole('button').first().click();
  const detail = detailDialog(page);
  await expect(detail).toBeVisible();
  await expect(detail.locator('.p-skeleton')).toHaveCount(0);
  return detail;
}

async function openEditDateDialog(schedule: Locator, rowIndex: number): Promise<Locator> {
  const row = schedule.locator('tbody tr').nth(rowIndex);
  await row.getByRole('button', { name: /^Editar fecha de pago del periodo/ }).click();
  const dialog = editDateDialog(row.page());
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Abre el calendario del campo y comprueba que el día esté deshabilitado. */
async function expectCalendarDayDisabled(
  page: Page,
  inputId: string,
  offsetDays: number,
): Promise<void> {
  const target = limaDate(offsetDays);
  const monthName = MONTHS[target.month - 1];
  const datepicker = page.locator('p-datepicker').filter({ has: page.locator(inputId) });
  const trigger = datepicker.getByRole('button', { name: 'Elegir fecha' });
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
    const direction = shown < target.month - 1 ? 'Mes siguiente' : 'Mes anterior';
    await panel.getByRole('button', { name: direction }).click();
  }

  const day = panel.locator(
    `span.p-datepicker-date[data-date="${target.year}-${target.month - 1}-${target.day}"], ` +
      `span[data-date="${target.year}-${target.month - 1}-${target.day}"]`,
  );
  await expect(day).toHaveCount(1);
  await expect(day).toHaveClass(/p-disabled/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

async function expectAuditRow(
  detail: Locator,
  expected: {
    previous: string;
    next: string;
    reason: string;
    email: string;
  },
): Promise<Locator> {
  const auditRow = historyRows(detail).filter({ hasText: 'Cambio de fecha de pago' });
  await expect(auditRow).toHaveCount(1);
  await expect(auditRow).toContainText('Interés');
  await expect(auditRow).toContainText(`Fecha de pago: ${expected.previous} → ${expected.next}`);
  await expect(auditRow).toContainText(`Motivo: ${expected.reason}`);
  await expect(auditRow).toContainText(`Usuario: ${expected.email}`);
  await expect(auditRow).toContainText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
  await expect(auditRow.getByRole('button')).toHaveCount(0);
  expect(await auditRow.innerText()).not.toContain('S/');
  return auditRow;
}

test.describe('Spec 019: filtros, navegación fija y fecha de pago (CP-228 a CP-233)', () => {
  test('CP-228 filtra el Dashboard por beneficiario y combina todos los filtros', async ({
    page,
  }) => {
    const beneficiaryRequests: URLSearchParams[] = [];
    const summaryBodies: Array<Record<string, unknown>> = [];
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().includes('/v_report_beneficiaries')) {
        beneficiaryRequests.push(new URL(request.url()).searchParams);
      }
      if (
        request.method() === 'POST' &&
        request.url().includes('/rest/v1/rpc/get_report_summary')
      ) {
        summaryBodies.push(request.postDataJSON() as Record<string, unknown>);
      }
    });

    await gotoDashboard(page);
    await expect(
      page.locator('p-multiselect').filter({ has: page.locator('#reports-beneficiary') }),
    ).toBeVisible();
    await expect(multiPlaceholder(page, '#reports-beneficiary')).toHaveText('Todos');
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(5);

    const initialCards = await cards(page).allInnerTexts();
    const initialStatus = await statusSection(page).innerText();
    const initialAlerts = await upcomingSection(page).innerText();

    await selectMultiOptions(page, '#reports-beneficiary', [/Torres, QA Ana/]);
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(1);
    await expect(portfolioSection(page)).toContainText('S/ 694.44');
    await expect(portfolioSection(page)).toContainText('Ramos, QA Luis');
    await expect(portfolioSection(page)).toContainText('50 %');
    await expect(cards(page)).toHaveCount(8);
    expect(await cards(page).allInnerTexts()).toEqual(initialCards);
    expect(await statusSection(page).innerText()).toBe(initialStatus);
    expect(await upcomingSection(page).innerText()).toBe(initialAlerts);

    const beneficiaryOnly = beneficiaryRequests.at(-1);
    expect(beneficiaryOnly?.get('person_id')).toBe(`in.(${ANA_ID})`);
    expect(beneficiaryOnly?.get('is_implicit')).toBeNull();

    // No existe una opción «Todos/Todas» dentro del desplegable.
    const overlay = await openMultiselect(page, '#reports-beneficiary');
    await expect(overlay.getByRole('option', { name: /^Prestamista$/ })).toHaveCount(1);
    await expect(overlay.getByRole('option', { name: /^Todos?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#reports-beneficiary');

    // Combina fechas, persona, estado y beneficiario: AND entre filtros.
    await pickDate(page, '#reports-from', -5);
    await pickDate(page, '#reports-to', -3);
    await selectMultiOptions(page, '#reports-person', [/Ramos, QA Luis/]);
    await selectMultiOptions(page, '#reports-status', ['Vigentes']);

    await expect(card(page, 'Total prestado')).toContainText('S/ 1,684.56');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 1,883.88');
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(1);
    await expect(portfolioSection(page)).toContainText('S/ 694.44');
    await expect(portfolioSection(page)).toContainText('Torres, QA Ana');

    const combinedPortfolio = beneficiaryRequests.at(-1);
    expect(combinedPortfolio?.get('loan_person_id')).toBe(`in.(${LUIS_ID})`);
    expect(combinedPortfolio?.get('person_id')).toBe(`in.(${ANA_ID})`);
    expect(combinedPortfolio?.get('financial_status')).toBe('in.(current)');
    expect(combinedPortfolio?.getAll('disbursement_date')).toEqual([
      `gte.${limaIso(-5)}`,
      `lte.${limaIso(-3)}`,
    ]);
    const combinedSummary = summaryBodies.at(-1);
    expect(combinedSummary?.['p_person_ids']).toEqual([LUIS_ID]);
    expect(combinedSummary?.['p_statuses']).toEqual(['current']);
    expect(combinedSummary?.['p_from']).toBe(limaIso(-5));
    expect(combinedSummary?.['p_to']).toBe(limaIso(-3));

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(5);
    await expect(multiPlaceholder(page, '#reports-person')).toHaveText('Todas');
    await expect(multiPlaceholder(page, '#reports-beneficiary')).toHaveText('Todos');
    await expect(multiPlaceholder(page, '#reports-status')).toHaveText('Todos');
    await expect(card(page, 'Total prestado')).toContainText('S/ 22,285.06');

    // «Prestamista» + una persona devuelve filas de ambos y respeta el límite de 5.
    await selectMultiOptions(page, '#reports-person', [/Ramos, QA Luis/]);
    await selectMultiOptions(page, '#reports-beneficiary', [/^Prestamista$/, /Torres, QA Ana/]);
    await expect(multiChips(page, '#reports-beneficiary')).toHaveCount(2);
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(5);
    await expect(portfolioSection(page)).toContainText('Prestamista');
    await expect(portfolioSection(page)).toContainText('Torres, QA Ana');
    await expect(
      portfolioSection(page).locator('tbody tr').filter({ hasText: 'S/ 694.44' }),
    ).toHaveCount(1);
    await expect(
      portfolioSection(page).locator('tbody tr').filter({ hasText: 'Prestamista' }),
    ).not.toHaveCount(0);

    const ownerAndPerson = beneficiaryRequests.at(-1);
    expect(ownerAndPerson?.get('or')).toBe(`(is_implicit.eq.true,person_id.in.(${ANA_ID}))`);
  });

  test('CP-229 usa selects múltiples con chips, OR/AND y placeholders en las cuatro pantallas', async ({
    page,
  }) => {
    const summaryBodies: Array<Record<string, unknown>> = [];
    const reportLoansRequests: URLSearchParams[] = [];
    const beneficiaryRequests: URLSearchParams[] = [];
    const loanRequests: URLSearchParams[] = [];
    const peopleRequests: URLSearchParams[] = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.method() !== 'POST') {
        return;
      }
      const url = new URL(request.url());
      if (request.method() === 'POST' && url.pathname === '/rest/v1/rpc/get_report_summary') {
        summaryBodies.push(request.postDataJSON() as Record<string, unknown>);
      } else if (url.pathname === '/rest/v1/v_report_loans') {
        reportLoansRequests.push(url.searchParams);
      } else if (url.pathname === '/rest/v1/v_report_beneficiaries') {
        beneficiaryRequests.push(url.searchParams);
      } else if (url.pathname === '/rest/v1/v_loans_overview') {
        loanRequests.push(url.searchParams);
      } else if (url.pathname === '/rest/v1/people') {
        peopleRequests.push(url.searchParams);
      }
    });

    // Dashboard.
    await gotoDashboard(page);
    await expect(multiPlaceholder(page, '#reports-person')).toHaveText('Todas');
    await expect(multiPlaceholder(page, '#reports-status')).toHaveText('Todos');
    await expect(multiChips(page, '#reports-person')).toHaveCount(0);
    await expect(multiChips(page, '#reports-status')).toHaveCount(0);

    let overlay = await openMultiselect(page, '#reports-status');
    await expect(overlay.getByRole('option')).toHaveText(['Vigentes', 'Vencidos', 'Cancelados']);
    await expect(overlay.getByRole('option', { name: /^Todos?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#reports-status');
    overlay = await openMultiselect(page, '#reports-person');
    await expect(overlay.getByRole('option', { name: /^Todos?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#reports-person');

    await selectMultiOptions(page, '#reports-person', [/Torres, QA Ana/, /Ramos, QA Luis/]);
    await expect(multiChips(page, '#reports-person')).toHaveCount(2);
    await expect(card(page, 'Total prestado')).toContainText('S/ 21,285.06');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 22,506.38');
    const dashboardPeopleSummary = summaryBodies.at(-1);
    expect(dashboardPeopleSummary?.['p_person_ids']).toEqual(
      expect.arrayContaining([ANA_ID, LUIS_ID]),
    );
    expect((dashboardPeopleSummary?.['p_person_ids'] as string[]).length).toBe(2);
    expect(beneficiaryRequests.at(-1)?.get('loan_person_id')).toContain('in.(');
    expect(beneficiaryRequests.at(-1)?.get('loan_person_id')).toContain(ANA_ID);
    expect(beneficiaryRequests.at(-1)?.get('loan_person_id')).toContain(LUIS_ID);

    await selectMultiOptions(page, '#reports-status', ['Vigentes', 'Vencidos']);
    await expect(multiChips(page, '#reports-status')).toHaveCount(2);
    await expect(card(page, 'Total prestado')).toContainText('S/ 19,585.06');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('8');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('3');
    await expect(statusSection(page).locator('ul li').nth(2)).toContainText('0');
    const dashboardStatusSummary = summaryBodies.at(-1);
    expect(dashboardStatusSummary?.['p_statuses']).toEqual(
      expect.arrayContaining(['current', 'overdue']),
    );
    expect(beneficiaryRequests.at(-1)?.get('financial_status')).toBe('in.(current,overdue)');

    // OR dentro del mismo filtro: quitar un chip mantiene el otro.
    await removeMultiOption(page, '#reports-status', /^Vencidos$/);
    await expect(multiChips(page, '#reports-status')).toHaveCount(1);
    await expect(card(page, 'Total prestado')).toContainText('S/ 7,085.06');
    await clearMultiselect(page, '#reports-status');
    await expect(multiPlaceholder(page, '#reports-status')).toHaveText('Todos');
    await expect(card(page, 'Total prestado')).toContainText('S/ 21,285.06');

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(multiPlaceholder(page, '#reports-person')).toHaveText('Todas');
    await expect(multiChips(page, '#reports-person')).toHaveCount(0);
    await expect(card(page, 'Total prestado')).toContainText('S/ 22,285.06');
    await expect(filterForm(page)).toContainText('PEN');

    // Reportes.
    await gotoReports(page);
    await selectMultiOptions(page, '#reports-person', [/Torres, QA Ana/, /Ramos, QA Luis/]);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 13');
    await expect(multiChips(page, '#reports-person')).toHaveCount(2);
    expect(reportLoansRequests.at(-1)?.get('person_id')).toContain(ANA_ID);
    expect(reportLoansRequests.at(-1)?.get('person_id')).toContain(LUIS_ID);
    expect(beneficiaryRequests.at(-1)?.get('loan_person_id')).toContain(ANA_ID);
    expect(beneficiaryRequests.at(-1)?.get('loan_person_id')).toContain(LUIS_ID);
    await expect(beneficiarySection(page).locator('.p-paginator')).toContainText(
      'Mostrando 1 a 10 de 14',
    );

    await selectMultiOptions(page, '#reports-status', ['Vigentes', 'Vencidos']);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 11');
    await expect(beneficiarySection(page).locator('.p-paginator')).toContainText(
      'Mostrando 1 a 10 de 12',
    );
    expect(reportLoansRequests.at(-1)?.get('financial_status')).toContain('in.(');
    expect(reportLoansRequests.at(-1)?.get('financial_status')).toContain('current');
    expect(reportLoansRequests.at(-1)?.get('financial_status')).toContain('overdue');
    expect(beneficiaryRequests.at(-1)?.get('financial_status')).toBe('in.(current,overdue)');

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 14');
    await expect(beneficiarySection(page).locator('.p-paginator')).toContainText(
      'Mostrando 1 a 10 de 15',
    );
    await expect(multiPlaceholder(page, '#reports-person')).toHaveText('Todas');
    await expect(multiPlaceholder(page, '#reports-beneficiary')).toHaveText('Todos');
    await expect(multiPlaceholder(page, '#reports-status')).toHaveText('Todos');
    await expect(multiChips(page, '#reports-status')).toHaveCount(0);

    // Beneficiario múltiple: «Prestamista» + persona usa `.or` y solo afecta a la tabla.
    await selectMultiOptions(page, '#reports-beneficiary', [/^Prestamista$/, /Torres, QA Ana/]);
    await expect(multiChips(page, '#reports-beneficiary')).toHaveCount(2);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 14');
    await expect(beneficiarySection(page).locator('.p-paginator')).toContainText(
      'Mostrando 1 a 10 de 14',
    );
    expect(beneficiaryRequests.at(-1)?.get('or')).toBe(
      `(is_implicit.eq.true,person_id.in.(${ANA_ID}))`,
    );

    // Préstamos.
    await gotoLoans(page);
    await expect(multiPlaceholder(page, '#loans-status')).toHaveText('Todos');
    await expect(multiPlaceholder(page, '#loans-person')).toHaveText('Todas');
    overlay = await openMultiselect(page, '#loans-status');
    await expect(overlay.getByRole('option')).toHaveText([
      'Vigentes',
      'Vencidos',
      'Cancelados',
      'Anulados',
    ]);
    await expect(overlay.getByRole('option', { name: /^Todos?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#loans-status');
    overlay = await openMultiselect(page, '#loans-person');
    await expect(overlay.getByRole('option', { name: /^Todos?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#loans-person');

    await selectMultiOptions(page, '#loans-person', [/Torres, QA Ana/, /Ramos, QA Luis/]);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 15');
    await expect(multiChips(page, '#loans-person')).toHaveCount(2);
    expect(loanRequests.at(-1)?.get('person_id')).toContain('in.(');
    expect(loanRequests.at(-1)?.get('person_id')).toContain(ANA_ID);
    expect(loanRequests.at(-1)?.get('person_id')).toContain(LUIS_ID);

    await selectMultiOptions(page, '#loans-status', ['Vigentes', 'Vencidos']);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 11');
    await expect(multiChips(page, '#loans-status')).toHaveCount(2);
    expect(loanRequests.at(-1)?.get('financial_status')).toBe('in.(current,overdue)');
    expect(loanRequests.at(-1)?.get('person_id')).toContain(LUIS_ID);

    await clearMultiselect(page, '#loans-status');
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 15');
    await expect(multiPlaceholder(page, '#loans-status')).toHaveText('Todos');

    await selectMultiOptions(page, '#loans-status', ['Cancelados']);
    await expect(report(page)).toContainText('Mostrando 1 a 2 de 2');
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await expect(multiPlaceholder(page, '#loans-status')).toHaveText('Todos');
    await expect(multiPlaceholder(page, '#loans-person')).toHaveText('Todas');
    await expect(multiChips(page, '#loans-status')).toHaveCount(0);
    await expect(multiChips(page, '#loans-person')).toHaveCount(0);
    await expect(page.locator('#loans-search')).toHaveValue('');

    // Personas.
    await page.goto('/people');
    await expect(page.getByRole('heading', { name: 'Personas', level: 1 })).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(3);
    await expect(multiChips(page, '#people-status')).toHaveCount(1);
    await expect(multiChips(page, '#people-status')).toContainText('Activas');
    await expect(multiPlaceholder(page, '#people-status')).toHaveCount(0);
    expect(peopleRequests.at(-1)?.get('deleted_at')).toBe('is.null');

    overlay = await openMultiselect(page, '#people-status');
    await expect(overlay.getByRole('option')).toHaveText(['Activas', 'Dadas de baja']);
    await expect(overlay.getByRole('option', { name: /^Todas?$/ })).toHaveCount(0);
    await closeMultiselect(page, '#people-status');

    await removeMultiOption(page, '#people-status', /^Activas$/);
    await expect(multiChips(page, '#people-status')).toHaveCount(0);
    await expect(multiPlaceholder(page, '#people-status')).toHaveText('Todas');
    await expect(page.locator('table tbody tr')).toHaveCount(3);
    expect(peopleRequests.at(-1)?.get('deleted_at')).toBeNull();

    await selectMultiOptions(page, '#people-status', ['Dadas de baja']);
    await expect(multiChips(page, '#people-status')).toHaveCount(1);
    await expect(page.getByText('No se encontraron personas con esos filtros.')).toBeVisible();
    expect(peopleRequests.at(-1)?.get('deleted_at')).toBe('not.is.null');
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(3);
    await expect(multiChips(page, '#people-status')).toHaveCount(1);
    await expect(multiChips(page, '#people-status')).toContainText('Activas');
    await expect(multiPlaceholder(page, '#people-status')).toHaveCount(0);
    expect(peopleRequests.at(-1)?.get('deleted_at')).toBe('is.null');
  });

  test('CP-230 fija cabecera y barra lateral y conserva el menú móvil', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoLoans(page);

    const initial = await page.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement;
      const header = document.querySelector('header') as HTMLElement;
      const aside = document.querySelector('aside') as HTMLElement;
      return {
        mainClient: main.clientHeight,
        mainScroll: main.scrollHeight,
        headerTop: header.getBoundingClientRect().top,
        headerBottom: header.getBoundingClientRect().bottom,
        asideLeft: aside.getBoundingClientRect().left,
        asideTop: aside.getBoundingClientRect().top,
        asideBottom: aside.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
      };
    });
    expect(initial.mainScroll).toBeGreaterThan(initial.mainClient);
    expect(initial.headerTop).toBe(0);
    expect(initial.asideLeft).toBe(0);
    expect(initial.asideBottom).toBe(initial.viewportHeight);

    await page.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement;
      main.scrollTop = 250;
    });
    await expect
      .poll(() =>
        page.evaluate(() => ({
          main: (document.querySelector('main') as HTMLElement).scrollTop,
          document: document.scrollingElement?.scrollTop ?? -1,
          body: document.body.scrollTop,
        })),
      )
      .toEqual({ main: 250, document: 0, body: 0 });

    const afterScroll = await page.evaluate(() => {
      const header = document.querySelector('header') as HTMLElement;
      const aside = document.querySelector('aside') as HTMLElement;
      return {
        headerTop: header.getBoundingClientRect().top,
        asideTop: aside.getBoundingClientRect().top,
        asideBottom: aside.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
      };
    });
    expect(afterScroll.headerTop).toBe(initial.headerTop);
    expect(afterScroll.asideTop).toBe(initial.asideTop);
    expect(afterScroll.asideBottom).toBe(afterScroll.viewportHeight);

    // Ventana baja: la navegación lateral tiene su propio scroll interno.
    await page.setViewportSize({ width: 1280, height: 240 });
    const low = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Navegación principal"]') as HTMLElement;
      const main = document.querySelector('main') as HTMLElement;
      const header = document.querySelector('header') as HTMLElement;
      return {
        navClient: nav.clientHeight,
        navScroll: nav.scrollHeight,
        mainClient: main.clientHeight,
        mainScroll: main.scrollHeight,
        headerBottom: header.getBoundingClientRect().bottom,
      };
    });
    expect(low.navScroll).toBeGreaterThan(low.navClient);
    expect(low.mainScroll).toBeGreaterThan(low.mainClient);
    expect(low.headerBottom).toBeLessThanOrEqual(240);

    await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Navegación principal"]') as HTMLElement;
      nav.scrollTop = 80;
      (document.querySelector('main') as HTMLElement).scrollTop = 300;
    });
    await expect
      .poll(() =>
        page.evaluate(() => ({
          nav: (document.querySelector('nav[aria-label="Navegación principal"]') as HTMLElement)
            .scrollTop,
          main: (document.querySelector('main') as HTMLElement).scrollTop,
          document: document.scrollingElement?.scrollTop ?? -1,
        })),
      )
      .toEqual({ nav: 80, main: 300, document: 0 });

    // Menú móvil.
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator('aside')).toHaveAttribute('inert', '');
    await expect(page.locator('aside')).toHaveAttribute('aria-hidden', 'true');
    const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
    await expect(toggle).toBeVisible();

    await toggle.click();
    await expect(page.locator('aside')).not.toHaveAttribute('inert', /.*/);
    await expect(page.locator('aside')).not.toHaveAttribute('aria-hidden', /.*/);
    await expect(page.locator('.app-backdrop')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar menú' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label')))
      .toBe('Cerrar menú');

    await page.keyboard.press('Escape');
    await expect(page.locator('aside')).toHaveAttribute('inert', '');
    await expect(page.locator('aside')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.app-backdrop')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-menu-toggle')))
      .toBe('');

    await toggle.click();
    await expect(page.locator('.app-backdrop')).toBeVisible();
    await page.locator('.app-backdrop').click({ position: { x: 350, y: 400 } });
    await expect(page.locator('aside')).toHaveAttribute('inert', '');
    await expect(page.locator('aside')).toHaveAttribute('aria-hidden', 'true');

    await toggle.click();
    await page.locator('aside').getByRole('link', { name: 'Personas' }).click();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole('heading', { name: 'Personas', level: 1 })).toBeVisible();
    await expect(page.locator('aside')).toHaveAttribute('inert', '');
    await expect(page.locator('.app-sidebar')).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('CP-231 muestra «Fecha de Pago» y editar solo cuando corresponde', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoLoans(page);

    // Préstamo 013 activo, periodo pendiente sin pago.
    let detail = await openLoan(page, ['S/ 600.00']);
    let schedule = scheduleTable(detail);
    await expect(schedule.locator('thead th')).toHaveText([
      'Periodo',
      'Días',
      'Interés',
      'Pagado',
      'Pendiente',
      'Estado',
      'Fecha de Pago',
      'Acción',
    ]);
    let rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('td').nth(5)).toContainText('Pendiente');
    await expect(rows.first().locator('td').nth(6)).toHaveText('—');
    await expect(rows.first().getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(
      0,
    );
    await expect(
      rows.first().getByRole('button', { name: /^Pagar interés del periodo/ }),
    ).toHaveCount(1);

    // Pago parcial: muestra la fecha del pago y convive con «Pagar interés».
    await rows
      .first()
      .getByRole('button', { name: /^Pagar interés del periodo/ })
      .click();
    const paymentForm = paymentDialog(page);
    await expect(paymentForm).toBeVisible();
    await expect(paymentForm).toContainText(
      'Puedes adelantar cualquier monto: el exceso queda prepagado.',
    );
    await page.locator('#payment_amount').fill('25');
    await paymentForm.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(paymentForm).toBeHidden();
    await expect(rows.first().locator('td').nth(3)).toContainText('S/ 25.00');
    await expect(rows.first().locator('td').nth(4)).toContainText('S/ 35.00');
    await expect(rows.first().locator('td').nth(6)).toContainText(mediumDate(0));
    await expect(
      rows.first().getByRole('button', { name: /^Pagar interés del periodo/ }),
    ).toHaveCount(1);
    await expect(rows.first().getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(
      1,
    );

    // Se anula el pago parcial para restaurar el cronograma del seed.
    const paymentHistoryRow = historyRows(detail)
      .filter({ hasText: 'Pago' })
      .filter({ hasText: 'Vigente' });
    await expect(paymentHistoryRow).toHaveCount(1);
    await paymentHistoryRow.getByRole('button', { name: 'Anular pago' }).click();
    const voidForm = voidPaymentDialog(page);
    await expect(voidForm).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Pago parcial de CP-231');
    await voidForm.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(voidForm).toBeHidden();
    await expect(rows.first().locator('td').nth(6)).toHaveText('—');
    await expect(rows.first().getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(
      0,
    );

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Préstamo 002 con interés 0.00: sin fecha ni botón.
    detail = await openLoan(page, ['S/ 1,500.50']);
    schedule = scheduleTable(detail);
    rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('td').nth(2)).toContainText('S/ 0.00');
    await expect(rows.first().locator('td').nth(5)).toContainText('Pagado');
    await expect(rows.first().locator('td').nth(6)).toHaveText('—');
    await expect(rows.first().getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(
      0,
    );
    await expect(rows.first().getByRole('button', { name: /^Pagar interés/ })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Préstamo 015 activo con prepagado: fechas por periodo y botón en ambos.
    detail = await openLoan(page, ['Ramos, QA Luis', 'S/ 1,000.00']);
    schedule = scheduleTable(detail);
    rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('td').nth(6)).toContainText(mediumDate(-30));
    await expect(rows.nth(1).locator('td').nth(6)).toContainText(mediumDate(0));
    await expect(rows.nth(0).getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(1);
    await expect(rows.nth(1).getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(1);
    await expect(schedule.getByRole('button', { name: /^Pagar interés/ })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Préstamo 007 cancelado con pago compartido: los 4 periodos comparten fecha.
    detail = await openLoan(page, ['S/ 800.00'], 'Cancelados');
    schedule = scheduleTable(detail);
    rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(4);
    for (let index = 0; index < 4; index++) {
      await expect(rows.nth(index).locator('td').nth(5)).toContainText('Pagado');
      await expect(rows.nth(index).locator('td').nth(6)).toContainText(mediumDate(0));
      await expect(
        rows.nth(index).getByRole('button', { name: /^Editar fecha de pago del periodo/ }),
      ).toHaveCount(1);
    }
    await expect(schedule.getByRole('button', { name: /^Pagar interés/ })).toHaveCount(0);
    const hasHorizontalScroll = await detail.evaluate((dialog) =>
      Array.from(dialog.querySelectorAll('.app-table-scroll')).some(
        (container) => container.scrollWidth > container.clientWidth + 1,
      ),
    );
    expect(hasHorizontalScroll).toBe(false);
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Préstamo 016 cancelado con pago y devolución: también permite editar la fecha.
    detail = await openLoan(page, ['Vega, QA Rosa', 'S/ 1,000.00']);
    schedule = scheduleTable(detail);
    rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('td').nth(6)).toContainText(mediumDate(0));
    await expect(rows.first().getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(
      1,
    );
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Préstamo anulado: no ofrece «Editar fecha de pago».
    detail = await openLoan(page, ['S/ 750.00'], 'Anulados');
    await expect(detail.getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-232 valida y guarda la fecha de un pago compartido con error de servidor', async ({
    page,
  }) => {
    const updates: Array<Record<string, unknown>> = [];
    const refreshRequests = { movements: 0, periods: 0, beneficiaries: 0 };
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rpc/update_payment_date')) {
        updates.push(request.postDataJSON() as Record<string, unknown>);
      }
      if (request.method() === 'GET') {
        if (request.url().includes('/v_loan_movements')) {
          refreshRequests.movements += 1;
        } else if (request.url().includes('/v_loan_interest_periods')) {
          refreshRequests.periods += 1;
        } else if (request.url().includes('/v_loan_beneficiary_balances')) {
          refreshRequests.beneficiaries += 1;
        }
      }
    });

    await gotoLoans(page);
    const detail = await openLoan(page, ['S/ 800.00'], 'Cancelados');
    const schedule = scheduleTable(detail);
    const rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(4);

    let dialog = await openEditDateDialog(schedule, 0);
    await expect(dialog).toContainText('Editar fecha de pago');
    await expect(dialog).toContainText('Tipo de pago');
    await expect(dialog).toContainText('Interés');
    await expect(dialog).toContainText('Monto');
    await expect(dialog).toContainText('S/ 640.00');
    await expect(dialog).toContainText('Fecha de pago actual');
    await expect(dialog).toContainText(mediumDate(0));
    await expect(dialog).toContainText('Este pago cubre 4 periodos');
    await expect(dialog).toContainText(
      'El cambio de fecha afectará a todos los periodos cubiertos por ese pago.',
    );

    // Enviar vacío: errores de fecha y motivo, sin petición.
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(dialog.locator('#payment_new_date-error')).toHaveText(
      'La fecha de pago es obligatoria.',
    );
    await expect(dialog.locator('#payment_date_reason-error')).toHaveText(
      'El motivo es obligatorio.',
    );
    expect(updates).toHaveLength(0);

    // Fecha futura y anterior al desembolso quedan deshabilitadas en el calendario.
    await expectCalendarDayDisabled(page, '#payment_new_date', 1);
    await expectCalendarDayDisabled(page, '#payment_new_date', -101);

    await page.locator('#payment_date_reason').fill('QA · Fecha corregida');
    await pickDate(page, '#payment_new_date', 0);
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(dialog.locator('#payment_new_date-error')).toHaveText(
      'La nueva fecha debe ser diferente a la actual.',
    );
    await expect(dialog.locator('#payment_date_reason-error')).toHaveCount(0);
    expect(updates).toHaveLength(0);

    // Motivo solo con espacios: error y sin petición.
    await page.locator('#payment_date_reason').fill('   ');
    await pickDate(page, '#payment_new_date', -1);
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(dialog.locator('#payment_date_reason-error')).toHaveText(
      'El motivo es obligatorio.',
    );
    expect(updates).toHaveLength(0);

    await page.locator('#payment_date_reason').fill('QA · Fecha corregida');
    const refreshBefore = { ...refreshRequests };
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(toast(page, 'Fecha de pago actualizada')).toBeVisible();
    await expect(toast(page, 'La fecha del pago se actualizó correctamente.')).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(updates).toEqual([
      {
        p_payment_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        p_new_date: limaIso(-1),
        p_reason: 'QA · Fecha corregida',
      },
    ]);
    for (let index = 0; index < 4; index++) {
      await expect(rows.nth(index).locator('td').nth(6)).toContainText(mediumDate(-1));
    }
    expect(refreshRequests.movements).toBeGreaterThan(refreshBefore.movements);
    expect(refreshRequests.periods).toBeGreaterThan(refreshBefore.periods);
    expect(refreshRequests.beneficiaries).toBeGreaterThan(refreshBefore.beneficiaries);

    await expectAuditRow(detail, {
      previous: mediumDate(0),
      next: mediumDate(-1),
      reason: 'QA · Fecha corregida',
      email: process.env.PP_QA_EMAIL ?? '',
    });
    await expect(detail).toContainText('Detalle del préstamo');

    // Error de servidor: el mensaje se muestra dentro del diálogo y no cierra.
    dialog = await openEditDateDialog(schedule, 0);
    await expect(dialog).toContainText(mediumDate(-1));
    await page.locator('#payment_date_reason').fill('QA · Error simulado');
    await pickDate(page, '#payment_new_date', 0);
    await page.route(UPDATE_DATE_RPC, async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'P0001',
          message: 'El cambio de fecha deja devoluciones de interés prepagado sin respaldo',
        }),
      });
    });

    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(dialog).toContainText(
      'El cambio de fecha deja devoluciones de interés prepagado sin respaldo. Anula primero las devoluciones.',
    );
    await expect(dialog).toBeVisible();
    await page.unroute(UPDATE_DATE_RPC);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    for (let index = 0; index < 4; index++) {
      await expect(rows.nth(index).locator('td').nth(6)).toContainText(mediumDate(-1));
    }
  });

  test('CP-233 conserva la auditoría en el historial tras anular el pago', async ({ page }) => {
    const email = process.env.PP_QA_EMAIL ?? '';
    const reason = 'QA · Auditoría de fecha';

    await gotoLoans(page);
    const detail = await openLoan(page, ['Ramos, QA Luis', 'S/ 1,000.00']);
    const schedule = scheduleTable(detail);
    const rows = schedule.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1).locator('td').nth(6)).toContainText(mediumDate(0));

    let dialog = await openEditDateDialog(schedule, 1);
    await expect(dialog).not.toContainText('Este pago cubre');
    await expect(dialog).toContainText('Periodo:');
    await expect(dialog).toContainText('S/ 200.00');
    await expect(dialog).toContainText(mediumDate(0));
    await pickDate(page, '#payment_new_date', -1);
    await page.locator('#payment_date_reason').fill(reason);
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(toast(page, 'Fecha de pago actualizada')).toBeVisible();
    await expect(dialog).toBeHidden();

    await expect(rows.nth(0).locator('td').nth(6)).toContainText(mediumDate(-30));
    await expect(rows.nth(1).locator('td').nth(6)).toContainText(mediumDate(-1));
    await expectAuditRow(detail, {
      previous: mediumDate(0),
      next: mediumDate(-1),
      reason,
      email,
    });

    const paymentRow = historyRows(detail)
      .filter({ hasText: 'Pago' })
      .filter({ hasText: 'S/ 200.00' })
      .filter({ hasText: 'Vigente' });
    await expect(paymentRow).toHaveCount(1);
    await expect(paymentRow).toContainText(mediumDate(-1));
    await paymentRow.getByRole('button', { name: 'Anular pago' }).click();
    const voidDialog = voidPaymentDialog(page);
    await expect(voidDialog).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Anulación tras cambio de fecha');
    await voidDialog.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(voidDialog).toBeHidden();

    // La auditoría permanece igual y el cronograma se recalcula desde la base.
    await expectAuditRow(detail, {
      previous: mediumDate(0),
      next: mediumDate(-1),
      reason,
      email,
    });
    await expect(historyRows(detail).filter({ hasText: 'Anulación de pago' })).toHaveCount(1);
    await expect(rows.nth(0).locator('td').nth(6)).toContainText(mediumDate(-30));
    await expect(rows.nth(1).locator('td').nth(6)).toHaveText('—');
    await expect(rows.nth(1).getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(0);
    await expect(rows.nth(0).getByRole('button', { name: /^Editar fecha de pago/ })).toHaveCount(1);
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Deja abierto el reporte sin cambios para el cierre de la suite.
    await gotoDashboard(page);
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  });
});
