import { expect, test } from '@playwright/test';
import { joinAlone, joinWithTeam, newPerson, orgUrl, quickPage } from './support';

test('crea un reto con archivo y pista, lo prueba, lo publica y lo oculta', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  const player = await newPerson(browser);
  await joinAlone(player, org, 'Ana');
  await player.goto(orgUrl(org.slug, '/retos'));

  await organizer.goto(orgUrl(org.slug, '/admin/retos/nuevo'));
  await organizer.getByLabel('Nombre', { exact: true }).fill('Suma secreta');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  // Falta la categoría: no se guarda y el foco queda en el campo que hay que corregir.
  await expect(organizer.getByLabel('Categoría', { exact: true })).toBeFocused();
  await expect(organizer.getByRole('alert').filter({ hasText: 'No se guardó' })).toBeVisible();

  await organizer.getByLabel('Categoría', { exact: true }).fill('Lógica');
  await organizer
    .getByLabel('Enunciado', { exact: true })
    .fill('¿Cuánto es **dos más dos**? Mira el archivo.');
  await organizer.getByLabel('Respuesta correcta').fill('Cuátro');
  await organizer.getByRole('button', { name: 'Añadir una pista' }).click();
  await organizer.getByLabel('Pista 1', { exact: true }).fill('Usa los dedos');
  await organizer.getByLabel('Añadir un archivo').setInputFiles({
    name: 'numeros.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('2 y 2'),
  });

  const preview = organizer.getByRole('region', { name: 'Vista previa' });
  await expect(preview.getByText('Suma secreta')).toBeVisible();
  const attempt = preview.getByLabel('Prueba la respuesta como un participante');
  await attempt.fill('cinco');
  await preview.getByRole('button', { name: 'Probar' }).click();
  await expect(preview.getByRole('alert')).toBeVisible();
  await attempt.fill('cuatro');
  await preview.getByRole('button', { name: 'Probar' }).click();
  await expect(preview.getByRole('status')).toBeVisible();

  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await organizer.waitForURL(/\/admin\/retos\/[0-9a-f-]{36}$/);
  await expect(organizer.getByRole('heading', { name: 'Suma secreta', level: 1 })).toBeVisible();

  // Al participante le aparece sin recargar.
  await player.getByRole('button', { name: /Suma secreta/ }).click();
  const dialog = player.getByRole('dialog', { name: 'Suma secreta' });
  const download = player.waitForEvent('download');
  await dialog.getByRole('link', { name: /numeros\.txt/ }).click();
  expect((await download).suggestedFilename()).toBe('numeros.txt');
  await dialog.getByLabel('Tu respuesta').fill('CUATRO');
  await dialog.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(dialog.getByText('Respuesta correcta')).toBeVisible();
  await player.keyboard.press('Escape');

  // Con cambios sin guardar, el menú pregunta antes de salir. La prueba responde que no.
  await organizer.getByLabel('Vale').fill('150');
  const asked = organizer.waitForEvent('dialog').then(async (dialog) => {
    await dialog.dismiss();
    return dialog.message();
  });
  await organizer.getByRole('link', { name: 'Resumen' }).click();
  expect(await asked).toContain('cambios sin guardar');
  await expect(organizer).toHaveURL(/\/admin\/retos\//);
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();

  await organizer.getByRole('link', { name: 'Resumen' }).click();
  await expect(organizer.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(organizer.getByText('100 % de los envíos')).toBeVisible();

  await organizer.getByRole('link', { name: 'Retos', exact: true }).click();
  await organizer.getByLabel('Seleccionar Suma secreta').check();
  await organizer.getByRole('button', { name: 'Ocultar' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Ocultar' }).click();
  await expect(organizer.getByRole('row', { name: /Suma secreta.*Oculto/ })).toBeVisible();
  await expect(player.getByRole('button', { name: /Suma secreta/ })).toBeHidden();
});

test('un reto web sale de una plantilla y se puede probar antes de publicarlo', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/retos/nuevo'));
  await organizer.getByRole('radio', { name: /Sitio web con un fallo/ }).check();
  await organizer.getByRole('radio', { name: /Cookies que se pueden cambiar/ }).check();
  await organizer.getByLabel('Nombre', { exact: true }).fill('Galleta de la abuela');
  await expect(organizer.getByLabel('Enunciado', { exact: true })).not.toHaveValue('');
  await expect(organizer.getByLabel('Respuesta correcta')).toHaveCount(0);
  await organizer.getByRole('button', { name: 'Guardar borrador' }).click();
  await organizer.waitForURL(/\/admin\/retos\/[0-9a-f-]{36}$/);

  const opened = organizer.waitForEvent('popup');
  await organizer.getByRole('button', { name: 'Abrir una copia de prueba' }).click();
  const site = await opened;
  await site.waitForLoadState();
  // El sitio de práctica vive en otra dirección: nunca comparte la sesión de la plataforma.
  expect(new URL(site.url()).host).not.toContain(org.slug);
  await organizer.getByLabel('Prueba la respuesta que encontraste').fill('flag{no}');
  await organizer.getByRole('button', { name: 'Probar' }).click();
  await expect(organizer.getByRole('region', { name: 'Vista previa' }).getByRole('alert')).toBeVisible();
});

test('pausa los envíos, publica un aviso y corrige puntos mientras se juega', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', pack: 'starter' });
  // Las divisiones se añaden en los ajustes, con el evento en marcha.
  await organizer.goto(orgUrl(org.slug, '/admin/ajustes'));
  for (const division of ['Cuarto', 'Quinto']) {
    await organizer.getByRole('button', { name: 'Añadir una división' }).click();
    await organizer
      .getByLabel(/^División \d/)
      .last()
      .fill(division);
  }
  await organizer.getByLabel('Que se pueda ver sin entrar').check();
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();

  const player = await newPerson(browser);
  await joinWithTeam(player, org, 'Los Pumas');
  await player.goto(orgUrl(org.slug, '/retos'));

  await organizer.goto(orgUrl(org.slug, '/admin'));
  await organizer.getByRole('button', { name: 'Pausar los envíos' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Pausar' }).click();
  await expect(organizer.getByText('Los envíos están en pausa.')).toBeVisible();
  await player.getByRole('button', { name: /César en el recreo/ }).click();
  await expect(player.getByRole('dialog').getByText(/pausa/)).toBeVisible();
  await organizer.getByRole('button', { name: 'Reanudar los envíos' }).click();
  await expect(player.getByRole('dialog').getByLabel('Tu respuesta')).toBeEnabled();
  await player.keyboard.press('Escape');

  await organizer.getByRole('link', { name: 'Avisos' }).click();
  await organizer.getByLabel('Título').fill('Recreo de diez minutos');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await expect(organizer.getByRole('heading', { name: 'Recreo de diez minutos' })).toBeVisible();
  await expect(player.getByText('Recreo de diez minutos')).toBeVisible();

  // Sin cuenta también se ve el marcador, y cambia al dar puntos.
  const visitor = await newPerson(browser);
  await visitor.goto(orgUrl(org.slug, '/marcador'));
  await organizer.getByRole('link', { name: 'Equipos', exact: true }).click();
  await organizer.getByRole('button', { name: 'Administrar Los Pumas' }).click();
  const dialog = organizer.getByRole('dialog', { name: 'Los Pumas' });
  await dialog.getByLabel('Puntos', { exact: true }).fill('70');
  await dialog.getByLabel('Motivo').fill('Mejor cartel');
  await dialog.getByRole('button', { name: 'Añadir' }).click();
  await expect(dialog.getByText('Mejor cartel')).toBeVisible();
  await expect(visitor.getByRole('row', { name: /Los Pumas.*70/ })).toBeVisible();

  await dialog.getByRole('button', { name: 'Sancionar' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Sancionar' }).click();
  await expect(visitor.getByRole('row', { name: /Los Pumas/ })).toBeHidden();
});

test('cambia la marca y los datos quedan en la página', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/marca'));
  await organizer.getByLabel('Nombre de la organización').fill('Instituto Illimani');
  await organizer.getByRole('radio', { name: 'Granate' }).click();
  await expect(organizer.getByRole('radio', { name: 'Granate' })).toBeChecked();
  await organizer.getByRole('radio', { name: 'Claro' }).click();
  await expect(organizer.getByRole('radio', { name: 'Claro' })).toBeChecked();
  await organizer
    .getByLabel('Logotipo', { exact: false })
    .or(organizer.locator('input[type=file]'))
    .last()
    .setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();

  const visitor = await newPerson(browser);
  await visitor.goto(orgUrl(org.slug));
  await expect(visitor.getByRole('banner').getByText('Instituto Illimani')).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('data-accent', 'garnet');
  await expect(visitor.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(visitor.getByRole('banner').locator('img')).toHaveJSProperty('naturalWidth', 1);
});

test('un evento nuevo copia los retos y el anterior se puede volver a mostrar', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { pack: 'starter' });
  await organizer.goto(orgUrl(org.slug, '/admin/eventos'));
  await organizer.getByRole('button', { name: 'Crear otro evento' }).click();
  await organizer.getByRole('dialog').getByLabel('Nombre').fill('Segunda vuelta');
  await organizer.getByRole('dialog').getByRole('button', { name: 'Crear evento' }).click();
  await organizer.waitForURL('**/admin/ajustes');
  await expect(organizer.getByLabel('Nombre', { exact: true })).toHaveValue('Segunda vuelta');

  await organizer.getByRole('link', { name: 'Todos los eventos' }).click();
  await expect(organizer.getByRole('row', { name: /Segunda vuelta.*15.*En tu página/ })).toBeVisible();
  await organizer
    .getByRole('row', { name: /Semana de prueba/ })
    .getByRole('button', { name: 'Mostrar en mi página' })
    .click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Mostrarlo' }).click();
  await expect(organizer.getByRole('row', { name: /Semana de prueba.*En tu página/ })).toBeVisible();
});
