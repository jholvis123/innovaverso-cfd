import { expect, test } from '@playwright/test';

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
