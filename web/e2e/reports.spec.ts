import { expect, test, type Page } from '@playwright/test';
import {
  gotoDashboard,
  gotoReports,
  multiChips,
  multiPlaceholder,
  pickDate,
  removeMultiOption,
  selectMultiOptions,
} from './support';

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

function beneficiarySection(page: Page) {
  return page.locator('section[aria-labelledby="beneficiaries-title"]');
}

function portfolioSection(page: Page) {
  return page.locator('section[aria-labelledby="portfolio-title"]');
}

test.describe('Reportes y dashboard (CP-71 a CP-85)', () => {
  test('CP-71 muestra las ocho tarjetas de la cartera', async ({ page }) => {
    await gotoDashboard(page);

    await expect(page.getByText('Resumen de la cartera en PEN.')).toBeVisible();
    await expect(cards(page)).toHaveCount(8);
    await expect(card(page, 'Total prestado')).toContainText('S/ 22,285.06');
    await expect(card(page, 'Total recuperado')).toContainText('S/ 3,873.33');
    await expect(card(page, 'Intereses generados')).toContainText('S/ 3,882.65');
    await expect(card(page, 'Intereses recuperados')).toContainText('S/ 973.33');
    await expect(card(page, 'Interés por cobrar')).toContainText('S/ 3,121.32');
    await expect(card(page, 'Interés prepagado')).toContainText('S/ 212.00');
    await expect(card(page, 'Cobros por vencer')).toContainText('0');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 22,506.38');
  });

  test('CP-72 y CP-73 muestran estados y recuperado frente a pendiente', async ({ page }) => {
    await gotoDashboard(page);

    await expect(
      page.getByRole('img', { name: 'Préstamos por estado: vigentes, vencidos y cancelados' }),
    ).toBeVisible();
    const statusItems = statusSection(page).locator('ul li');
    await expect(statusItems).toHaveCount(3);
    await expect(statusItems.nth(0)).toContainText('Vigentes');
    await expect(statusItems.nth(0)).toContainText('8');
    await expect(statusItems.nth(1)).toContainText('Vencidos');
    await expect(statusItems.nth(1)).toContainText('3');
    await expect(statusItems.nth(2)).toContainText('Cancelados');
    await expect(statusItems.nth(2)).toContainText('3');

    await expect(
      page.getByRole('img', { name: 'Importe recuperado frente al saldo pendiente' }),
    ).toBeVisible();
    await expect(recoveredSection(page)).toContainText('S/ 3,873.33');
    await expect(recoveredSection(page)).toContainText('S/ 22,506.38');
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

    await selectMultiOptions(page, '#reports-person', [/Torres, QA Ana/]);

    await expect(card(page, 'Total prestado')).toContainText('S/ 7,200.50');
    await expect(card(page, 'Total recuperado')).toContainText('S/ 1,640.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 7,472.50');
  });

  test('CP-76 filtra por estado financiero', async ({ page }) => {
    await gotoDashboard(page);

    await selectMultiOptions(page, '#reports-status', ['Vencidos']);

    await expect(card(page, 'Total prestado')).toContainText('S/ 12,500.00');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 15,050.00');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('0');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('3');
    await expect(statusSection(page).locator('ul li').nth(2)).toContainText('0');
  });

  test('CP-77 combina persona y estado sin duplicar', async ({ page }) => {
    await gotoDashboard(page);

    await selectMultiOptions(page, '#reports-person', [/Torres, QA Ana/]);
    await selectMultiOptions(page, '#reports-status', ['Vigentes']);

    await expect(card(page, 'Total prestado')).toContainText('S/ 4,400.50');
    await expect(card(page, 'Saldo pendiente')).toContainText('S/ 4,572.50');
    await expect(statusSection(page).locator('ul li').nth(0)).toContainText('5');
    await expect(statusSection(page).locator('ul li').nth(1)).toContainText('0');
    await expect(statusSection(page).locator('ul li').nth(2)).toContainText('0');
  });

  test('CP-78 limpia los filtros y conserva la moneda', async ({ page }) => {
    await gotoReports(page);

    await selectMultiOptions(page, '#reports-person', [/Torres, QA Ana/]);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 7 de 7');

    await selectMultiOptions(page, '#reports-status', ['Vencidos']);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 1 de 1');

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();

    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 14');
    await expect(filterForm(page)).toContainText('PEN');
    await expect(multiPlaceholder(page, '#reports-person')).toHaveText('Todas');
    await expect(multiPlaceholder(page, '#reports-status')).toHaveText('Todos');
    await expect(multiChips(page, '#reports-person')).toHaveCount(0);
    await expect(multiChips(page, '#reports-status')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeDisabled();
  });

  test('CP-79 muestra la tabla de reportes con formato y paginación', async ({ page }) => {
    await gotoReports(page);

    const head = page.locator('table thead').first();
    for (const column of [
      'Persona',
      'Monto',
      'Interés acumulado',
      'Interés pendiente',
      'Interés prepagado',
      'Total a pagar',
      'Pagado',
      'Saldo',
      'Estado',
      'Desembolso',
      'Próximo cierre',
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
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 14');

    await page
      .locator('.p-paginator')
      .first()
      .getByRole('button', { name: 'Página siguiente' })
      .click();

    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 11 a 14 de 14');
    const paidRow = page
      .locator('table')
      .first()
      .locator('tbody tr')
      .filter({ hasText: 'Ramos, QA Luis' })
      .filter({ hasText: 'Cancelado' });
    await expect(paidRow).toHaveCount(1);
    await expect(paidRow).toContainText('S/ 900.00');
  });

  test('CP-81 cubre carga, vacío, error y reintento', async ({ page }) => {
    await page.route(RPC_SUMMARY, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto('/dashboard');

    await expect(page.locator('.p-skeleton').first()).toBeVisible();
    await expect(cards(page)).toHaveCount(8, { timeout: 15_000 });
    await page.unroute(RPC_SUMMARY);

    await pickDate(page, '#reports-from', -2);
    await pickDate(page, '#reports-to', -2);
    await expect(page.getByText('No hay préstamos con esos filtros.')).toBeVisible();

    await filterForm(page).getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(cards(page)).toHaveCount(8);

    await page.route(RPC_SUMMARY, (route) => route.abort('failed'));
    await page.reload();
    await expect(
      page.getByText('No se pudieron cargar los reportes. Inténtalo de nuevo.'),
    ).toBeVisible();

    await page.unroute(RPC_SUMMARY);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(cards(page)).toHaveCount(8);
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
      'S/ 3,873.33',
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
    await expect(multiPlaceholder(page, '#reports-status')).toBeVisible();

    const cardPositions = await cards(page).evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().x),
    );
    expect(Math.abs(cardPositions[0] - cardPositions[1])).toBeLessThan(1);

    await page.goto('/reports');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 14');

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

  test('CP-84 muestra el reporte y la cartera por beneficiario', async ({ page }) => {
    await gotoReports(page);

    const section = beneficiarySection(page);
    await expect(section).toBeVisible();
    await expect(section.locator('.p-paginator')).toContainText('Mostrando 1 a 10 de 15');
    await expect(section.locator('tbody tr')).toHaveCount(10);

    await selectMultiOptions(page, '#reports-beneficiary', [/Torres, QA Ana/]);
    await expect(section.locator('.p-paginator')).toContainText('Mostrando 1 a 1 de 1');
    await expect(section.locator('tbody tr')).toHaveCount(1);
    // El préstamo 003 es de Luis pero Ana aporta la mitad del capital (RN-44).
    const sharedLoan = section.locator('tbody tr').filter({ hasText: 'S/ 694.44' });
    await expect(sharedLoan).toHaveCount(1);
    await expect(sharedLoan).toContainText('Ramos, QA Luis');
    await expect(sharedLoan).toContainText('50 %');

    await gotoDashboard(page);
    await expect(multiPlaceholder(page, '#reports-beneficiary')).toBeVisible();
    await expect(multiPlaceholder(page, '#reports-beneficiary')).toHaveText('Todos');
    await expect(portfolioSection(page)).toBeVisible();
    await expect(portfolioSection(page).locator('tbody tr')).toHaveCount(5);
    await expect(portfolioSection(page)).toContainText('Prestamista');
    await expect(portfolioSection(page)).toContainText('Ramos, QA Luis');
    await expect(portfolioSection(page)).toContainText('Torres, QA Ana');
  });

  test('CP-103 marca al prestamista como aportante implícito', async ({ page }) => {
    await gotoReports(page);

    const section = beneficiarySection(page);
    await selectMultiOptions(page, '#reports-beneficiary', [/^Prestamista$/]);

    // Sin reparto explícito, el capital lo aporta el prestamista (RN-45 v3).
    const implicitRow = section.locator('tbody tr').filter({ hasText: 'Aporte propio' }).first();
    await expect(implicitRow).toBeVisible();
    await expect(implicitRow).toContainText('Prestamista');
    await expect(section).not.toContainText('Deudor');
  });

  test('CP-109 filtra por prestamista y excluye los aportantes explícitos', async ({ page }) => {
    await gotoReports(page);

    const section = beneficiarySection(page);
    await selectMultiOptions(page, '#reports-beneficiary', [/^Prestamista$/]);
    await expect(section.locator('.p-paginator')).toContainText('Mostrando 1 a 10 de 13');
    await expect(section.locator('tbody tr')).toHaveCount(10);
    await expect(section.locator('tbody tr').filter({ hasText: 'S/ 694.44' })).toHaveCount(0);

    await removeMultiOption(page, '#reports-beneficiary', /^Prestamista$/);
    await selectMultiOptions(page, '#reports-beneficiary', [/Torres, QA Ana/]);
    await expect(section.locator('.p-paginator')).toContainText('Mostrando 1 a 1 de 1');
    await expect(section.locator('tbody tr')).toHaveCount(1);
    await expect(section.locator('tbody tr').first()).not.toContainText('Aporte propio');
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
