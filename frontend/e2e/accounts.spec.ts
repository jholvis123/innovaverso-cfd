import { expect, test } from '@playwright/test';
import { joinAlone, newPerson, orgUrl, password, quickPage, signIn, unique } from './support';

test('una invitación da permisos de autor y nada más', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/invitaciones'));
  await organizer.getByRole('radio', { name: /Autor de retos/ }).check();
  await organizer.getByLabel('Nota (opcional)').fill('Profe de Informática');
  await organizer.getByRole('button', { name: 'Crear enlace' }).click();
  const link = await organizer.getByLabel('Enlace para autor de retos').inputValue();
  await expect(organizer.getByRole('row', { name: /Autor de retos.*0 de 1/ })).toBeVisible();

  const author = await newPerson(browser);
  await author.goto(link);
  await author.getByLabel('Tu nombre').fill('Profe Luis');
  await author.getByLabel('Correo').fill(`${unique('profe')}@correo.test`);
  await author.getByLabel('Contraseña', { exact: true }).fill(password());
  await author.getByRole('button', { name: /Aceptar|Crear/ }).click();
  await author.waitForURL((url) => url.pathname !== '/invitacion');

  await author.goto(orgUrl(org.slug, '/admin'));
  const menu = author.getByRole('navigation', { name: 'Administración' });
  await expect(menu.getByRole('link')).toHaveText(['Resumen', 'Retos', 'Envíos', 'Informe']);
  for (const path of ['/admin/ajustes', '/admin/personas', '/admin/marca']) {
    await author.goto(orgUrl(org.slug, path));
    await expect(author.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  }

  // El enlace era para una sola persona.
  const late = await newPerson(browser);
  await late.goto(link);
  await expect(late.getByText(/ya no (sirve|vale)|venció|no es válid/i)).toBeVisible();
});

test('un participante sin correo recupera su cuenta con un enlace de la organización', async ({
  browser,
}) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  const player = await newPerson(browser);
  const person = await joinAlone(player, org, 'Olvidadiza');

  await organizer.goto(orgUrl(org.slug, `/admin/personas?buscar=${person.username}`));
  await organizer.getByRole('button', { name: 'Administrar Olvidadiza' }).click();
  await organizer.getByRole('button', { name: 'Crear enlace de contraseña' }).click();
  const link = await organizer.getByLabel(/Enlace para que Olvidadiza/).inputValue();

  const again = await newPerson(browser);
  await again.goto(link);
  const fresh = password();
  await again.getByLabel('Contraseña', { exact: true }).fill(fresh);
  await again.getByRole('button', { name: 'Guardar la contraseña' }).click();
  await expect(again.getByRole('heading', { name: 'Contraseña cambiada' })).toBeVisible();
  await again.getByRole('main').getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(again).toHaveURL(orgUrl(org.slug, '/entrar'));

  // La contraseña anterior ya no sirve y la nueva sí.
  const other = await newPerson(browser);
  await other.goto(orgUrl(org.slug, '/entrar'));
  await other.getByLabel(/^(Correo|Usuario)/).fill(person.username);
  await other.getByLabel('Contraseña', { exact: true }).fill(person.password);
  await other.getByRole('button', { name: 'Entrar' }).click();
  await expect(other.getByRole('alert')).toBeVisible();
  await signIn(other, org.slug, person.username, fresh);

  // Una cuenta bloqueada deja de entrar en ese momento.
  await organizer.getByRole('button', { name: 'Bloquear' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Bloquear' }).click();
  await expect(organizer.getByRole('button', { name: 'Dejar entrar otra vez' })).toBeVisible();
  await other.goto(orgUrl(org.slug, '/retos'));
  await expect(other).toHaveURL(orgUrl(org.slug));
});

test('la sesión de una organización no abre otra', async ({ browser }) => {
  const [first, second] = [await newPerson(browser), await newPerson(browser)];
  const [one, two] = [await quickPage(first), await quickPage(second)];
  await first.goto(orgUrl(one.slug, '/admin'));
  await expect(first.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await first.goto(orgUrl(two.slug, '/admin/personas'));
  await expect(first).toHaveURL(orgUrl(two.slug, `/entrar?volver=${encodeURIComponent('/admin/personas')}`));

  // Al entrar, vuelve a la página que se pidió.
  await first.getByLabel(/^(Correo|Usuario)/).fill(two.owner.email);
  await first.getByLabel('Contraseña', { exact: true }).fill(two.owner.password);
  await first.getByRole('button', { name: 'Entrar' }).click();
  await expect(first).toHaveURL(orgUrl(two.slug, '/admin/personas'));
});
