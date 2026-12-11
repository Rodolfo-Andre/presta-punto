import { expect, test, type Page } from '@playwright/test';
import { gotoDashboard, gotoReports, pickDate, pickOption } from './support';

const RPC_SUMMARY = '**/rest/v1/rpc/get_report_summary**';

function cards(page: Page) {
  return page.locator('section[aria-label="Indicadores de cartera"] article');
}

function card(page: Page, label: string) {
  return cards(page).filter({ hasText: label });
}

function statusSection(page: Page) {
  return page.locator('section[aria-labelledby="chart-status-title"]');
}

function recoveredSection(page: Page) {
  return page.locator('section[aria-labelledby="chart-recovered-title"]');
}

function filterForm(page: Page) {
  return page.locator('form[aria-label="Filtros de reportes"]');
}

test.describe('Reportes y dashboard (CP-71 a CP-85)', () => {
  test('CP-71 muestra las cinco tarjetas de la cartera', async ({ page }) => {
    await gotoDashboard(page);

    await expect(page.getByText('Resumen de la cartera en PEN.')).toBeVisible();
    await expect(cards(page)).toHaveCount(5);
    await expect(card(page, 'Total prestado')).toContainText('S/ 19,285.06');
    await expect(card(page, 'Total recuperado')).toContainText('S/ 1,860.00');
    await expect(card(page, 'Intereses generados')).toContainText('S/ 1,674.32');
    await expect(card(page, 'Intereses recuperados')).toContainText('S/ 160.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 19,099.38');
  });

  test('CP-72 y CP-73 muestran estados y recuperado frente a pendiente', async ({ page }) => {
    await gotoDashboard(page);

    await expect(
      page.getByRole('img', { name: 'Préstamos por estado: vigentes, vencidos y cancelados' }),
    ).toBeVisible();
    const statusItems = statusSection(page).locator('ul li');
    await expect(statusItems).toHaveCount(3);
    await expect(statusItems.nth(0)).toContainText('Vigentes');
    await expect(statusItems.nth(0)).toContainText('6');
    await expect(statusItems.nth(1)).toContainText('Vencidos');
    await expect(statusItems.nth(1)).toContainText('3');
    await expect(statusItems.nth(2)).toContainText('Cancelados');
    await expect(statusItems.nth(2)).toContainText('2');

    await expect(
      page.getByRole('img', { name: 'Importe recuperado frente al saldo pendiente' }),
    ).toBeVisible();
    await expect(recoveredSection(page)).toContainText('S/ 1,860.00');
    await expect(recoveredSection(page)).toContainText('S/ 19,099.38');
  });

  test('CP-74 filtra por rango de fechas de desembolso', async ({ page }) => {
    await gotoDashboard(page);

    await pickDate(page, '#reports-from', -3);
    await pickDate(page, '#reports-to', -1);

    await expect(card(page, 'Total prestado')).toContainText('S/ 1,350.00');
    await expect(card(page, 'Intereses generados')).toContainText('S/ 135.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 1,485.00');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('3');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('0');
  });

  test('CP-75 filtra por persona', async ({ page }) => {
    await gotoDashboard(page);

    await pickOption(page, '#reports-person', /Torres, QA Ana/);

    await expect(card(page, 'Total prestado')).toContainText('S/ 6,200.50');
    await expect(card(page, 'Total recuperado')).toContainText('S/ 960.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 5,890.50');
  });

  test('CP-76 filtra por estado financiero', async ({ page }) => {
    await gotoDashboard(page);

    await pickOption(page, '#reports-status', 'Vencidos');

    await expect(card(page, 'Total prestado')).toContainText('S/ 12,500.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 13,625.00');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('0');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('3');
    await expect(statusSection(page).locator('ul li').nth(2)).toContainText('0');
  });

  test('CP-77 combina persona y estado sin duplicar', async ({ page }) => {
    await gotoDashboard(page);

    await pickOption(page, '#reports-person', /Torres, QA Ana/);
    await pickOption(page, '#reports-status', 'Vigentes');

    await expect(card(page, 'Total prestado')).toContainText('S/ 3,400.50');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 3,590.50');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('4');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('0');
    await expect(statusSection(page).locator('ul li').nth(2)).toContainText('0');
  });

  test('CP-78 limpia los filtros y conserva la moneda', async ({ page }) => {
    await gotoReports(page);

    await pickOption(page, '#reports-person', /Torres, QA Ana/);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 6 de 6');

    await pickOption(page, '#reports-status', 'Vencidos');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 1 de 1');

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();

    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 11');
    await expect(filterForm(page)).toContainText('PEN');
    await expect(filterForm(page)).toContainText('Todas');
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeDisabled();
  });

  test('CP-79 muestra la tabla de reportes con formato y paginación', async ({ page }) => {
    await gotoReports(page);

    const head = page.locator('table thead');
    for (const column of [
      'Persona',
      'Monto',
      'Interés',
      'Total a pagar',
      'Pagado',
      'Saldo',
      'Estado',
      'Desembolso',
      'Fecha límite',
    ]) {
      await expect(head).toContainText(column);
    }

    const firstRow = page.locator('table tbody tr').first();
    await expect(firstRow).toContainText('Torres, QA Ana');
    await expect(firstRow).toContainText('S/ 600.00');
    await expect(firstRow).toContainText('S/ 60.00');
    await expect(firstRow).toContainText('S/ 660.00');
    await expect(firstRow).toContainText('Vigente');
    await expect(firstRow).toContainText(/\d{1,2} [a-z]{3}\. \d{4}/);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 11');

    await page.getByRole('button', { name: 'Página siguiente' }).click();

    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 11 a 11 de 11');
    const lastRow = page.locator('table tbody tr').first();
    await expect(lastRow).toContainText('Ramos, QA Luis');
    await expect(lastRow).toContainText('S/ 900.00');
    await expect(lastRow).toContainText('Cancelado');
  });

  test('CP-81 cubre carga, vacío, error y reintento', async ({ page }) => {
    await page.route(RPC_SUMMARY, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto('/dashboard');

    await expect(page.locator('.p-skeleton').first()).toBeVisible();
    await expect(cards(page)).toHaveCount(5, { timeout: 15_000 });
    await page.unroute(RPC_SUMMARY);

    await pickDate(page, '#reports-from', -2);
    await pickDate(page, '#reports-to', -2);
    await expect(page.getByText('No hay préstamos con esos filtros.')).toBeVisible();

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(cards(page)).toHaveCount(5);

    await page.route(RPC_SUMMARY, (route) => route.abort('failed'));
    await page.reload();
    await expect(
      page.getByText('No se pudieron cargar los reportes. Inténtalo de nuevo.'),
    ).toBeVisible();

    await page.unroute(RPC_SUMMARY);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(cards(page)).toHaveCount(5);
  });

  test('CP-82 expone los gráficos y navega con teclado', async ({ page }) => {
    await gotoDashboard(page);

    await expect(
      page.getByRole('img', { name: 'Préstamos por estado: vigentes, vencidos y cancelados' }),
    ).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'Importe recuperado frente al saldo pendiente' }),
    ).toBeVisible();
    await expect(page.locator('ul[aria-label="Resumen de préstamos por estado"]')).toContainText(
      'Vigentes',
    );
    await expect(page.locator('ul[aria-label="Resumen de recuperado y pendiente"]')).toContainText(
      'S/ 1,860.00',
    );

    await page.locator('#reports-currency').focus();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('reports-currency');

    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('reports-from');
    await expect(
      page.locator('p-datepicker').filter({ has: page.locator('#reports-from') }),
    ).toHaveClass(/p-focus/);
  });

  test('CP-83 no desborda en móvil y mantiene los filtros usables', async ({ page }) => {
    await gotoDashboard(page);
    await page.setViewportSize({ width: 375, height: 812 });

    const dashboardLayout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      page: document.documentElement.scrollWidth,
    }));
    expect(dashboardLayout.page).toBeLessThanOrEqual(dashboardLayout.viewport);

    await expect(filterForm(page)).toBeVisible();
    await expect(page.locator('#reports-currency')).toBeVisible();
    await expect(page.locator('#reports-status')).toBeVisible();

    const cardPositions = await cards(page).evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().x),
    );
    expect(Math.abs(cardPositions[0] - cardPositions[1])).toBeLessThan(1);

    await page.goto('/reports');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 11');

    const reportLayout = await page.evaluate(() => {
      const scroller = document.querySelector('.p-datatable-table-container') as HTMLElement | null;
      return {
        viewport: window.innerWidth,
        page: document.documentElement.scrollWidth,
        tableClient: scroller?.clientWidth ?? 0,
        tableScroll: scroller?.scrollWidth ?? 0,
      };
    });
    expect(reportLayout.page).toBeLessThanOrEqual(reportLayout.viewport);
    expect(reportLayout.tableScroll).toBeGreaterThan(reportLayout.tableClient);

    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('CP-85 solo ofrece las monedas con datos', async ({ page }) => {
    await gotoDashboard(page);

    const currency = page.locator('p-select').filter({ has: page.locator('#reports-currency') });
    await expect(currency).toContainText('PEN');
    await expect(currency).toContainText('Sol peruano');

    await page.locator('#reports-currency').click();
    const options = page.getByRole('option');
    await expect(options).toHaveCount(1);
    await expect(options.first()).toContainText('PEN');
    await expect(options.first()).toContainText('Sol peruano');
    await page.keyboard.press('Escape');
  });
});
