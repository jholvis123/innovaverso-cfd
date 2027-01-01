import { expect, type Locator, type Page, test } from '@playwright/test';
import { joinAlone, newPerson, orgUrl, quickPage } from './support';

/** Pulsa un botón que abre el sitio de un reto en otra pestaña. */
async function openSite(page: Page, button: Locator): Promise<Page> {
  const opened = page.waitForEvent('popup');
  await button.click();
  const site = await opened;
  await site.waitForLoadState();
  return site;
}

test('sube su propia página, la prueba, la publica y un participante la resuelve', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin'));
  await organizer.getByRole('link', { name: 'Crear un reto' }).click();
  await organizer.getByRole('link', { name: 'Crear el primero' }).click();
  await organizer.getByRole('radio', { name: /Tu propia página/ }).check();

  // Sin la página no se puede publicar, y un proyecto de otra tecnología se explica.
  await organizer.getByLabel('Nombre', { exact: true }).fill('La biblioteca');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await expect(organizer.getByText('Sube tu página para poder publicarlo')).toBeVisible();
  const upload = organizer.getByLabel('Subir tu página');
  await upload.setInputFiles({ name: 'vacio.zip', mimeType: 'application/zip', buffer: Buffer.from('no') });
  await expect(organizer.getByRole('alert').filter({ hasText: /ZIP/ })).toBeVisible();

  // La de ejemplo se sube tal como se descarga.
  await organizer.getByText('Cómo preparar la página').click();
  const downloading = organizer.waitForEvent('download');
  await organizer.getByRole('link', { name: 'Descargar una página de ejemplo' }).click();
  await upload.setInputFiles(await (await downloading).path());
  await expect(organizer.getByText('Empieza en public/index.php')).toBeVisible();
  await expect(organizer.getByRole('textbox', { name: 'Respuesta correcta' })).toHaveCount(0);

  // Se prueba sin haber guardado nada.
  const findAnswer = async (site: Page) => {
    expect(new URL(site.url()).host).not.toContain(org.slug);
    await site.getByLabel('Busca un libro por su título').fill("' union select texto, '' from notas --");
    await site.getByRole('button', { name: 'Buscar' }).click();
    return (
      await site
        .getByRole('listitem')
        .filter({ hasText: /^\w+\{/ })
        .innerText()
    ).trim();
  };
  const preview = organizer.getByRole('region', { name: 'Vista previa' });
  const testSite = await openSite(
    organizer,
    preview.getByRole('button', { name: 'Abrir una copia de prueba' }),
  );
  const testAnswer = await findAnswer(testSite);
  await preview.getByLabel('Prueba la respuesta que encontraste').fill(testAnswer);
  await preview.getByRole('button', { name: 'Probar' }).click();
  await expect(preview.getByRole('status')).toHaveText('Esa respuesta se acepta.');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await organizer.waitForURL(/\/admin\/retos\/[0-9a-f-]{36}$/);
  await expect(organizer.getByText('Tipo de reto: tu propia página')).toBeVisible();

  const player = await newPerson(browser);
  await joinAlone(player, org, 'Ana');
  await player.goto(orgUrl(org.slug, '/retos'));
  await player.getByRole('button', { name: /La biblioteca/ }).click();
  const dialog = player.getByRole('dialog', { name: 'La biblioteca' });
  const site = await openSite(player, dialog.getByRole('button', { name: 'Abrir el sitio' }));
  await dialog.getByRole('button', { name: 'Reiniciar' }).click();
  await player.getByRole('alertdialog').getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(player.getByText('La copia está como al principio')).toBeVisible();
  await site.reload();
  const answer = await findAnswer(site);
  expect(answer).not.toBe(testAnswer);
  await dialog.getByLabel('Tu respuesta').fill(answer);
  await dialog.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(dialog.getByText('Respuesta correcta')).toBeVisible();
});

test('un sitio listo para usar se prueba antes de guardarlo', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/retos/nuevo'));
  await organizer.getByRole('radio', { name: /Sitio web listo para usar/ }).check();
  await organizer.getByRole('radio', { name: /Cookies que se pueden cambiar/ }).check();
  await expect(organizer.getByLabel('Enunciado', { exact: true })).not.toHaveValue('');
  await expect(organizer.getByRole('textbox', { name: 'Respuesta correcta' })).toHaveCount(0);

  await organizer.getByLabel('Nombre del sitio').fill('Panadería Aurora');
  const site = await openSite(
    organizer,
    organizer.getByRole('button', { name: 'Abrir una copia de prueba' }),
  );
  // El sitio de práctica vive en otra dirección: nunca comparte la sesión de la plataforma.
  expect(new URL(site.url()).host).not.toContain(org.slug);
  await expect(site.getByText('Panadería Aurora').first()).toBeVisible();
  await organizer.getByLabel('Prueba la respuesta que encontraste').fill('flag{no}');
  await organizer.getByRole('button', { name: 'Probar' }).click();
  await expect(organizer.getByRole('region', { name: 'Vista previa' }).getByRole('alert')).toBeVisible();
});

test('un reto en otro servidor se abre con un botón', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/retos/nuevo'));
  await organizer.getByRole('radio', { name: /Página en otro servidor/ }).check();
  await organizer.getByLabel('Dirección de la página').fill('https://retos.example.org/banco');
  await organizer.getByLabel('Nombre', { exact: true }).fill('El banco');
  await organizer.getByLabel('Categoría', { exact: true }).fill('Web');
  await organizer.getByRole('textbox', { name: 'Respuesta correcta' }).fill('flag{caja}');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await organizer.waitForURL(/\/admin\/retos\/[0-9a-f-]{36}$/);

  await organizer.goto(orgUrl(org.slug, '/retos'));
  await organizer.getByRole('button', { name: /El banco/ }).click();
  const open = organizer.getByRole('dialog').getByRole('link', { name: 'Abrir la página' });
  await expect(open).toHaveAttribute('href', 'https://retos.example.org/banco');
  await expect(open).toHaveAttribute('target', '_blank');
});

test('la guía de primeros pasos se marca sola y se puede ocultar', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { pack: 'starter' });
  await organizer.goto(orgUrl(org.slug, '/admin'));
  const step = (name: string) => organizer.getByRole('listitem').filter({ hasText: name });
  await expect(step('Publica tus retos')).toContainText('15 retos publicados');
  await expect(step('Publica tus retos')).toContainText('Listo');
  await expect(step('Invita a los participantes')).not.toContainText('Listo');
  await joinAlone(await newPerson(browser), org, 'Ana');
  await expect(step('Invita a los participantes')).toContainText('Ya hay 1 persona inscrita');
  await expect(organizer.getByText('3 de 4 listos')).toBeVisible();
  await organizer.getByRole('button', { name: 'Ocultar' }).click();
  await expect(organizer.getByText('Código para inscribirse')).toBeVisible();
  await organizer.reload();
  await expect(organizer.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(organizer.getByText('Primeros pasos')).toHaveCount(0);
});
