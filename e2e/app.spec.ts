import { expect, test } from '@playwright/test';

test('muestra la portada del calendario', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Tu calendario de Adviento/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Soy admin/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Tengo un código/i })).toBeVisible();
});

test('redirige al inicio si se entra al panel sin sesión', async ({ page }) => {
  await page.goto('/admin');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Tu calendario de Adviento/i })).toBeVisible();
});

test('permite abrir el formulario de inicio de sesión', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: /Iniciar sesión/i })).toBeVisible();
  await expect(page.getByLabel('Correo electrónico', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
});
