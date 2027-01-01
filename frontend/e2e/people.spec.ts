import { expect, test } from '@playwright/test';
import { joinAlone, newPerson, orgUrl, quickPage, send, signIn } from './support';

test('carga una lista, reparte las contraseñas y cada quien entra con su equipo', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { mode: 'teams', pack: 'starter', divisions: ['Cuarto', 'Quinto'] });
  await organizer.goto(orgUrl(org.slug, '/admin/personas'));
  await organizer.getByRole('link', { name: 'Añadir personas' }).click();
  await organizer.getByRole('button', { name: 'Una lista de Excel' }).click();
  await organizer.getByLabel('Elegir un archivo').setInputFiles({
    name: 'curso.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Lista del curso;;;\nNombres;Apellidos;Equipo;División\nAna;Peña;Los Pumas;Quinto\nLuis;Ríos;Los Pumas;Quinto\nEva;Soto;Cóndor;Séptimo\n',
    ),
  });
  // Entiende los títulos aunque no estén en la primera fila, y avisa de la división que no existe.
  await expect(organizer.getByLabel('Primera fila con una persona')).toHaveValue('3');
  await expect(organizer.getByLabel('Qué es la columna 2')).toHaveValue('surname');
  await expect(organizer.getByText('Fila 5: No existe la división «Séptimo».')).toBeVisible();
  const create = organizer.getByRole('button', { name: 'Crear 2 cuentas' });
  await expect(create).toBeDisabled();
  await organizer.getByLabel('Crear las demás y dejar esa fila fuera').check();
  await create.click();
  await expect(organizer.getByRole('heading', { name: '2 cuentas creadas' })).toBeVisible();
  const row = organizer.getByRole('row', { name: /Ana Peña/ });
  const [username, secret] = await row.getByRole('cell').allInnerTexts();
  expect(username).toBe('ana.pena');
  const download = organizer.waitForEvent('download');
  await organizer.getByRole('button', { name: 'Descargar la lista' }).click();
  expect((await download).suggestedFilename()).toBe(`contrasenas-${org.slug}.csv`);

  const ana = await newPerson(browser);
  await signIn(ana, org.slug, username!, secret!);
  await ana.goto(orgUrl(org.slug, '/equipo'));
  await expect(ana.getByRole('heading', { name: 'Los Pumas' })).toBeVisible();
  await expect(ana.getByText('Quinto · 2 personas')).toBeVisible();

  // Una contraseña nueva cierra la sesión abierta.
  await organizer.getByRole('link', { name: 'Ver las cuentas' }).click();
  await organizer.getByLabel('Seleccionar a Ana Peña').check();
  await organizer.getByLabel('Seleccionar a Luis Ríos').check();
  await organizer.getByRole('button', { name: 'Contraseñas nuevas' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Crear contraseñas' }).click();
  const dialog = organizer.getByRole('dialog', { name: 'Contraseñas nuevas' });
  await expect(dialog.getByRole('row', { name: /Luis Ríos/ })).toBeVisible();
  await ana.goto(orgUrl(org.slug, '/equipo'));
  await expect(ana).toHaveURL(/\/entrar\?/);
  await dialog.getByRole('button', { name: 'Cerrar' }).click();

  await organizer.getByLabel('Seleccionar a Luis Ríos').check();
  await organizer.getByLabel('Seleccionar a Ana Peña').uncheck();
  await organizer.getByRole('button', { name: 'Borrar' }).click();
  await organizer.getByRole('alertdialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(organizer.getByRole('row', { name: /Luis Ríos/ })).toBeHidden();
  await expect(organizer.getByRole('row', { name: /Ana Peña/ })).toBeVisible();
});

test('los datos propios se piden al inscribirse y también a quien ya estaba', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer, { pack: 'starter' });
  const early = await newPerson(browser);
  await joinAlone(early, org, 'Madrugadora');

  await organizer.goto(orgUrl(org.slug, '/admin/formulario'));
  await organizer.getByRole('button', { name: 'Añadir un dato' }).first().click();
  const first = organizer.getByRole('group', { name: 'Dato 1' });
  await first.getByLabel('Qué se pide').fill('Curso');
  await first.getByLabel('Cómo se contesta').selectOption({ label: 'Lista de opciones' });
  await first.getByLabel('Lo ven los demás participantes').check();
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(first.getByLabel('Opciones, una por línea')).toBeFocused();
  await expect(first.getByText('Escribe al menos dos opciones')).toBeVisible();
  await first.getByLabel('Opciones, una por línea').fill('Cuarto\nQuinto');
  // La vista previa usa los mismos campos que verá la persona.
  const preview = organizer.getByRole('region', { name: 'Vista previa' });
  await expect(preview.getByLabel('Curso').getByRole('option')).toHaveText([
    'Elige una opción',
    'Cuarto',
    'Quinto',
  ]);
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();

  await early.goto(orgUrl(org.slug, '/retos'));
  await expect(early.getByRole('heading', { name: 'Completa tus datos' })).toBeVisible();
  await early.getByRole('button', { name: 'Guardar y ver los retos' }).click();
  await expect(early.getByText('Elige una opción', { exact: true }).last()).toBeVisible();
  await early.getByLabel('Curso').selectOption('Quinto');
  await early.getByRole('button', { name: 'Guardar y ver los retos' }).click();
  await expect(early.getByRole('button', { name: /César en el recreo/ })).toBeVisible();

  const late = await newPerson(browser);
  await late.goto(orgUrl(org.slug, `/registro#${org.joinCode}`));
  await late.getByLabel('Tu nombre').fill('Puntual');
  await late.getByLabel('Curso').selectOption('Cuarto');
  await late.getByLabel('Usuario', { exact: true }).fill('puntual.uno');
  await late.getByLabel('Contraseña', { exact: true }).fill('una-clave-larga');
  await late.getByRole('button', { name: 'Inscribirme' }).click();
  await expect(late.getByRole('button', { name: /César en el recreo/ })).toBeVisible();
  // Su curso es público: lo ve otra persona en su página.
  await early.goto(orgUrl(org.slug, '/usuarios'));
  await early.getByRole('link', { name: 'Puntual' }).click();
  await expect(early.getByRole('definition').filter({ hasText: 'Cuarto' })).toBeVisible();

  await organizer.goto(orgUrl(org.slug, '/admin/personas?buscar=Puntual'));
  await organizer.getByRole('link', { name: 'Puntual' }).click();
  await expect(organizer.getByLabel('Curso')).toHaveValue('Cuarto');
});

