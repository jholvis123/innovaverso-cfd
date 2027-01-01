import { expect, test } from '@playwright/test';
import { joinAlone, joinWithTeam, newPerson, orgUrl, password, quickPage, send, signIn } from './support';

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

test('quien encabeza el equipo lo renombra, saca a alguien y pasa el mando', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', divisions: ['Cuarto', 'Quinto'] });
  const captain = await newPerson(browser);
  await joinWithTeam(captain, org, 'Los Pumas');
  const code = await captain.locator('code').innerText();
  const friends = [];
  for (const name of ['Amiga', 'Vecino']) {
    const friend = await newPerson(browser);
    await joinAlone(friend, org, name);
    await send(friend, 'POST', `/o/${org.slug}/team/join`, { code });
    friends.push(friend);
  }
  await captain.reload();
  await captain.getByLabel('Nombre', { exact: true }).fill('Los Jaguares');
  await captain.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(captain.getByRole('heading', { name: 'Los Jaguares' })).toBeVisible();

  const people = captain.getByRole('listitem');
  await people.filter({ hasText: 'Vecino' }).getByRole('button', { name: 'Sacar' }).click();
  await captain.getByRole('alertdialog').getByRole('button', { name: 'Sacar del equipo' }).click();
  await expect(people.filter({ hasText: 'Vecino' })).toHaveCount(0);

  await people.filter({ hasText: 'Amiga' }).getByRole('button', { name: 'Pasar el mando' }).click();
  await captain.getByRole('alertdialog').getByRole('button', { name: 'Pasar el equipo' }).click();
  await expect(captain.getByLabel('Nombre', { exact: true })).toHaveCount(0);
  const [friend] = friends;
  await friend!.goto(orgUrl(org.slug, '/equipo'));
  await friend!.getByRole('button', { name: 'Deshacer el equipo' }).click();
  await friend!.getByRole('alertdialog').getByRole('button', { name: 'Deshacer el equipo' }).click();
  await expect(friend!.getByRole('button', { name: 'Crear uno' })).toBeVisible();
});

test('la organización arma los equipos y los participantes solo entran con su código', async ({
  browser,
}) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', divisions: ['Cuarto', 'Quinto'] });
  await organizer.goto(orgUrl(org.slug, '/admin/ajustes'));
  await organizer.getByLabel('Los participantes arman sus equipos').uncheck();
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();
  const players = [];
  for (const name of ['Con código', 'Sin código']) {
    const player = await newPerson(browser);
    await joinAlone(player, org, name);
    players.push(player);
  }

  await organizer.goto(orgUrl(org.slug, '/admin/equipos'));
  await organizer.getByRole('button', { name: 'Crear equipo' }).click();
  const dialog = organizer.getByRole('dialog', { name: 'Crear equipo' });
  await dialog.getByLabel('Nombre').fill('Cóndor');
  await dialog.getByLabel('División').selectOption({ label: 'Quinto' });
  await dialog.getByRole('button', { name: 'Crear equipo' }).click();
  await expect(organizer.getByRole('heading', { name: 'Cóndor', level: 1 })).toBeVisible();
  const code = await organizer.locator('code').innerText();

  const [withCode, without] = players;
  await withCode!.goto(orgUrl(org.slug, '/equipo'));
  await expect(withCode!.getByRole('button', { name: 'Crear uno' })).toHaveCount(0);
  await withCode!.getByLabel('Código del equipo').fill(code);
  await withCode!.getByRole('button', { name: 'Unirme', exact: true }).click();
  await expect(withCode!.getByRole('heading', { name: 'Cóndor' })).toBeVisible();
  await expect(withCode!.getByRole('button', { name: 'Salir del equipo' })).toHaveCount(0);

  await organizer.getByRole('button', { name: 'Poner a alguien' }).click();
  const search = organizer.getByRole('dialog', { name: 'Poner a alguien' });
  await search.getByLabel('Nombre o usuario').fill('Sin código');
  await search.getByRole('button', { name: 'Buscar' }).click();
  await search.getByRole('button', { name: 'Poner a Sin código' }).click();
  await expect(organizer.getByRole('link', { name: 'Sin código' })).toBeVisible();
  await expect(organizer.getByRole('link', { name: 'Con código' })).toBeVisible();
  await without!.goto(orgUrl(org.slug, '/equipo'));
  await expect(without!.getByRole('heading', { name: 'Cóndor' })).toBeVisible();

  await organizer.goto(orgUrl(org.slug, '/admin/equipos'));
  await organizer.getByLabel('Seleccionar Cóndor').check();
  await organizer.getByRole('button', { name: 'Cambiar división' }).click();
  const move = organizer.getByRole('dialog', { name: 'Cambiar división' });
  await move.getByLabel('División').selectOption({ label: 'Cuarto' });
  await move.getByRole('button', { name: 'Guardar' }).click();
  await expect(organizer.getByRole('row', { name: /Cóndor.*Cuarto/ })).toBeVisible();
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
