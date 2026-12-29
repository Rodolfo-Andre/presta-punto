import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  clearMultiselect,
  deleteLoanDialog,
  detailDialog,
  gotoReports,
  multiChips,
  multiPlaceholder,
  openSelect,
  paymentDialog,
  pickDate as pickSupportDate,
  removeMultiOption,
  selectMultiOptions,
  toast,
  voidPaymentDialog,
} from './support';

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

const OVERVIEW = '**/rest/v1/v_loans_overview**';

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

async function gotoLoans(page: Page): Promise<void> {
  await page.goto('/loans');
  await expect(page.locator('table tbody tr')).toHaveCount(10);
  await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 16');
}

function report(page: Page) {
  return page.locator('.p-paginator').first();
}

async function pickOption(page: Page, inputId: string, name: string | RegExp): Promise<void> {
  const select = page.locator(inputId);
  await expect(select).toHaveAttribute('aria-expanded', 'false');

  // El primer clic puede caer fuera si el mensaje de validación de otro campo
  // aparece al perder el foco y desplaza el formulario; se reintenta.
  for (let attempt = 0; attempt < 3; attempt++) {
    await select.click();
    if ((await select.getAttribute('aria-expanded')) === 'true') {
      break;
    }
    await page.waitForTimeout(100);
  }
  await expect(select).toHaveAttribute('aria-expanded', 'true');

  // El panel de otro desplegable puede seguir visible durante su animación;
  // se elige la opción dentro del panel que controla este control.
  const controls = await select.getAttribute('aria-controls');
  const option = controls
    ? page.locator(`#${controls}`).getByRole('option', { name })
    : page.locator('.p-select-overlay:visible').getByRole('option', { name });
  await option.click();
  await expect(select).toHaveAttribute('aria-expanded', 'false');
}

async function pickDate(page: Page, inputId: string, offsetDays: number): Promise<void> {
  const target = limaDate(offsetDays);
  const monthName = MONTHS[target.month - 1];
  await page.locator(inputId).click();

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

async function rowTexts(page: Page): Promise<string[]> {
  return page.locator('table tbody tr').evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll('td'))
        .map((cell) => (cell as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
        .join('|'),
    ),
  );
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

async function tableRowCells(table: Locator): Promise<string[][]> {
  return table.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll('td'))
        .slice(0, 2)
        .map((cell) => (cell as HTMLElement).innerText.replace(/\s+/g, ' ').trim()),
    ),
  );
}

