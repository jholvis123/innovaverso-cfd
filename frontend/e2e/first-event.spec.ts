import { expect, test } from '@playwright/test';
import { createPage, joinWithTeam, newPerson, orgUrl } from './support';

test('una organización crea su página y un equipo resuelve un reto web', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await createPage(organizer);

  await organizer.getByRole('button', { name: 'Abrir la página' }).click();
  await organizer.waitForURL(orgUrl(org.slug));
  await expect(organizer.getByRole('heading', { name: 'Semana de prueba' })).toBeVisible();

  const player = await newPerson(browser);
  await joinWithTeam(player, org, 'Los Primeros');

  // El segundo navegador mira el marcador: tiene que cambiar solo.
  const viewer = await newPerson(browser);
  await joinWithTeam(viewer, org, 'Los Segundos');
  await viewer.goto(orgUrl(org.slug, '/marcador'));

  await player.goto(orgUrl(org.slug, '/retos'));
  await player.getByRole('button', { name: /Lo que no se ve/ }).click();
  const dialog = player.getByRole('dialog', { name: 'Lo que no se ve' });
  const opened = player.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Abrir el sitio' }).click();
  const site = await opened;
  await site.waitForLoadState();
  await site.goto(new URL('/notas-del-equipo.txt', site.url()).href);
  const answer = (await site.locator('body').innerText()).match(/\w+\{[^}]+\}/)![0];

  await dialog.getByLabel('Tu respuesta').fill('flag{no-es-esta}');
  await dialog.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByLabel('Tu respuesta').fill(answer);
  await dialog.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(dialog.getByText('Respuesta correcta')).toBeVisible();
  await player.keyboard.press('Escape');
  await expect(player.getByText('1 de 15 resueltos')).toBeVisible();

  await expect(viewer.getByRole('row', { name: /Los Primeros.*100/ })).toBeVisible();
});
