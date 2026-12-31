import { expect, test } from '@playwright/test';
import { joinAlone, joinWithTeam, newPerson, orgUrl, password, quickPage, signIn } from './support';

test('un equipo invita con su código, lo cambia y deja salir a quien quiera', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', divisions: ['Cuarto', 'Quinto'] });
  const captain = await newPerson(browser);
  await joinWithTeam(captain, org, 'Los Pumas');
  const code = await captain.locator('code').innerText();

  const friend = await newPerson(browser);
  const account = await joinAlone(friend, org, 'Amiga del equipo');
  // El enlace del equipo lleva el código puesto, y no se pierde si antes hay que entrar.
  await friend.context().clearCookies();
  await friend.goto(orgUrl(org.slug, '/'));
  await friend.goto(orgUrl(org.slug, `/equipo#${code}`));
  await friend.getByLabel(/^Usuario/).fill(account.username);
  await friend.getByLabel('Contraseña', { exact: true }).fill(account.password);
  await friend.getByRole('button', { name: 'Entrar' }).click();
  await expect(friend.getByLabel('Código del equipo')).toHaveValue(code);
  await friend.getByRole('button', { name: 'Unirme', exact: true }).click();
  await expect(friend.getByRole('heading', { name: 'Los Pumas' })).toBeVisible();
  await expect(friend.getByRole('main').getByText('Persona de Los Pumas')).toBeVisible();
  // Solo quien creó el equipo puede cambiar el código.
  await expect(friend.getByRole('button', { name: 'Cambiar el código' })).toHaveCount(0);

  await captain.getByRole('button', { name: 'Cambiar el código' }).click();
  await captain.getByRole('alertdialog').getByRole('button', { name: 'Cambiar el código' }).click();
  await expect(captain.locator('code')).not.toHaveText(code);
  const fresh = await captain.locator('code').innerText();

  await friend.getByRole('button', { name: 'Salir del equipo' }).click();
  await friend.getByRole('alertdialog').getByRole('button', { name: 'Salir del equipo' }).click();
  await friend.getByLabel('Código del equipo').fill(code);
  await friend.getByRole('button', { name: 'Unirme', exact: true }).click();
  await expect(friend.getByLabel('Código del equipo')).toHaveAttribute('aria-invalid', 'true');
  await friend.getByLabel('Código del equipo').fill(fresh.toLowerCase());
  await friend.getByRole('button', { name: 'Unirme', exact: true }).click();
  await expect(friend.getByRole('heading', { name: 'Los Pumas' })).toBeVisible();
});

test('cambiar la contraseña cierra las otras sesiones y deja abierta esta', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  const here = await newPerson(browser);
  const person = await joinAlone(here, org, 'Ana');
  const elsewhere = await newPerson(browser);
  await signIn(elsewhere, org.slug, person.username, person.password);
  await elsewhere.goto(orgUrl(org.slug, '/cuenta'));
  await expect(elsewhere.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();

  await here.goto(orgUrl(org.slug, '/cuenta'));
  const fresh = password();
  await here.getByLabel('Contraseña actual', { exact: true }).fill('no es esta');
  await here.getByLabel('Contraseña nueva', { exact: true }).fill(fresh);
  await here.getByRole('button', { name: 'Cambiar la contraseña' }).click();
  await expect(here.getByLabel('Contraseña actual', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await here.getByLabel('Contraseña actual', { exact: true }).fill(person.password);
  await here.getByRole('button', { name: 'Cambiar la contraseña' }).click();
  await expect(here.getByText('Contraseña cambiada. Se cerraron tus otras sesiones.')).toBeVisible();

  await here.reload();
  await expect(here.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
  await elsewhere.goto(orgUrl(org.slug, '/cuenta'));
  await expect(elsewhere).toHaveURL(/\/entrar\?volver=(%2F|\/)cuenta$/);
});