test('el cupo y los dominios de correo limitan la inscripción', async ({ browser }) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  await organizer.goto(orgUrl(org.slug, '/admin/ajustes'));
  await organizer.getByLabel('Cupo de personas (opcional)').fill('1');
  await organizer.getByLabel('Solo correos de estos dominios (opcional)').fill('colegio.edu.bo, otro');
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText(/«otro» no vale/)).toBeVisible();
  await organizer.getByLabel('Solo correos de estos dominios (opcional)').fill('colegio.edu.bo');
  await organizer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(organizer.getByText('Todo está guardado.')).toBeVisible();

  const person = await newPerson(browser);
  await person.goto(orgUrl(org.slug, `/registro#${org.joinCode}`));
  await expect(person.getByLabel('Usuario', { exact: true })).toHaveCount(0);
  await person.getByLabel('Tu nombre').fill('Con correo');
  await person.getByLabel('Correo').fill(`${org.slug}@gmail.test`);
  await person.getByLabel('Contraseña', { exact: true }).fill('una-clave-larga');
  await person.getByRole('button', { name: 'Inscribirme' }).click();
  await expect(person.getByLabel('Correo')).toHaveAttribute('aria-invalid', 'true');
  await person.getByLabel('Correo').fill(`${org.slug}@colegio.edu.bo`);
  await person.getByRole('button', { name: 'Inscribirme' }).click();
  await person.waitForURL(orgUrl(org.slug, '/retos'));

  const late = await newPerson(browser);
  await late.goto(orgUrl(org.slug, '/registro'));
  await expect(late.getByText(/Ya no quedan lugares/)).toBeVisible();
  // La organización puede añadir a alguien más aunque esté lleno.
  await send(organizer, 'POST', `/o/${org.slug}/admin/people`, { people: [{ displayName: 'Invitada' }] });
});
