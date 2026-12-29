import { expect, test, type Page } from '@playwright/test';
import {
  detailDialog,
  gotoLoans,
  limaDate,
  openFirstDetail,
  paymentDialog,
  pickDate,
  pickOption,
  removeMultiOption,
  selectMultiOptions,
  toast,
  voidPaymentDialog,
} from './support';

const MOVEMENTS = '**/rest/v1/v_loan_movements**';

function paymentPosts(page: Page): string[] {
  const posts: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (
      request.method() === 'POST' &&
      (url.includes('/rest/v1/rpc/register_payment') || url.includes('/rest/v1/payments'))
    ) {
      posts.push(url);
    }
  });

  return posts;
}

test.describe('Pagos (CP-63 a CP-68)', () => {
  test('CP-63 valida el registro sin enviar peticiones', async ({ page }) => {
    const posts = paymentPosts(page);
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await detail.getByRole('button', { name: 'Registrar pago' }).click();
    const form = paymentDialog(page);
    await expect(form).toBeVisible();

    // La fecha se puede cambiar pulsando el campo aunque el input sea de solo lectura.
    const datePanel = page
      .locator('.p-datepicker-panel:visible')
      .filter({ has: page.locator('span[data-date]') })
      .first();
    const yesterday = limaDate(-1);
    const yesterdayDay = datePanel.locator(
      `span.p-datepicker-day:not(.p-disabled)[data-date="${yesterday.year}-${yesterday.month - 1}-${yesterday.day}"]`,
    );
    await page.locator('#payment_date').click();
    await expect(datePanel).toBeVisible();
    // El calendario se monta en body para no ensanchar ni desplazar el modal.
    await expect(page.locator('.p-dialog .p-datepicker-panel')).toHaveCount(0);
    expect(
      await form
        .locator('.p-dialog-content')
        .evaluate((element) => element.scrollWidth > element.clientWidth),
    ).toBe(false);
    await expect(yesterdayDay).toHaveCount(1);
    await page.waitForTimeout(250);
    await yesterdayDay.evaluate((element) => (element as HTMLElement).click());
    await expect(datePanel).toBeHidden();
    const pad = (value: number) => String(value).padStart(2, '0');
    await expect(page.locator('#payment_date')).toHaveValue(
      `${pad(yesterday.day)}/${pad(yesterday.month)}/${yesterday.year}`,
    );

    await form.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(form).toContainText('El tipo de pago es obligatorio.');
    await expect(form).toContainText('El monto es obligatorio.');
    expect(posts).toHaveLength(0);

    await page.locator('#payment_amount').fill('0');
    await page.locator('#payment_amount').blur();
    await expect(form).toContainText('El monto debe ser mayor que 0.');
    expect(posts).toHaveLength(0);

    await pickDate(page, '#payment_date', 0);
    await expect(form.getByText('Interés pendiente', { exact: true })).toBeVisible();

    // RN-38 v2: no se permiten pagos con fecha futura.
    const datepicker = page.locator('p-datepicker').filter({ has: page.locator('#payment_date') });
    await datepicker.getByRole('button', { name: 'Elegir fecha' }).click();
    const panel = page
      .locator('.p-datepicker-panel:visible')
      .filter({ has: page.locator('span[data-date]') })
      .first();
    const tomorrow = limaDate(1);
    const tomorrowDay = panel.locator(
      `span.p-datepicker-day[data-date="${tomorrow.year}-${tomorrow.month - 1}-${tomorrow.day}"]`,
    );
    await expect(tomorrowDay).toHaveClass(/p-disabled/);
    await page.keyboard.press('Escape');
    expect(posts).toHaveLength(0);

    await form.getByRole('button', { name: 'Cancelar' }).click();
    await expect(form).toBeHidden();
    await expect(detail).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });

  test('CP-64 registra un pago y refresca el saldo y el historial', async ({ page }) => {
    const posts = paymentPosts(page);
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await expect(detail).toContainText('S/ 660.00');
    await detail.getByRole('button', { name: 'Registrar pago' }).click();

    const form = paymentDialog(page);
    await expect(form).toBeVisible();
    await expect(form).toContainText('S/ 660.00');

    await page.locator('#payment_amount').fill('60');
    await pickOption(page, '#payment_type', 'Capital');
    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('S/ 594.20');
    await expect(detail).toContainText('Vigente');
    await expect(detail).toContainText('—');
    expect(posts.length).toBe(1);

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-65 anula el pago con motivo y restaura el saldo', async ({ page }) => {
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await expect(detail).toContainText('S/ 594.20');
    await detail.getByRole('button', { name: 'Anular pago' }).click();

    const form = voidPaymentDialog(page);
    await expect(form).toBeVisible();
    await expect(form).toContainText('El pago se conservará en el historial');
    await form.getByRole('button', { name: 'Anular pago' }).click();
    await expect(form).toContainText('El motivo es obligatorio.');

    await page.locator('#void_payment_reason').fill('QA · Registrado por error');
    await form.getByRole('button', { name: 'Anular pago' }).click();

    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('S/ 660.00');
    await expect(detail).toContainText('Anulación de pago');
    await expect(detail).toContainText('QA · Registrado por error');
    await expect(detail).toContainText('Anulado');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-66 muestra formatos y estados del pago anulado del dataset', async ({ page }) => {
    await gotoLoans(page);
    // El listado no muestra descripciones: se identifica el préstamo por persona y total.
    const row = page
      .locator('table tbody tr')
      .filter({ hasText: 'Torres, QA Ana' })
      .filter({ hasText: 'S/ 1,200.00' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const detail = detailDialog(page);
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('S/ 1,200.00');
    await expect(detail).toContainText('S/ 100.00');
    await expect(detail).toContainText('Anulación de pago');
    await expect(detail).toContainText('QA · Pago anulado');
    await expect(detail).toContainText('QA · Pago registrado por error');
    await expect(detail).toContainText(/Fecha de desembolso\s*\d{1,2} [a-z]{3}\. \d{4}/);
    await expect(detail.getByRole('button', { name: 'Anular pago' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });

  test('CP-67 muestra esqueleto, error y reintento del historial', async ({ page }) => {
    await page.route(MOVEMENTS, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await expect(detail.locator('.p-skeleton').first()).toBeVisible();
    await expect(detail.locator('ul li').first()).toBeVisible({ timeout: 15_000 });
    await page.unroute(MOVEMENTS);
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();

    await page.route(MOVEMENTS, (route) => route.abort('failed'));
    await page.goto('/loans');
    await expect(page.locator('table tbody tr')).toHaveCount(10);
    const failedDetail = await openFirstDetail(page);
    await expect(failedDetail).toContainText('No se pudo cargar el historial de movimientos.');

    await page.unroute(MOVEMENTS);
    await failedDetail.getByRole('button', { name: 'Reintentar' }).click();
    await expect(failedDetail.locator('ul li').first()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(failedDetail).toBeHidden();
  });

  test('CP-68 navega con teclado y no desborda en móvil', async ({ page }) => {
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    const register = detail.getByRole('button', { name: 'Registrar pago' });
    await register.focus();
    await page.keyboard.press('Enter');

    const form = paymentDialog(page);
    await expect(form).toBeVisible();
    await expect(form).not.toContainText('El monto es obligatorio.');
    // El diálogo enfoca automáticamente el primer control: el tipo de pago.
    await expect(page.locator('#payment_type')).toBeFocused();

    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('payment_amount');

    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('payment_date');

    // Se vuelve a enfocar la fecha para no depender del orden interno del
    // calendario (entrada, botón y posibles elementos del panel).
    await page.locator('#payment_date').focus();
    for (let step = 0; step < 4; step++) {
      if ((await page.evaluate(() => document.activeElement?.id)) === 'payment_notes') {
        break;
      }
      await page.keyboard.press('Tab');
    }
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('payment_notes');

    await page.setViewportSize({ width: 375, height: 812 });
    const layout = await page.evaluate(() => {
      const dialog = document.querySelector('.p-dialog') as HTMLElement | null;
      const rect = dialog?.getBoundingClientRect();

      return {
        viewport: window.innerWidth,
        page: document.documentElement.scrollWidth,
        dialogLeft: rect?.left ?? -1,
        dialogRight: rect?.right ?? Number.MAX_SAFE_INTEGER,
      };
    });
    expect(layout.page).toBeLessThanOrEqual(layout.viewport);
    expect(layout.dialogLeft).toBeGreaterThanOrEqual(0);
    expect(layout.dialogRight).toBeLessThanOrEqual(layout.viewport);

    await page.keyboard.press('Escape');
    if (await form.isVisible().catch(() => false)) {
      // El primer Escape puede cerrar el calendario del selector de fecha.
      await page.keyboard.press('Escape');
    }
    await expect(form).toBeHidden();
    await expect(detail).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('CP-104 registra un pago de interés sin amortizar capital', async ({ page }) => {
    const posts = paymentPosts(page);
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await expect(detail).toContainText('S/ 660.00');
    await detail.getByRole('button', { name: 'Registrar pago' }).click();

    const form = paymentDialog(page);
    await pickOption(page, '#payment_type', 'Interés');
    await expect(form).toContainText(
      'Interés pendiente: S/ 60.00. Puedes adelantar cualquier monto: el exceso queda prepagado.',
    );

    await page.locator('#payment_amount').fill('2');
    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('S/ 658.00');
    expect(posts.length).toBe(1);

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidForm = voidPaymentDialog(page);
    await page.locator('#void_payment_reason').fill('QA · Interés de prueba');
    await voidForm.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(detail).toContainText('S/ 660.00');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-105 registra un pago de capital y reduce el saldo', async ({ page }) => {
    const posts = paymentPosts(page);
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await expect(detail).toContainText('S/ 660.00');
    await detail.getByRole('button', { name: 'Registrar pago' }).click();

    const form = paymentDialog(page);
    await pickOption(page, '#payment_type', 'Capital');
    await expect(form).toContainText('Disponible: S/ 600.00');

    await page.locator('#payment_amount').fill('5');
    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(detail).toContainText('S/ 654.52');
    expect(posts.length).toBe(1);

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidForm = voidPaymentDialog(page);
    await page.locator('#void_payment_reason').fill('QA · Capital de prueba');
    await voidForm.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(detail).toContainText('S/ 660.00');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-106 permite adelantar interés y deja el excedente prepagado', async ({ page }) => {
    const posts = paymentPosts(page);
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    await detail.getByRole('button', { name: 'Registrar pago' }).click();
    const form = paymentDialog(page);

    await pickOption(page, '#payment_type', 'Interés');
    await expect(form).toContainText(
      'Puedes adelantar cualquier monto: el exceso queda prepagado.',
    );
    await page.locator('#payment_amount').fill('100');
    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('Interés prepagado');
    await expect(detail).toContainText('S/ 40.00');
    await expect(detail).toContainText('S/ 600.00');
    expect(posts).toHaveLength(1);

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidForm = voidPaymentDialog(page);
    await page.locator('#void_payment_reason').fill('QA · Prepago de prueba');
    await voidForm.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(detail).toContainText('S/ 660.00');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-107 el historial muestra el tipo de cada pago', async ({ page }) => {
    await gotoLoans(page);
    const detail = await openFirstDetail(page);

    const history = detail.locator('ul.divide-y');
    await expect(history.locator('p-tag').filter({ hasText: 'Interés' }).first()).toBeVisible();
    await expect(history.locator('p-tag').filter({ hasText: 'Capital' }).first()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });

  test('CP-110 registra y anula la devolución del interés prepagado', async ({ page }) => {
    await gotoLoans(page);
    await page.locator('#loans-search').fill('Ana');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 8 de 8');
    const row = page.locator('table tbody tr').filter({ hasText: 'S/ 1,328.00' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const detail = detailDialog(page);
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Interés prepagado');
    await expect(detail).toContainText('S/ 112.00');

    await detail.getByRole('button', { name: 'Devolver prepagado' }).click();
    const refundDialog = page.getByRole('dialog').filter({ has: page.locator('#refund_amount') });
    await expect(refundDialog).toBeVisible();
    await expect(refundDialog).toContainText('S/ 112.00');

    const refundPanel = page
      .locator('.p-datepicker-panel:visible')
      .filter({ has: page.locator('span[data-date]') })
      .first();
    await page.locator('#refund_date').click();
    await expect(refundPanel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(refundPanel).toBeHidden();

    await page.locator('#refund_amount').fill('12');
    await page.locator('#refund_reason').fill('QA · Devolución de prueba');
    await refundDialog.getByRole('button', { name: 'Devolver' }).click();

    await expect(toast(page, 'Devolución registrada')).toBeVisible();
    await expect(refundDialog).toBeHidden();
    await expect(detail).toContainText('S/ 100.00');
    await expect(detail).toContainText('Devolución de interés prepagado');
    await expect(detail).toContainText('S/ 12.00');

    await detail.getByRole('button', { name: 'Anular devolución' }).click();
    const voidRefundDialog = page
      .getByRole('dialog')
      .filter({ has: page.locator('#void_refund_reason') });
    await expect(voidRefundDialog).toBeVisible();
    await page.locator('#void_refund_reason').fill('QA · Devolución anulada');
    await voidRefundDialog.getByRole('button', { name: 'Anular devolución' }).click();

    await expect(toast(page, 'Devolución anulada')).toBeVisible();
    await expect(voidRefundDialog).toBeHidden();
    await expect(detail).toContainText('S/ 112.00');
    await expect(detail).toContainText('Anulación de devolución');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-111 no ofrece devolver prepagado mientras haya capital pendiente', async ({ page }) => {
    await gotoLoans(page);
    const row = page
      .locator('table tbody tr')
      .filter({ hasText: 'Ramos, QA Luis' })
      .filter({ hasText: 'S/ 1,200.00' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const detail = detailDialog(page);
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Interés prepagado');
    await expect(detail).toContainText('S/ 100.00');
    await expect(detail.getByRole('button', { name: 'Devolver prepagado' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });

  test('CP-112 valida la devolución sin monto, sin motivo y por encima del prepagado', async ({
    page,
  }) => {
    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('register_interest_refund')) {
        posts.push(request.url());
      }
    });

    await gotoLoans(page);
    await page.locator('#loans-search').fill('Ana');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 8 de 8');
    const row = page.locator('table tbody tr').filter({ hasText: 'S/ 1,328.00' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();

    const detail = detailDialog(page);
    await detail.getByRole('button', { name: 'Devolver prepagado' }).click();
    const dialog = page.getByRole('dialog').filter({ has: page.locator('#refund_amount') });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Devolver' }).click();
    await expect(dialog).toContainText('El monto es obligatorio.');
    await expect(dialog).toContainText('El motivo es obligatorio.');

    await page.locator('#refund_amount').fill('200');
    await page.locator('#refund_amount').blur();
    await expect(dialog).toContainText('El monto no puede superar el interés prepagado.');
    expect(posts).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });
});

test.describe('Pago rápido de interés (CP-125, CP-126 y CP-131)', () => {
  test('CP-125 paga el interés pendiente del primer periodo con «Registrar pago» precargado', async ({
    page,
  }) => {
    const requests: Array<{ body: Record<string, unknown> }> = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rest/v1/rpc/register_payment')) {
        requests.push({ body: request.postDataJSON() as Record<string, unknown> });
      }
    });
    const today = limaDate(0);
    const pad = (value: number) => String(value).padStart(2, '0');
    const todayIso = `${today.year}-${pad(today.month)}-${pad(today.day)}`;

    await gotoLoans(page);
    const detail = await openFirstDetail(page);
    await expect(detail).toContainText('S/ 660.00');

    const periods = detail.locator('table').filter({ hasText: 'Acción' });
    await expect(periods.locator('tbody tr')).toHaveCount(1);
    const firstRow = periods.locator('tbody tr').first();
    await expect(firstRow).toContainText('S/ 60.00');
    await expect(firstRow).toContainText('Pendiente');

    // El detalle ampliado no debe tener scroll horizontal en escritorio (1280 px).
    await expect(detail.locator('.p-skeleton')).toHaveCount(0);
    const hasHorizontalScroll = await detail.evaluate((dialog) =>
      Array.from(dialog.querySelectorAll('.app-table-scroll')).some(
        (container) => container.scrollWidth > container.clientWidth + 1,
      ),
    );
    expect(hasHorizontalScroll).toBe(false);

    const quickButton = firstRow.getByRole('button', {
      name: /^Pagar interés del periodo del .+ al .+$/,
    });
    await expect(quickButton).toHaveCount(1);
    await quickButton.click();

    const form = paymentDialog(page);
    await expect(form).toBeVisible();
    await expect(form.locator('p-select')).toContainText('Interés');
    await expect(form.locator('p-select')).not.toHaveClass(/p-disabled/);
    expect(Number(await page.locator('#payment_amount').inputValue())).toBe(60);
    await expect(page.locator('#payment_date')).toHaveValue(
      `${pad(today.day)}/${pad(today.month)}/${today.year}`,
    );
    await expect(page.locator('#payment_notes')).toHaveValue('Pago de interés del periodo 1');
    expect(requests).toHaveLength(0);

    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(toast(page, 'El pago se registró correctamente.')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('S/ 600.00');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body['p_amount']).toBe(60);
    expect(requests[0]?.body['p_payment_date']).toBe(todayIso);
    expect(requests[0]?.body['p_notes']).toBe('Pago de interés del periodo 1');
    expect(typeof requests[0]?.body['p_payment_type_id']).toBe('string');
    expect(typeof requests[0]?.body['p_loan_id']).toBe('string');

    await expect(periods.locator('tbody tr').first()).toContainText('Pagado');
    await expect(
      detail.getByRole('button', { name: /^Pagar interés del periodo del / }),
    ).toHaveCount(0);
    const history = detail.locator('ul.divide-y > li');
    await expect(history.first()).toContainText('Pago');
    await expect(history.first()).toContainText('Interés');
    await expect(history.first()).toContainText('Pago de interés del periodo 1');

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidDialog = voidPaymentDialog(page);
    await expect(voidDialog).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Pago rápido revertido');
    await voidDialog.getByRole('button', { name: 'Anular pago' }).click();

    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(voidDialog).toBeHidden();
    await expect(detail).toContainText('S/ 660.00');
    await expect(periods.locator('tbody tr').first()).toContainText('Pendiente');
    await expect(
      periods
        .locator('tbody tr')
        .first()
        .getByRole('button', { name: /^Pagar interés del periodo del / }),
    ).toHaveCount(1);

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });

  test('CP-126 cancela el pago rápido sin peticiones y oculta la acción cuando no aplica', async ({
    page,
  }) => {
    const posts = paymentPosts(page);

    await gotoLoans(page);
    await page.locator('#loans-search').fill('Luis');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 7 de 7');
    const overdueRow = page
      .locator('table tbody tr')
      .filter({ hasText: 'Ramos, QA Luis' })
      .filter({ hasText: 'S/ 10,000.00' });
    await expect(overdueRow).toHaveCount(1);
    await overdueRow.getByRole('button').first().click();

    const detail = detailDialog(page);
    await expect(detail).toBeVisible();
    const periods = detail.locator('table').filter({ hasText: 'Acción' });
    await expect(periods.locator('tbody tr')).not.toHaveCount(0);
    await expect(periods.locator('tbody tr').nth(1)).toBeVisible();

    // Prestamo vencido con dos periodos iniciados: solo la primera fila ofrece la accion.
    const firstPeriod = periods.locator('tbody tr').first();
    const quickButton = firstPeriod.getByRole('button', {
      name: /^Pagar interés del periodo del .+ al .+$/,
    });
    await expect(quickButton).toHaveCount(1);
    await expect(periods.getByRole('button', { name: /Pagar interés/ })).toHaveCount(1);

    await quickButton.click();
    const dialog = paymentDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('p-select')).toContainText('Interés');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await expect(detail).toBeVisible();
    expect(posts).toHaveLength(0);

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();

    // Prestamo anulado: sin accion de pago rapido.
    await page.locator('#loans-search').fill('');
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 10 de 16');
    await selectMultiOptions(page, '#loans-status', ['Anulados']);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 2 de 2');
    await page.locator('table tbody tr').first().getByRole('button').first().click();

    const voidedDetail = detailDialog(page);
    await expect(voidedDetail).toBeVisible();
    await expect(voidedDetail).toContainText('Anulado');
    await expect(
      voidedDetail.getByRole('button', { name: /^Pagar interés del periodo del / }),
    ).toHaveCount(0);
    await voidedDetail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(voidedDetail).toBeHidden();

    // Prestamo sin interes pendiente: sin accion de pago rapido.
    await removeMultiOption(page, '#loans-status', /^Anulados$/);
    await selectMultiOptions(page, '#loans-status', ['Cancelados']);
    await expect(page.locator('.p-paginator').first()).toContainText('Mostrando 1 a 3 de 3');
    const paidRow = page
      .locator('table tbody tr')
      .filter({ hasText: 'Torres, QA Ana' })
      .filter({ hasText: 'S/ 800.00' });
    await expect(paidRow).toHaveCount(1);
    await paidRow.getByRole('button').first().click();

    const paidDetail = detailDialog(page);
    await expect(paidDetail).toBeVisible();
    await expect(paidDetail).toContainText('Cancelado');
    const paidPeriods = paidDetail.locator('table').filter({ hasText: 'Acción' });
    await expect(paidPeriods.locator('tbody tr')).not.toHaveCount(0);
    await expect(paidPeriods.getByRole('button', { name: /Pagar interés/ })).toHaveCount(0);

    await paidDetail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(paidDetail).toBeHidden();
  });

  test('CP-131 registra un pago parcial con fecha editada y precarga el nuevo pendiente', async ({
    page,
  }) => {
    const requests: Array<{ body: Record<string, unknown> }> = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/rest/v1/rpc/register_payment')) {
        requests.push({ body: request.postDataJSON() as Record<string, unknown> });
      }
    });
    const yesterday = limaDate(-1);
    const pad = (value: number) => String(value).padStart(2, '0');
    const yesterdayIso = `${yesterday.year}-${pad(yesterday.month)}-${pad(yesterday.day)}`;

    await gotoLoans(page);
    const detail = await openFirstDetail(page);
    await expect(detail).toContainText('S/ 660.00');
    const periods = detail.locator('table').filter({ hasText: 'Acción' });
    const firstRow = periods.locator('tbody tr').first();
    await expect(firstRow).toContainText('S/ 60.00');
    await expect(firstRow).toContainText('Pendiente');

    await firstRow
      .getByRole('button', { name: /^Pagar interés del periodo del .+ al .+$/ })
      .click();
    const form = paymentDialog(page);
    await expect(form).toBeVisible();
    await expect(form.locator('p-select')).toContainText('Interés');

    await page.locator('#payment_amount').fill('25');
    await pickDate(page, '#payment_date', -1);
    await form.getByRole('button', { name: 'Registrar pago' }).click();

    await expect(toast(page, 'Pago registrado')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(detail).toContainText('S/ 635.00');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body['p_amount']).toBe(25);
    expect(requests[0]?.body['p_payment_date']).toBe(yesterdayIso);
    expect(requests[0]?.body['p_notes']).toBe('Pago de interés del periodo 1');

    // El periodo en curso sigue «Pendiente» con pago parcial (RN-36); «Parcial» es para vencidos.
    await expect(firstRow).toContainText('Pendiente');
    await expect(firstRow).toContainText('S/ 25.00');
    await expect(firstRow).toContainText('S/ 35.00');
    const quickButton = firstRow.getByRole('button', {
      name: /^Pagar interés del periodo del .+ al .+$/,
    });
    await expect(quickButton).toHaveCount(1);
    await quickButton.click();

    const nextForm = paymentDialog(page);
    await expect(nextForm).toBeVisible();
    expect(Number(await page.locator('#payment_amount').inputValue())).toBe(35);
    await nextForm.getByRole('button', { name: 'Cancelar' }).click();
    await expect(nextForm).toBeHidden();
    expect(requests).toHaveLength(1);

    await detail.getByRole('button', { name: 'Anular pago' }).first().click();
    const voidDialog = voidPaymentDialog(page);
    await expect(voidDialog).toBeVisible();
    await page.locator('#void_payment_reason').fill('QA · Pago parcial revertido');
    await voidDialog.getByRole('button', { name: 'Anular pago' }).click();
    await expect(toast(page, 'Pago anulado')).toBeVisible();
    await expect(detail).toContainText('S/ 660.00');
    await expect(firstRow).toContainText('Pendiente');
    await expect(firstRow).toContainText('S/ 60.00');

    await detail.getByRole('button', { name: 'Cerrar' }).click();
    await expect(detail).toBeHidden();
  });
});
