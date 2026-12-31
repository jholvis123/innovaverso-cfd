import { expect, test } from '@playwright/test';

test('Cambiar el tema anima la portada y conserva las preferencias al volver', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('.cosmic-orbit[data-visible]').first()).toBeVisible();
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
  await expect(page.locator('.orbit-ring').first()).toHaveCSS('animation-name', 'none');
});
