import { expect, test, type Page } from '@playwright/test';
import { detailDialog, openSelect, paymentDialog, toast, voidPaymentDialog } from './support';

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
    .locator('.p-datepicker:visible')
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
      await pickOption(page, '#loans-status', option);
      await expect(report(page)).toContainText(`de ${total}`);
      await expect(page.locator('table tbody tr')).toHaveCount(total);
    }

    await pickOption(page, '#loans-status', 'Todos');
    await pickOption(page, '#loans-person', /Torres, QA Ana/);
    await expect(report(page)).toContainText('de 8');
    await pickOption(page, '#loans-person', /Ramos, QA Luis/);
    await expect(report(page)).toContainText('de 7');
    await pickOption(page, '#loans-person', 'Todas');

    await page.getByRole('button', { name: 'Página siguiente' }).click();
    await expect(report(page)).toContainText('Mostrando 11 a 16 de 16');
    await pickOption(page, '#loans-status', 'Vigentes');
    await expect(report(page)).toContainText('Mostrando 1 a 8 de 8');

    await pickOption(page, '#loans-status', 'Todos');
    await pickDate(page, '#loans-from', -7);
    await pickDate(page, '#loans-to', 0);
    await expect(report(page)).toContainText('Mostrando 1 a 5 de 5');

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(report(page)).toContainText('Mostrando 1 a 10 de 16');
    await expect(page.locator('#loans-search')).toHaveValue('');
    await expect(page.locator('#loans-status')).toContainText('Todos');
  });

  test('CP-32 pagina sin duplicados y conserva el orden por desembolso', async ({ page }) => {
    const requests: URLSearchParams[] = [];
    page.on('request', (request) => {
      if (request.url().includes('v_loans_overview')) {
        requests.push(new URL(request.url()).searchParams);
      }
    });

    await gotoLoans(page);
    const page1 = await rowTexts(page);

    await page.getByRole('button', { name: 'Página siguiente' }).click();
    await expect(report(page)).toContainText('Mostrando 11 a 16 de 16');
    await expect(page.locator('table tbody tr')).toHaveCount(6);
    const page2 = await rowTexts(page);

    expect(new Set([...page1, ...page2]).size).toBe(16);

    const last = requests[requests.length - 1];
    expect(last.get('offset')).toBe('10');
    expect(last.get('limit')).toBe('10');
    expect(last.get('order')).toBe('disbursement_date.desc.nullslast,id.asc');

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
