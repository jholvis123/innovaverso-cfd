import { expect, type Page, test } from '@playwright/test';
import { joinAlone, joinWithTeam, newPerson, orgUrl, quickPage, send } from './support';

/** Lo mínimo para crear un reto sin pasar por el formulario. */
const question = (name: string, more: object = {}) => ({
  name,
  category: 'Lógica',
  difficulty: 'easy',
  description: 'Lee con calma.',
  state: 'visible',
  kind: 'question',
  points: 100,
  scoring: 'static',
  minPoints: 100,
  decay: 10,
  maxAttempts: null,
  connectionInfo: '',
  template: null,
  templateConfig: null,
  siteId: null,
  answers: [{ value: 'cuatro', kind: 'exact', tolerant: true }],
  hints: [],
  requires: [],
  ...more,
});

const addChallenge = (page: Page, slug: string, name: string, more?: object) =>
  send<{ id: string }>(page, 'POST', `/o/${slug}/admin/challenges`, question(name, more));

const answerWith = async (page: Page, answer: string) => {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill(answer);
  await dialog.getByRole('button', { name: 'Enviar respuesta' }).click();
};

test('un reto en un módulo pide dos respuestas, abre sus pistas en orden y muestra la solución', async ({
  browser,
}) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', divisions: ['Cuarto', 'Quinto'] });
  await addChallenge(organizer, org.slug, 'Para después');

  await organizer.goto(orgUrl(org.slug, '/admin/retos'));
  await organizer.getByRole('link', { name: 'Módulos' }).click();
  await organizer.getByRole('button', { name: 'Crear un módulo' }).click();
  await organizer.getByLabel('Nombre', { exact: true }).fill('Semana 1');
  await organizer.getByRole('button', { name: 'Añadir otro módulo' }).click();
  const second = organizer.getByRole('group', { name: 'Módulo 2' });
  await second.getByLabel('Nombre', { exact: true }).fill('Solo cuarto');
  await second.getByRole('radio', { name: 'Solo algunas divisiones' }).check();
  await second.getByRole('checkbox', { name: 'Cuarto' }).check();
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();
  const modules = await send<{ id: string }[]>(organizer, 'GET', `/o/${org.slug}/admin/modules`);
  await addChallenge(organizer, org.slug, 'Secreto de cuarto', { moduleId: modules[1]!.id });

  await organizer.goto(orgUrl(org.slug, '/admin/retos/nuevo'));
  await organizer.getByLabel('Nombre', { exact: true }).fill('Dos colores');
  await organizer.getByLabel('Categoría', { exact: true }).fill('Arte');
  await organizer.getByLabel('Enunciado', { exact: true }).fill('¿Qué dos colores hacen el verde?');
  await organizer.getByRole('textbox', { name: 'Respuesta correcta' }).fill('azul');
  await organizer.getByRole('button', { name: 'Añadir otra respuesta válida' }).click();
  await organizer.getByText('Reglas para resolverlo').click();
  await organizer.getByRole('radio', { name: 'Hay que encontrar todas las respuestas' }).check();
  await organizer.getByLabel('Respuesta 2 de 2').fill('amarillo');
  for (const [index, content] of ['Mira el mar', 'Mira el sol'].entries()) {
    await organizer.getByRole('button', { name: 'Añadir una pista' }).click();
    const hint = organizer.getByRole('group', { name: `Pista ${index + 1}` });
    await hint.getByLabel('Qué dice').fill(content);
    await hint.getByLabel('Cuesta').fill('0');
  }
  await organizer.getByLabel(/^Se abren en orden/).check();
  await organizer.getByText('Quién lo ve y desde cuándo').click();
  await organizer.getByLabel('Módulo', { exact: true }).selectOption({ label: 'Semana 1' });
  await organizer.getByText('Solución y reto siguiente').click();
  await organizer.getByLabel('Cómo se resuelve').fill('Mezcla **pinturas** y mira.');
  await organizer.getByRole('radio', { name: 'Quien ya lo resolvió' }).check();
  await organizer
    .getByLabel('Después de resolverlo, proponer')
    .selectOption({ label: 'Para después (Lógica)' });
  await organizer.getByText('Etiquetas, temas y autoría').click();
  await organizer.getByLabel('Etiquetas', { exact: true }).fill('pintura');
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await organizer.waitForURL(/\/admin\/retos\/[0-9a-f-]{36}$/);

  // El equipo es de quinto: no ve el módulo de cuarto ni sus retos.
  const player = await newPerson(browser);
  await joinWithTeam(player, org, 'Los Pintores');
  await player.goto(orgUrl(org.slug, '/retos'));
  const tabs = player.getByRole('group', { name: 'Módulos' });
  await expect(tabs.getByRole('button')).toHaveText(['Todos', 'Semana 1', 'Otros']);
  await expect(player.getByRole('button', { name: /Secreto de cuarto/ })).toBeHidden();
  await tabs.getByRole('button', { name: 'Semana 1' }).click();
  await expect(player.getByRole('button', { name: /Para después/ })).toBeHidden();

  await player.getByRole('button', { name: /Dos colores/ }).click();
  const dialog = player.getByRole('dialog', { name: 'Dos colores' });
  await expect(dialog.getByText('Se abre después de la anterior.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Ver pista' }).click();
  await expect(dialog.getByText('Mira el mar')).toBeVisible();
  await dialog.getByRole('button', { name: 'Ver pista' }).click();
  await expect(dialog.getByText('Mira el sol')).toBeVisible();

  await answerWith(player, 'Azul');
  await expect(dialog.getByText(/Tu equipo encontró 1: falta 1\./)).toBeVisible();
  await expect(dialog.getByText('Ver la solución')).toBeHidden();
  await answerWith(player, 'AMARILLO');
  await expect(dialog.getByText('Respuesta correcta')).toBeVisible();
  await dialog.getByText('Ver la solución').click();
  await expect(dialog.getByText('pinturas')).toBeVisible();

  await dialog.getByRole('button', { name: 'Sí', exact: true }).click();
  await dialog.getByLabel('¿Por qué? (opcional)').fill('Se aprende jugando');
  await dialog.getByRole('button', { name: 'Guardar comentario' }).click();
  await expect(dialog.getByRole('button', { name: 'Guardar comentario' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Ir al siguiente reto' }).click();
  await expect(player.getByRole('dialog', { name: 'Para después' })).toBeVisible();

  await organizer.reload();
  await expect(organizer.getByText('Se aprende jugando')).toBeVisible();
});

test('crea retos desde una hoja, los cambia juntos, los ordena y los publica', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/retos/lista'));
  await organizer
    .getByLabel('O pega las celdas aquí')
    .fill(
      [
        'Reto\tTema\tPuntaje\tPregunta\tRespuesta',
        'Capital\tGeografía\t100\t¿Cuál es la capital de Bolivia?\tSucre | La Plata',
        'Lago\tGeografía\t200\t¿Qué lago comparten Bolivia y Perú?\tTiticaca',
        'Sin puntos\tGeografía\tmuchos\t¿?\tnada',
      ].join('\n'),
    );
  await organizer.getByRole('button', { name: 'Usar lo que pegué' }).click();
  await expect(organizer.getByText(/^Fila 4: .*no es un número de puntos/)).toBeVisible();
  await organizer.getByLabel('Crear los demás y dejar esa fila fuera').check();
  await organizer.getByRole('button', { name: 'Crear 2 retos' }).click();
  await organizer.waitForURL(/\/admin\/retos$/);
  await expect(organizer.getByRole('row', { name: /Capital.*Borrador/ })).toBeVisible();

  await organizer.getByLabel('Seleccionar todos').check();
  await organizer.getByRole('button', { name: 'Cambiar…' }).click();
  const change = organizer.getByRole('dialog', { name: 'Cambiar 2 retos' });
  await change.getByLabel('Categoría').fill('Bolivia');
  await change.getByRole('button', { name: 'Aplicar los cambios' }).click();
  await expect(organizer.getByRole('row', { name: /Lago Bolivia/ })).toBeVisible();

  await organizer.getByRole('link', { name: 'Orden', exact: true }).click();
  await organizer.getByRole('button', { name: 'Subir Lago' }).click();
  await organizer.getByRole('button', { name: 'Guardar el orden' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();
  await organizer.getByRole('link', { name: 'Retos', exact: true }).first().click();
  await organizer.getByLabel('Seleccionar todos').check();
  await organizer.getByRole('button', { name: 'Publicar' }).click();
  await expect(organizer.getByRole('row', { name: /Lago Bolivia.*Visible/ })).toBeVisible();

  const player = await newPerson(browser);
  await joinAlone(player, org, 'Ana');
  await player.goto(orgUrl(org.slug, '/retos'));
  const tiles = player.getByRole('region', { name: 'Bolivia' }).getByRole('button');
  await expect(tiles).toHaveText([/^Lago/, /^Capital/]);
  await player.getByRole('button', { name: /^Capital/ }).click();
  await answerWith(player, 'la plata');
  await expect(player.getByText('Respuesta correcta')).toBeVisible();
});

test('la organización da por buena una respuesta y después lo deshace', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await addChallenge(organizer, org.slug, 'Dos más dos');
  const player = await newPerson(browser);
  await joinAlone(player, org, 'Ana');
  await player.goto(orgUrl(org.slug, '/retos'));
  await player.getByRole('button', { name: /Dos más dos/ }).click();
  await answerWith(player, '2+2');
  await expect(player.getByRole('dialog').getByRole('alert')).toBeVisible();
  await player.keyboard.press('Escape');

  await organizer.goto(orgUrl(org.slug, '/admin/envios'));
  await organizer.getByRole('checkbox').nth(1).check();
  await organizer.getByRole('button', { name: 'Dar por buena' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Dar por buenas' }).click();
  await expect(organizer.getByText('Lo decidió Quien organiza')).toBeVisible();
  // A quien participa le llega sin recargar.
  await expect(player.getByText('Avance: 1 / 1')).toBeVisible();

  await organizer.getByRole('checkbox').nth(1).check();
  await organizer.getByRole('button', { name: 'Deshacer la corrección' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Deshacer' }).click();
  await expect(organizer.getByText('Lo decidió Quien organiza')).toBeHidden();
  await expect(player.getByText('Avance: 0 / 1')).toBeVisible();
});

test('un reto programado aparece solo cuando llega su hora', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await addChallenge(organizer, org.slug, 'Desde el principio');
  const player = await newPerson(browser);
  await joinAlone(player, org, 'Ana');
  await addChallenge(organizer, org.slug, 'El de las doce', {
    publishAt: new Date(Date.now() + 8000).toISOString(),
  });
  await player.goto(orgUrl(org.slug, '/retos'));
  await expect(player.getByText(/El próximo reto aparece el/)).toBeVisible();
  await expect(player.getByRole('button', { name: /El de las doce/ })).toBeHidden();
  await expect(player.getByRole('button', { name: /El de las doce/ })).toBeVisible({ timeout: 20_000 });
  await expect(player.getByText(/El próximo reto aparece el/)).toBeHidden();
});
