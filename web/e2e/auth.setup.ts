import { expect, test as setup } from '@playwright/test';

const statePath = 'e2e/.auth/state.json';

setup('inicia sesión con las credenciales QA', async ({ page }) => {
  const email = process.env.PP_QA_EMAIL;
  const password = process.env.PP_QA_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'Faltan PP_QA_EMAIL y PP_QA_PASSWORD. Crea el archivo fuera del repositorio ' +
        '(por defecto %USERPROFILE%\\.config\\prestapunto\\.env.qa) o define PP_QA_ENV_FILE.',
    );
  }

  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('navigation')).toBeVisible();

  await page.context().storageState({ path: statePath });
});
