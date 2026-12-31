import { expect, test } from '@playwright/test';
import { orgUrl, quickPage } from './support';

test('Cambiar el tema anima la portada y conserva las preferencias al volver', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Pausar animación' })).toBeVisible();
  await page.getByRole('button', { name: 'Silenciar efectos' }).click();
  await page.getByRole('button', { name: 'Usar modo claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.theme-ash')).toBeAttached();
  await expect(page.locator('.theme-ash')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Activar sonidos' })).toBeVisible();
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Usar modo oscuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.theme-ash')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pausar animación' })).toBeHidden();
});

test('La escena permite pausar, cambiar de figura y reanudar en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 810 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const scene = page.locator('.star-show canvas');
  const image = () => scene.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await page.getByRole('button', { name: 'Pausar animación' }).click();
  await expect(page.getByRole('button', { name: 'Reanudar animación' })).toBeVisible();
  const flag = await image();
  await page.getByRole('button', { name: 'Cambiar figura de estrellas' }).click();
  const lock = await image();
  expect(lock !== flag).toBe(true);
  await page.getByRole('button', { name: 'Reanudar animación' }).click();
  await expect.poll(async () => (await image()) !== lock).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('Con una conexión lenta no se pierde ninguna elección mientras llega la animación', async ({ page }) => {
  const org = await quickPage(page);
  // Retrasa solo el archivo de la animación: el resto de la página ya se puede usar.
  await page.route('**/_next/static/chunks/*.js', async (route) => {
    // Node no resuelve los subdominios de localhost; la dirección principal sirve los mismos archivos.
    const response = await route.fetch({ url: route.request().url().replace(`${org.slug}.`, '') });
    if ((await response.text()).includes('theme-ash')) await page.waitForTimeout(2500);
    await route.fulfill({ response });
  });
  await page.goto(orgUrl(org.slug, '/admin/marca'));
  await page.getByRole('radio', { name: 'Granate' }).click();
  await page.getByRole('radio', { name: 'Claro' }).click();
  await expect(page.getByRole('radio', { name: 'Claro' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Granate' })).toBeChecked();
});