async function createDisposableLoan(page: Page, amount: number): Promise<void> {
  await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
  const form = page.getByRole('dialog');
  await expect(form).toBeVisible();

  await pickOption(page, '#person_id', /Ramos, QA Luis/);
  await page.locator('#amount').fill(String(amount));
  await page.locator('#interest_rate').fill('10');
  await pickDate(page, '#disbursement_date', 0);
  await pickOption(page, '#payment_modality_id', 'Pago libre');
  await form.getByRole('button', { name: 'Guardar' }).click();

  await expect(toast(page, 'Préstamo registrado')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(report(page)).toContainText('Mostrando 1 a 10 de 17');
  await expect
    .poll(async () => (await rowTexts(page))[0]?.split('|').slice(0, 2))
    .toEqual(['Ramos, QA Luis', `S/ ${amount.toFixed(2)}`]);
}

async function voidFirstLoan(page: Page, reason: string): Promise<Locator> {
  const row = page.locator('table tbody tr').first();
  await row.getByRole('button').first().click();
  const detail = detailDialog(page);
  await expect(detail).toBeVisible();

  await detail.getByRole('button', { name: 'Anular' }).click();
  const form = page.getByRole('dialog').filter({ has: page.locator('#void_reason') });
  await expect(form).toBeVisible();
  await page.locator('#void_reason').fill(reason);
  await form.getByRole('button', { name: 'Anular préstamo' }).click();

  await expect(toast(page, 'Préstamo anulado')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(detail.getByRole('button', { name: 'Eliminar' })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Registrar pago' })).toHaveCount(0);

  return detail;
}

test.describe('Préstamos (CP-31 a CP-38)', () => {
  test('CP-31 filtra por búsqueda, estado, persona y fechas', async ({ page }) => {
    await gotoLoans(page);

    await page.locator('#loans-search').fill('Ana');
    await expect(report(page)).toContainText('Mostrando 1 a 8 de 8');
    await page.locator('#loans-search').fill('');
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');

    for (const [option, total] of [
      ['Vigentes', 8],
      ['Vencidos', 3],
      ['Cancelados', 3],
      ['Anulados', 2],
    ] as const) {
      await selectMultiOptions(page, '#loans-status', [option]);
      await expect(report(page)).toContainText(`de ${total}`);
      await expect(page.locator('table tbody tr')).toHaveCount(total);
      await clearMultiselect(page, '#loans-status');
      await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    }

    await selectMultiOptions(page, '#loans-person', [/Torres, QA Ana/]);
    await expect(report(page)).toContainText('de 8');
    await selectMultiOptions(page, '#loans-person', [/Ramos, QA Luis/]);
    await expect(report(page)).toContainText('de 15');
    await expect(multiChips(page, '#loans-person')).toHaveCount(2);
    await clearMultiselect(page, '#loans-person');
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await expect(multiPlaceholder(page, '#loans-person')).toHaveText('Todas');

    await page.getByRole('button', { name: 'Página siguiente' }).click();
    await expect(report(page)).toContainText('Mostrando 11 a 16 de 16');
    await selectMultiOptions(page, '#loans-status', ['Vigentes']);
    await expect(report(page)).toContainText('Mostrando 1 a 8 de 8');

    await removeMultiOption(page, '#loans-status', /^Vigentes$/);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await pickDate(page, '#loans-from', -7);
    await pickDate(page, '#loans-to', 0);
    await expect(report(page)).toContainText('Mostrando 1 a 5 de 5');

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await expect(page.locator('#loans-search')).toHaveValue('');
    await expect(multiPlaceholder(page, '#loans-status')).toHaveText('Todos');
    await expect(multiChips(page, '#loans-status')).toHaveCount(0);
  });

  test('CP-32 pagina sin duplicados y conserva el orden por creación', async ({ page }) => {
    const requests: URLSearchParams[] = [];
    page.on('request', (request) => {
      if (request.url().includes('v_loans_overview')) {
        requests.push(new URL(request.url()).searchParams);
      }
    });

    await gotoLoans(page);
    const page1 = await rowTexts(page);
    expect(page1.map((row) => row.split('|').slice(0, 2))).toEqual([
      ['Torres, QA Ana', 'S/ 600.00'],
      ['Torres, QA Ana', 'S/ 300.00'],
      ['Ramos, QA Luis', 'S/ 450.00'],
      ['Ramos, QA Luis', 'S/ 1,234.56'],
      ['Torres, QA Ana', 'S/ 1,000.00'],
      ['Torres, QA Ana', 'S/ 1,500.50'],
      ['Vega, QA Rosa', 'S/ 1,000.00'],
      ['Ramos, QA Luis', 'S/ 1,100.00'],
      ['Torres, QA Ana', 'S/ 1,000.00'],
      ['Ramos, QA Luis', 'S/ 1,000.00'],
    ]);

    await page.getByRole('button', { name: 'Página siguiente' }).click();
    await expect(report(page)).toContainText('Mostrando 11 a 16 de 16');
    await expect(page.locator('table tbody tr')).toHaveCount(6);
    const page2 = await rowTexts(page);
    expect(page2.map((row) => row.split('|').slice(0, 2))).toEqual([
      ['Ramos, QA Luis', 'S/ 500.00'],
      ['Torres, QA Ana', 'S/ 750.00'],
      ['Ramos, QA Luis', 'S/ 10,000.00'],
      ['Torres, QA Ana', 'S/ 2,000.00'],
      ['Torres, QA Ana', 'S/ 800.00'],
      ['Ramos, QA Luis', 'S/ 900.00'],
    ]);

    expect(new Set([...page1, ...page2]).size).toBe(16);

    const last = requests[requests.length - 1];
    expect(last.get('offset')).toBe('10');
    expect(last.get('limit')).toBe('10');
    expect(last.get('order')).toBe('created_at.desc.nullslast,id.asc');

    for (const size of [20, 50]) {
      await page.locator('.p-paginator-rpp-dropdown').first().click();
      await page
        .locator('.p-select-overlay:visible')
        .getByRole('option', { name: String(size), exact: true })
        .click();
      await expect(page.locator('table tbody tr')).toHaveCount(16);
    }

    await page.locator('.p-paginator-rpp-dropdown').first().click();
    await page
      .locator('.p-select-overlay:visible')
      .getByRole('option', { name: '10', exact: true })
      .click();
    await expect(page.locator('table tbody tr')).toHaveCount(10);
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
  });

  test('CP-33 muestra esqueleto, vacío, error y reintento', async ({ page }) => {
    await page.route(OVERVIEW, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto('/loans');
    await expect(page.getByText('Cargando préstamos…')).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(10, { timeout: 15_000 });
    await page.unroute(OVERVIEW);

    await page.locator('#loans-search').fill('zzz');
    await expect(page.getByText('No se encontraron préstamos con esos filtros.')).toBeVisible();
    await page.locator('p-table').getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');

    await page.route(OVERVIEW, (route) => route.abort('failed'));
    await page.goto('/loans');
    await expect(page.getByText('No se pudieron cargar los préstamos.')).toBeVisible();
    await page.unroute(OVERVIEW);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(10);
  });

  test('CP-34 muestra el detalle con formatos es-PE y valores vacíos', async ({ page }) => {
    await gotoLoans(page);
    const dialog = page.getByRole('dialog');

    await page.locator('table tbody tr').first().getByRole('button').first().click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Detalle del préstamo');
    await expect(dialog).toContainText('S/ 600.00');
    await expect(dialog).toContainText('S/ 660.00');
    await expect(dialog).toContainText(/Fecha de desembolso\s*\d{1,2} [a-z]{3}\. \d{4}/);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // El préstamo de S/ 1,500.50 no tiene descripción: el detalle debe mostrar «—».
    const emptyDescriptionRow = page.locator('table tbody tr').filter({ hasText: 'S/ 1,500.50' });
    await expect(emptyDescriptionRow).toHaveCount(1);
    await emptyDescriptionRow.getByRole('button').first().click();
    await expect(dialog).toBeVisible();
    const description = dialog
      .locator('dt', { hasText: 'Descripción' })
      .locator('xpath=following-sibling::dd');
    await expect(description).toHaveText('—');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('CP-35 navega con teclado y no desborda en móvil', async ({ page }) => {
    await gotoLoans(page);

    const nameButton = page.locator('table tbody tr').first().getByRole('button').first();
    await nameButton.focus();
    const focus = await nameButton.evaluate((element) => {
      const styles = getComputedStyle(element);
      return { style: styles.outlineStyle, width: Number.parseFloat(styles.outlineWidth) };
    });
    expect(focus.style).toBe('solid');
    expect(focus.width).toBeGreaterThanOrEqual(2);

    const dialog = page.getByRole('dialog');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.locator('#loans-search').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('loans-status');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('loans-person');

    await page.setViewportSize({ width: 375, height: 812 });
    const layout = await page.evaluate(() => {
      const scroller = document.querySelector('.p-datatable-table-container') as HTMLElement | null;
      return {
        viewport: window.innerWidth,
        page: document.documentElement.scrollWidth,
        tableClient: scroller?.clientWidth ?? 0,
        tableScroll: scroller?.scrollWidth ?? 0,
      };
    });
    expect(layout.page).toBeLessThanOrEqual(layout.viewport);
    expect(layout.tableScroll).toBeGreaterThan(layout.tableClient);
    await expect(page.locator('span[aria-label^="Usuario actual"]')).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('CP-36 valida el alta sin enviar peticiones', async ({ page }) => {
    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rest/v1/rpc/create_loan')) {
        posts.push(request.url());
      }
    });

    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toContainText('Selecciona una persona.');
    await expect(dialog).toContainText('El monto es obligatorio.');
    await expect(dialog).toContainText('La tasa es obligatoria.');
    await expect(dialog).toContainText('Selecciona la modalidad de pago.');
    await expect(dialog).toContainText('La fecha de desembolso es obligatoria.');
    expect(posts).toHaveLength(0);

    await page.locator('#amount').fill('0');
    await page.locator('#interest_rate').fill('101');
    await page.locator('#amount').blur();
    await page.locator('#interest_rate').blur();
    await expect(dialog).toContainText('El monto debe ser mayor que 0.');
    // O-02: p-inputnumber recorta en silencio el máximo de 100.
    await expect(page.locator('#interest_rate')).toHaveValue('100 %');

    await pickDate(page, '#due_date', -2);
    await pickDate(page, '#disbursement_date', -1);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toContainText(
      'La fecha límite no puede ser anterior a la fecha de desembolso.',
    );
    expect(posts).toHaveLength(0);
    await expect(dialog).toBeVisible();

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('CP-37 alterna el tipo de interés y solo ofrece Pago libre', async ({ page }) => {
    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Por defecto el tipo es porcentaje: se muestra la tasa y no el monto fijo.
    await expect(page.locator('#interest_type_id')).toContainText('Porcentaje');
    await expect(page.locator('#interest_rate')).toBeVisible();
    await expect(page.locator('#fixed_interest_amount')).toHaveCount(0);

    await pickOption(page, '#interest_type_id', 'Monto fijo');
    await expect(page.locator('#fixed_interest_amount')).toBeVisible();
    await expect(page.locator('#interest_rate')).toHaveCount(0);

    // RN-23 v2: «Pago único» está desactivado y no aparece en el desplegable.
    await openSelect(page, '#payment_modality_id');
    const modalityOptions = page.locator('.p-select-overlay:visible').getByRole('option');
    await expect(modalityOptions.filter({ hasText: 'Pago libre' })).toHaveCount(1);
    await expect(modalityOptions.filter({ hasText: 'Pago único' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.p-select-overlay:visible')).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('CP-38 registra un monto fijo sin vencimiento', async ({ page }) => {
    let payload: Record<string, unknown> | null = null;

    await page.route('**/rest/v1/rpc/create_loan', async (route) => {
      if (route.request().method() === 'POST') {
        payload = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '"22222222-2222-4222-8222-000000000099"',
        });
      } else {
        await route.continue();
      }
    });

    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#currency_id')).toContainText('PEN');
    await expect(page.locator('#interest_type_id')).toContainText('Porcentaje');

    await pickOption(page, '#person_id', /Torres, QA Ana/);
    await page.locator('#amount').fill('1000');
    await pickOption(page, '#interest_type_id', 'Monto fijo');
    await page.locator('#fixed_interest_amount').fill('60');
    await pickDate(page, '#disbursement_date', 0);
    await pickOption(page, '#payment_modality_id', 'Pago libre');

    await dialog.getByRole('button', { name: 'Agregar beneficiario' }).click();
    await pickOption(page, '#beneficiary_person_0', /Ramos, QA Luis/);
    await page.locator('#beneficiary_amount_0').fill('1000');
    await page.locator('#beneficiary_amount_0').blur();
    await expect(dialog).toContainText('Reparto completo.');

    // La fecha límite es opcional (RN-12 v2): el formulario es válido sin ella.
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toBeHidden();

    expect(payload).not.toBeNull();
    expect(payload?.['p_fixed_interest_amount']).toBe(60);
    expect(payload?.['p_interest_rate']).toBeNull();
    expect(payload?.['p_due_date']).toBeNull();
    expect(payload?.['p_beneficiaries']).toEqual([{ person_id: expect.any(String), amount: 1000 }]);
    await page.unroute('**/rest/v1/rpc/create_loan');
  });

  test('CP-39 exige que el reparto sume el capital y envía dos beneficiarios', async ({ page }) => {
    let payload: Record<string, unknown> | null = null;
    const posts: string[] = [];

    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rest/v1/rpc/create_loan')) {
        posts.push(request.url());
      }
    });

    await page.route('**/rest/v1/rpc/create_loan', async (route) => {
      payload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '"22222222-2222-4222-8222-000000000098"',
      });
    });

    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await pickOption(page, '#person_id', /Torres, QA Ana/);
    await page.locator('#amount').fill('1000');
    await page.locator('#interest_rate').fill('10');
    await pickDate(page, '#disbursement_date', 0);
    await pickOption(page, '#payment_modality_id', 'Pago libre');

    await dialog.getByRole('button', { name: 'Agregar beneficiario' }).click();
    await pickOption(page, '#beneficiary_person_0', /Ramos, QA Luis/);
    await page.locator('#beneficiary_amount_0').fill('600');
    await page.locator('#beneficiary_amount_0').blur();
    await dialog.getByRole('button', { name: 'Agregar beneficiario' }).click();
    await pickOption(page, '#beneficiary_person_1', /Vega, QA Rosa/);
    await page.locator('#beneficiary_amount_1').fill('300');
    await page.locator('#beneficiary_amount_1').blur();

    await expect(dialog).toContainText('Faltan S/ 100.00.');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toContainText(
      'La suma de los beneficiarios debe ser igual al monto del préstamo.',
    );
    expect(posts).toHaveLength(0);

    await page.locator('#beneficiary_amount_1').fill('400');
    await page.locator('#beneficiary_amount_1').blur();
    await expect(dialog).toContainText('Reparto completo.');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toBeHidden();

    expect(payload).not.toBeNull();
    expect(payload?.['p_beneficiaries']).toEqual([
      { person_id: expect.any(String), amount: 600 },
      { person_id: expect.any(String), amount: 400 },
    ]);
    await page.unroute('**/rest/v1/rpc/create_loan');
  });

  test('CP-101 registra un préstamo sin beneficiarios', async ({ page }) => {
    let payload: Record<string, unknown> | null = null;

    await page.route('**/rest/v1/rpc/create_loan', async (route) => {
      payload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '"22222222-2222-4222-8222-000000000097"',
      });
    });

    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await pickOption(page, '#person_id', /Torres, QA Ana/);
    await page.locator('#amount').fill('1000');
    await page.locator('#interest_rate').fill('10');
    await pickDate(page, '#disbursement_date', 0);
    await pickOption(page, '#payment_modality_id', 'Pago libre');

    // Los beneficiarios son opcionales (RN-41 v3).
    await expect(dialog).toContainText('Sin beneficiarios: el capital lo aporta el prestamista.');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toBeHidden();

    expect(payload).not.toBeNull();
    expect(payload?.['p_beneficiaries']).toEqual([]);
    await page.unroute('**/rest/v1/rpc/create_loan');
  });

  test('CP-102 no ofrece al deudor como beneficiario', async ({ page }) => {
    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await pickOption(page, '#person_id', /Torres, QA Ana/);
    await dialog.getByRole('button', { name: 'Agregar beneficiario' }).click();

    await openSelect(page, '#beneficiary_person_0');
    const options = page.locator('.p-select-overlay:visible').getByRole('option');
    await expect(options.filter({ hasText: 'Torres, QA Ana' })).toHaveCount(0);
    await expect(options.filter({ hasText: 'Ramos, QA Luis' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.p-select-overlay:visible')).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('CP-108 muestra al prestamista como aportante implícito en el detalle', async ({ page }) => {
    await gotoLoans(page);

    const row = page
      .locator('table tbody tr')
      .filter({ hasText: 'Torres, QA Ana' })
      .filter({ hasText: 'S/ 1,200.00' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const dialog = detailDialog(page);
    await expect(dialog).toBeVisible();
    const table = dialog.locator('table').first();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('Prestamista');
    await expect(table).toContainText('Aporte propio');
    await expect(table).toContainText('100 %');
    await expect(table).toContainText('S/ 1,000.00');
    await expect(table).not.toContainText('Deudor');

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('CP-40 muestra el desglose por beneficiario en el detalle', async ({ page }) => {
    await gotoLoans(page);

    const row = page.locator('table tbody tr').filter({ hasText: 'S/ 1,234.56' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const dialog = detailDialog(page);
    await expect(dialog).toBeVisible();
    const beneficiaries = dialog.getByRole('heading', { name: 'Beneficiarios' });
    await expect(beneficiaries).toBeVisible();

    const table = dialog.locator('table').first();
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await expect(table).toContainText('Torres, QA Ana');
    await expect(table).toContainText('Vega, QA Rosa');
    await expect(table).toContainText('50 %');
    await expect(table).toContainText('S/ 617.28');

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('CP-41 bloquea los beneficiarios tras registrar un pago', async ({ page }) => {
    const row = page.locator('table tbody tr').filter({ hasText: 'S/ 1,234.56' });

    await gotoLoans(page);
    await row.getByRole('button').first().click();
    const detail = detailDialog(page);
    await expect(detail).toBeVisible();

    await detail.getByRole('button', { name: 'Registrar pago' }).click();
    const payment = paymentDialog(page);
    await expect(payment).toBeVisible();
    await pickOption(page, '#payment_type', 'Capital');
    await page.locator('#payment_amount').fill('1');
    await payment.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(payment).toBeHidden();

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // El listado se recarga para reflejar `active_payments_count` (RN-43).
    await page.reload();
    await expect(page.locator('table tbody tr')).toHaveCount(10);

    await row.getByRole('button').first().click();
    await expect(detail).toBeVisible();
    await detail.getByRole('button', { name: 'Editar' }).click();

    const form = page.getByRole('dialog').filter({ hasText: 'Editar préstamo' });
    await expect(form).toBeVisible();
    await expect(form).toContainText(
      'Los beneficiarios y sus montos no se pueden modificar con pagos vigentes.',
    );
    await expect(page.locator('#beneficiary_person_0')).toBeDisabled();
    await expect(page.locator('#beneficiary_amount_0')).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Agregar beneficiario' })).toHaveCount(0);
    await form.getByRole('button', { name: 'Cancelar' }).click();

    // Se anula el pago para devolver el préstamo a su estado inicial.
    await row.getByRole('button').first().click();
    await expect(detail).toBeVisible();
    await detail.getByRole('button', { name: 'Anular pago' }).click();
    const voidForm = voidPaymentDialog(page);
    await page.locator('#void_payment_reason').fill('QA · Pago de CP-41');
    await voidForm.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(voidForm).toBeHidden();
  });
});

test.describe('Historial y orden por creación (CP-127 y CP-128)', () => {
  test('CP-127 ordena el historial por acción y conserva la fecha del hecho', async ({ page }) => {
    await gotoLoans(page);
    await page.locator('table tbody tr').first().getByRole('button').first().click();
    const detail = detailDialog(page);
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('S/ 660.00');

    const history = detail.locator('ul.divide-y > li');

    async function registerPayment(amount: string, notes: string, dateOffset = 0): Promise<void> {
      await detail.getByRole('button', { name: 'Registrar pago' }).click();
      const form = paymentDialog(page);
      await expect(form).toBeVisible();
      await pickOption(page, '#payment_type', 'Capital');
      await page.locator('#payment_amount').fill(amount);
      await page.locator('#payment_notes').fill(notes);
      if (dateOffset !== 0) {
        await pickSupportDate(page, '#payment_date', dateOffset);
      }
      await form.getByRole('button', { name: 'Registrar pago' }).click();
      await expect(toast(page, 'Pago registrado').last()).toBeVisible();
      await expect(form).toBeHidden();
    }

    // T1: pago de hoy que después se anula.
    await registerPayment('5', 'QA · Pago T1');
    await expect(history.first()).toContainText('Detalle: QA · Pago T1');

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidT1 = voidPaymentDialog(page);
    await expect(voidT1).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Anulación T2');
    await voidT1.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado').last()).toBeVisible();
    await expect(voidT1).toBeHidden();
    await expect(history.first()).toContainText('Anulación de pago');
    await expect(history.first()).toContainText('Motivo: QA · Anulación T2');

    // T3: pago posterior con fecha retroactiva (ayer). Debe quedar primero porque
    // el historial ordena por timestamp de la acción, no por la fecha del hecho.
    await registerPayment('5', 'QA · Pago T3', -1);

    const today = mediumDate(0);
    const yesterday = mediumDate(-1);
    await expect(history).toHaveCount(4);

    await expect(history.nth(0).locator('span').first()).toHaveText('Pago');
    await expect(history.nth(0)).toContainText('Vigente');
    await expect(history.nth(0)).toContainText('Capital');
    await expect(history.nth(0)).toContainText(yesterday);
    await expect(history.nth(0)).toContainText('Detalle: QA · Pago T3');
    await expect(history.nth(0).getByRole('button', { name: 'Anular pago' })).toHaveCount(1);

    await expect(history.nth(1).locator('span').first()).toHaveText('Anulación de pago');
    await expect(history.nth(1)).toContainText('Anulado');
    await expect(history.nth(1)).toContainText('Capital');
    await expect(history.nth(1)).toContainText(today);
    await expect(history.nth(1)).toContainText('Motivo: QA · Anulación T2');
    await expect(history.nth(1).getByRole('button', { name: 'Anular pago' })).toHaveCount(0);

    await expect(history.nth(2).locator('span').first()).toHaveText('Pago');
    await expect(history.nth(2)).toContainText('Anulado');
    await expect(history.nth(2)).toContainText('Capital');
    await expect(history.nth(2)).toContainText(today);
    await expect(history.nth(2)).toContainText('Detalle: QA · Pago T1');
    await expect(history.nth(2).getByRole('button', { name: 'Anular pago' })).toHaveCount(0);

    await expect(history.nth(3).locator('span').first()).toHaveText('Desembolso');
    await expect(history.nth(3)).toContainText('QA · Reciente');

    // Se anula T3 para devolver el préstamo a su estado inicial.
    await history.nth(0).getByRole('button', { name: 'Anular pago' }).click();
    const voidT3 = voidPaymentDialog(page);
    await expect(voidT3).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Anulación T3');
    await voidT3.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado').last()).toBeVisible();
    await expect(voidT3).toBeHidden();
    await expect(detail).toContainText('S/ 660.00');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-128 abre Préstamos, Personas, Catálogos y Reportes con orden por creación', async ({
    page,
  }) => {
    const orders: {
      overview: string[];
      people: string[];
      catalogs: string[];
      reports: string[];
    } = { overview: [], people: [], catalogs: [], reports: [] };

    page.on('request', (request) => {
      if (request.method() !== 'GET') {
        return;
      }
      const url = new URL(request.url());
      const order = url.searchParams.get('order');
      if (!order || !url.pathname.startsWith('/rest/v1/')) {
        return;
      }
      if (url.pathname === '/rest/v1/v_loans_overview') {
        orders.overview.push(order);
      } else if (url.pathname === '/rest/v1/people') {
        orders.people.push(order);
      } else if (url.pathname === '/rest/v1/catalogs') {
        orders.catalogs.push(order);
      } else if (url.pathname === '/rest/v1/v_report_loans') {
        orders.reports.push(order);
      }
    });

    await gotoLoans(page);
    expect(orders.overview.at(-1)).toBe('created_at.desc.nullslast,id.asc');
    const loansTable = page.locator('table').first();
    await expect
      .poll(() => tableRowCells(loansTable))
      .toEqual([
        ['Torres, QA Ana', 'S/ 600.00'],
        ['Torres, QA Ana', 'S/ 300.00'],
        ['Ramos, QA Luis', 'S/ 450.00'],
        ['Ramos, QA Luis', 'S/ 1,234.56'],
        ['Torres, QA Ana', 'S/ 1,000.00'],
        ['Torres, QA Ana', 'S/ 1,500.50'],
        ['Vega, QA Rosa', 'S/ 1,000.00'],
        ['Ramos, QA Luis', 'S/ 1,100.00'],
        ['Torres, QA Ana', 'S/ 1,000.00'],
        ['Ramos, QA Luis', 'S/ 1,000.00'],
      ]);

    await page.getByRole('button', { name: 'Página siguiente' }).click();
    await expect(report(page)).toContainText('Mostrando 11 a 16 de 16');
    await expect
      .poll(() => tableRowCells(loansTable))
      .toEqual([
        ['Ramos, QA Luis', 'S/ 500.00'],
        ['Torres, QA Ana', 'S/ 750.00'],
        ['Ramos, QA Luis', 'S/ 10,000.00'],
        ['Torres, QA Ana', 'S/ 2,000.00'],
        ['Torres, QA Ana', 'S/ 800.00'],
        ['Ramos, QA Luis', 'S/ 900.00'],
      ]);

    await page.goto('/people');
    await expect(page.getByRole('heading', { name: 'Personas', level: 1 })).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(3);
    expect(orders.people.at(-1)).toBe('created_at.desc,last_name.asc,first_name.asc,id.asc');
    await expect(page.locator('table tbody tr td:first-child')).toHaveText([
      'Vega, QA Rosa',
      'Ramos, QA Luis',
      'Torres, QA Ana',
    ]);

    await page.goto('/catalogs');
    await expect(page.getByRole('heading', { name: 'Catálogos', level: 1 })).toBeVisible();
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    expect(orders.catalogs.at(-1)).toBe('created_at.desc,type.asc,sort_order.asc,name.asc,id.asc');
    const catalogNames = page.locator('table tbody tr td:first-child');
    await expect(catalogNames.nth(0)).toHaveText(/^QA Documento [A-Z0-9]+$/);
    await expect(catalogNames.nth(1)).toHaveText(/^QA Modalidad [A-Z0-9]+$/);
    await expect(catalogNames.nth(2)).toHaveText(/^QA Moneda [A-Z0-9]+ editada$/);

    await gotoReports(page);
    expect(orders.reports.at(-1)).toBe('created_at.desc,id.asc');
    const reportsTable = page.locator('table').first();
    await expect
      .poll(() => tableRowCells(reportsTable))
      .toEqual([
        ['Torres, QA Ana', 'S/ 600.00'],
        ['Torres, QA Ana', 'S/ 300.00'],
        ['Ramos, QA Luis', 'S/ 450.00'],
        ['Ramos, QA Luis', 'S/ 1,234.56'],
        ['Torres, QA Ana', 'S/ 1,000.00'],
        ['Torres, QA Ana', 'S/ 1,500.50'],
        ['Vega, QA Rosa', 'S/ 1,000.00'],
        ['Torres, QA Ana', 'S/ 1,000.00'],
        ['Ramos, QA Luis', 'S/ 1,000.00'],
        ['Ramos, QA Luis', 'S/ 500.00'],
      ]);
  });
});

test.describe('Eliminación lógica de préstamos anulados (CP-129 y CP-130)', () => {
  test('CP-129 elimina desde el menú de fila con motivo obligatorio', async ({ page }) => {
    const posts: Array<Record<string, unknown>> = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rest/v1/rpc/soft_delete_loan')) {
        posts.push(request.postDataJSON() as Record<string, unknown>);
      }
    });

    await gotoLoans(page);
    await createDisposableLoan(page, 100);
    const detail = await voidFirstLoan(page, 'QA · Préstamo desechable anulado');
    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    const row = page.locator('table tbody tr').first();
    await expect(row).toContainText('Anulado');
    await expect
      .poll(async () => (await rowTexts(page))[0]?.split('|').slice(0, 2))
      .toEqual(['Ramos, QA Luis', 'S/ 100.00']);
    const actionsButton = row.getByRole('button', {
      name: 'Acciones del préstamo de Ramos, QA Luis',
    });
    // `<main>` y la tabla tienen scroll propio y el menú se cierra cuando se
    // desplaza su contenedor. Se centra el botón y se espera el fin del
    // desplazamiento (`scrollend`) antes de abrirlo para que no lo cierre.
    await actionsButton.evaluate(
      (element) =>
        new Promise<void>((resolve) => {
          element.scrollIntoView({ block: 'center', inline: 'center' });
          let settled = false;
          const finish = () => {
            if (settled) {
              return;
            }
            settled = true;
            window.removeEventListener('scrollend', finish, true);
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          };
          window.addEventListener('scrollend', finish, true);
          window.setTimeout(finish, 250);
        }),
    );
    await actionsButton.click();
    const deleteItem = page.getByRole('menuitem', { name: 'Eliminar' });
    await expect(deleteItem).toBeVisible();
    await deleteItem.click();

    const dialog = deleteLoanDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Vas a eliminar el préstamo de');
    await expect(dialog).toContainText('Ramos, QA Luis');
    await expect(dialog).toContainText('S/ 100.00');
    await expect(dialog).toContainText(
      'Dejará de aparecer en el listado; su historial se conservará.',
    );

    await dialog.getByRole('button', { name: 'Eliminar' }).click();
    await expect(dialog).toContainText('El motivo es obligatorio.');
    expect(posts).toHaveLength(0);

    await page.locator('#delete_loan_reason').fill('   ');
    await dialog.getByRole('button', { name: 'Eliminar' }).click();
    await expect(dialog).toContainText('El motivo es obligatorio.');
    expect(posts).toHaveLength(0);

    await page.locator('#delete_loan_reason').fill('QA · Eliminado desde el menú');
    await dialog.getByRole('button', { name: 'Eliminar' }).click();
    await expect(toast(page, 'Préstamo eliminado')).toBeVisible();
    await expect(
      toast(page, 'El préstamo ya no aparece en el listado y conserva su historial.'),
    ).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(posts).toEqual([
      {
        p_loan_id: expect.any(String),
        p_reason: 'QA · Eliminado desde el menú',
      },
    ]);

    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await expect
      .poll(async () => (await rowTexts(page))[0]?.split('|').slice(0, 2))
      .toEqual(['Torres, QA Ana', 'S/ 600.00']);

    await selectMultiOptions(page, '#loans-status', ['Anulados']);
    await expect(report(page)).toContainText('Mostrando 1 a 2 de 2');
    await expect
      .poll(() => tableRowCells(page.locator('table').first()))
      .toEqual([
        ['Ramos, QA Luis', 'S/ 1,100.00'],
        ['Torres, QA Ana', 'S/ 750.00'],
      ]);
  });

  test('CP-130 elimina desde el detalle y lo cierra', async ({ page }) => {
    await gotoLoans(page);
    await createDisposableLoan(page, 200);
    const detail = await voidFirstLoan(page, 'QA · Segundo préstamo desechable');
    await expect(detail.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Anular' })).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Registrar pago' })).toHaveCount(0);

    await detail.getByRole('button', { name: 'Eliminar' }).click();
    const dialog = deleteLoanDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Ramos, QA Luis');
    await expect(dialog).toContainText('S/ 200.00');
    await expect(dialog).not.toContainText('El motivo es obligatorio.');

    await page.locator('#delete_loan_reason').fill('QA · Eliminado desde el detalle');
    await dialog.getByRole('button', { name: 'Eliminar' }).click();

    await expect(toast(page, 'Préstamo eliminado')).toBeVisible();
    await expect(
      toast(page, 'El préstamo ya no aparece en el listado y conserva su historial.'),
    ).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(detail).toBeHidden();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');

    await selectMultiOptions(page, '#loans-status', ['Anulados']);
    await expect(report(page)).toContainText('Mostrando 1 a 2 de 2');
    await expect
      .poll(() => tableRowCells(page.locator('table').first()))
      .toEqual([
        ['Ramos, QA Luis', 'S/ 1,100.00'],
        ['Torres, QA Ana', 'S/ 750.00'],
      ]);
  });
});
