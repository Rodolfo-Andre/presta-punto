import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLoans, openSelect, pickOption, toast } from './support';

const CATALOGS_LIST = '**/rest/v1/catalogs**';
const CATALOG_USAGE = '**/rest/v1/rpc/get_catalog_usage**';

/** Código de 3 letras distinto en cada ejecución para no chocar con el seed. */
function uniqueCurrencyCode(): string {
  let value = Date.now() % 26 ** 3;
  let code = '';
  for (let index = 0; index < 3; index++) {
    code = String.fromCharCode(65 + (value % 26)) + code;
    value = Math.floor(value / 26);
  }
  return code === 'PEN' ? 'QZX' : code;
}

const stamp = Date.now().toString(36).toUpperCase();
const currencyCode = uniqueCurrencyCode();
const modalityCode = `QA_${stamp}_M`;
const documentCode = `QA_${stamp}_D`;
const currencyName = `QA Moneda ${stamp}`;
const modalityName = `QA Modalidad ${stamp}`;
const documentName = `QA Documento ${stamp}`;

async function gotoCatalogs(page: Page): Promise<void> {
  await page.goto('/catalogs');
  await expect(page.getByRole('heading', { name: 'Catálogos', level: 1 })).toBeVisible();
  await expect(page.locator('table')).toBeVisible();
}

function catalogRowByCode(page: Page, code: string): Locator {
  return page.locator('table tbody tr').filter({
    has: page.locator('td code').filter({ hasText: new RegExp(`^${code}$`) }),
  });
}

/** Acota la tabla a un código para que la paginación no oculte la fila buscada. */
async function searchCatalogs(page: Page, term: string): Promise<void> {
  await page.locator('#catalogs-search').fill(term);
  await expect(page.locator('#catalogs-search')).toHaveValue(term);
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog').last();
}

