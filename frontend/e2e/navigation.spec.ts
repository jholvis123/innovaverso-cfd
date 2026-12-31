import { expect, test } from '@playwright/test';
import { orgUrl, quickPage } from './support';

test('Las direcciones públicas y privadas respetan el subdominio', async ({ page, baseURL }) => {
  await page.goto('/');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new URL(baseURL!).origin);
  const org = await quickPage(page);
  await page.goto(orgUrl(org.slug));
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new URL(orgUrl(org.slug)).origin);
  const map = await page.evaluate(async () => (await fetch('/sitemap.xml')).text());
  expect(map).toContain(`<loc>${new URL(orgUrl(org.slug)).origin}</loc>`);
  const admin = await page.goto(orgUrl(org.slug, '/admin'));
  expect(admin?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
});

test('El menú móvil se cierra al ampliar la pantalla y conserva la sección activa', async ({ page }) => {
  const org = await quickPage(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(orgUrl(org.slug, '/admin'));
  await page.getByRole('button', { name: 'Menú', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Menú de administración' });
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(drawer).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Administración' });
  await expect(nav.getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');
  await page
    .getByRole('navigation', { name: 'Cifras del evento' })
    .getByRole('link', { name: /Envíos/ })
    .click();
  await expect(nav.getByRole('link', { name: 'Envíos' })).toHaveAttribute('aria-current', 'page');
});