async function openRowMenu(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Acciones de ${name}` }).click();
}

async function createCatalog(
  page: Page,
  type: string,
  code: string,
  name: string,
  extra: (form: Locator) => Promise<void> = async () => undefined,
): Promise<Locator> {
  await page.getByRole('button', { name: 'Nuevo catálogo' }).first().click();
  const form = dialog(page);
  await expect(form).toBeVisible();

  await pickOption(page, '#catalog_type', type);
  await page.locator('#catalog_code').fill(code);
  await page.locator('#catalog_name').fill(name);
  await extra(form);

  await form.getByRole('button', { name: 'Guardar' }).click();
  return form;
}

test.describe('Catálogos (CP-86 a CP-100)', () => {
  test.describe.configure({ mode: 'serial' });

  test('CP-86 muestra los catálogos del sistema sin acciones', async ({ page }) => {
    await gotoCatalogs(page);

    for (const code of ['PEN', 'free_payment', 'single_payment', 'DNI']) {
      await searchCatalogs(page, code);
      const row = catalogRowByCode(page, code);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('Sistema');
    }

    await searchCatalogs(page, 'PEN');
    await expect(page.getByRole('button', { name: 'Acciones de Sol peruano' })).toHaveCount(0);
    await expect(catalogRowByCode(page, 'PEN').locator('.pi-lock')).toBeVisible();
  });

  test('CP-87 y CP-88 crean y editan catálogos propios de cada tipo', async ({ page }) => {
    await gotoCatalogs(page);

    const currencyForm = await createCatalog(page, 'Moneda', currencyCode, currencyName, async () =>
      page.locator('#catalog_symbol').fill('Q$'),
    );
    await expect(currencyForm).toBeHidden();
    await expect(toast(page, 'Catálogo creado').last()).toBeVisible();

    await searchCatalogs(page, currencyCode);
    await expect(catalogRowByCode(page, currencyCode)).toContainText(currencyName);
    await expect(catalogRowByCode(page, currencyCode)).toContainText('Propio');
    await expect(catalogRowByCode(page, currencyCode)).toContainText('Símbolo Q$');

    await createCatalog(page, 'Modalidad de pago', modalityCode, modalityName);
    await expect(toast(page, 'Catálogo creado').last()).toBeVisible();
    await searchCatalogs(page, modalityCode);
    await expect(catalogRowByCode(page, modalityCode)).toContainText(modalityName);

    const documentForm = await createCatalog(
      page,
      'Tipo de documento',
      documentCode,
      documentName,
      async () => {
        await page.locator('#catalog_length').fill('9');
        await page.locator('#catalog_numeric').uncheck();
      },
    );
    await expect(documentForm).toBeHidden();

    await searchCatalogs(page, documentCode);
    await expect(catalogRowByCode(page, documentCode)).toContainText('9 alfanumérico');

    await searchCatalogs(page, currencyCode);
    await openRowMenu(page, currencyName);
    await page.getByRole('menuitem', { name: 'Editar' }).click();

    const editForm = dialog(page);
    await expect(editForm).toContainText('Editar catálogo');
    await expect(page.locator('#catalog_code')).toHaveValue(currencyCode);

    await page.locator('#catalog_name').fill(`${currencyName} editada`);
    await page.locator('#catalog_symbol').fill('Q2');
    await page.locator('#catalog_sort_order').fill('7');
    await editForm.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(editForm).toBeHidden();
    await expect(toast(page, 'Catálogo actualizado')).toBeVisible();
    await expect(catalogRowByCode(page, currencyCode)).toContainText(`${currencyName} editada`);
    await expect(catalogRowByCode(page, currencyCode)).toContainText('Símbolo Q2');
  });

  test('CP-89 desactiva y reactiva un catálogo propio sin uso', async ({ page }) => {
    await gotoCatalogs(page);

    await searchCatalogs(page, modalityCode);
    await openRowMenu(page, modalityName);
    await page.getByRole('menuitem', { name: 'Desactivar' }).click();

    const statusDialog = dialog(page);
    await expect(statusDialog).toContainText('Desactivar catálogo');
    await statusDialog.getByRole('button', { name: 'Desactivar' }).click();

    await expect(toast(page, 'Catálogo desactivado')).toBeVisible();
    await expect(catalogRowByCode(page, modalityCode)).toContainText('Inactivo');

    await openRowMenu(page, modalityName);
    await page.getByRole('menuitem', { name: 'Activar' }).click();
    await dialog(page).getByRole('button', { name: 'Activar' }).click();

    await expect(toast(page, 'Catálogo activado')).toBeVisible();
    await expect(catalogRowByCode(page, modalityCode)).toContainText('Activo');
  });

  test('CP-91 valida el código y rechaza duplicados del sistema', async ({ page }) => {
    await gotoCatalogs(page);

    const invalid = await createCatalog(page, 'Moneda', 'us', 'Minúsculas', async () =>
      page.locator('#catalog_symbol').fill('$'),
    );
    await expect(invalid).toContainText('La moneda debe tener un código ISO 4217 de 3 letras.');
    await expect(invalid).toBeVisible();

    await page.locator('#catalog_code').fill('PEN');
    await invalid.getByRole('button', { name: 'Guardar' }).click();

    await expect(invalid).toContainText(
      'Ya existe un catálogo con ese código para el tipo seleccionado.',
    );
    await expect(invalid).toBeVisible();
    await invalid.getByRole('button', { name: 'Cancelar' }).click();
  });

  test('CP-95 cubre carga, error, búsqueda, filtro, vacío y móvil', async ({ page }) => {
    await page.route(CATALOGS_LIST, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto('/catalogs');
    await expect(page.locator('.p-skeleton').first()).toBeVisible();
    await expect(page.locator('table')).toBeVisible({ timeout: 15_000 });
    await page.unroute(CATALOGS_LIST);

    await searchCatalogs(page, 'PEN');
    await expect(page.locator('table tbody tr')).toHaveCount(1);
    await expect(catalogRowByCode(page, 'PEN')).toContainText('Sol peruano');

    await searchCatalogs(page, '');
    await expect(page.locator('table tbody tr').first()).toBeVisible();

    await pickOption(page, '#catalogs-type', 'Tipo de documento');
    await searchCatalogs(page, 'DNI');
    await expect(catalogRowByCode(page, 'DNI')).toHaveCount(1);
    await expect(catalogRowByCode(page, 'PEN')).toHaveCount(0);

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await searchCatalogs(page, 'PEN');
    await expect(catalogRowByCode(page, 'PEN')).toHaveCount(1);

    await page.locator('#catalogs-search').fill('zzzz-sin-resultados');
    await expect(page.getByText('No se encontraron catálogos con esos filtros.')).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar filtros' }).first().click();

    await page.route(CATALOGS_LIST, (route) => route.abort('failed'));
    await page.reload();
    await expect(page.getByText('No se pudieron cargar los catálogos.')).toBeVisible();
    await page.unroute(CATALOGS_LIST);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await searchCatalogs(page, 'PEN');
    await expect(catalogRowByCode(page, 'PEN')).toHaveCount(1);

    await page.setViewportSize({ width: 375, height: 812 });
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      page: document.documentElement.scrollWidth,
    }));
    expect(layout.page).toBeLessThanOrEqual(layout.viewport);
    await expect(page.locator('#catalogs-search')).toBeVisible();
    await expect(page.locator('#catalogs-type')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('CP-96 bloquea la desactivación de un catálogo en uso', async ({ page }) => {
    await page.route(CATALOG_USAGE, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ loans_count: 2, people_count: 1, total_count: 3 }),
      }),
    );

    await gotoCatalogs(page);
    await searchCatalogs(page, currencyCode);
    await openRowMenu(page, currencyName + ' editada');
    await page.getByRole('menuitem', { name: 'Desactivar' }).click();

    const statusDialog = dialog(page);
    await expect(statusDialog).toContainText(
      'No se puede desactivar: está en uso por 2 préstamos y 1 persona.',
    );
    await expect(statusDialog.getByRole('button', { name: 'Cerrar' })).toBeVisible();
    await expect(statusDialog.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);

    await statusDialog.getByRole('button', { name: 'Cerrar' }).click();
    await page.unroute(CATALOG_USAGE);
  });

  test('CP-99 valida el documento según los metadatos del tipo', async ({ page }) => {
    await page.goto('/people');
    await page.getByRole('button', { name: 'Registrar persona' }).first().click();

    const form = dialog(page);
    await expect(form).toBeVisible();

    await page.locator('#document_number').fill('1234567');
    await page.locator('#document_number').blur();
    await expect(form).toContainText('El documento debe tener 8 caracteres.');

    await pickOption(page, '#document_type_id', documentName);
    await page.locator('#document_number').fill('AB123456');
    await page.locator('#document_number').blur();
    await expect(form).toContainText('El documento debe tener 9 caracteres.');

    await page.locator('#document_number').fill('AB1234567');
    await page.locator('#document_number').blur();
    await expect(form).not.toContainText('El documento debe tener 9 caracteres.');

    await form.getByRole('button', { name: 'Cancelar' }).click();
  });

  test('CP-100 ofrece las monedas activas en el préstamo', async ({ page }) => {
    await gotoLoans(page);
    await page.getByRole('button', { name: 'Registrar préstamo' }).first().click();

    const form = dialog(page);
    const currency = page.locator('p-select').filter({ has: page.locator('#currency_id') });

    await expect(currency).toContainText('PEN');
    await expect(currency).toContainText('Sol peruano');

    await openSelect(page, '#currency_id');
    const options = page.getByRole('option');
    await expect(options.filter({ hasText: currencyCode })).toHaveCount(1);
    await expect(options.filter({ hasText: currencyName })).toHaveCount(1);
    await page.keyboard.press('Escape');

    await form.getByRole('button', { name: 'Cancelar' }).click();
    await expect(form).toBeHidden();
  });
});
