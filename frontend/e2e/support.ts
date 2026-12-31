import { randomBytes } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';

export const unique = (prefix: string) => `${prefix}-${randomBytes(3).toString('hex')}`;
export const password = () => randomBytes(9).toString('base64url');

const baseUrl = () => new URL(test.info().project.use.baseURL!);
/** Dirección de una organización: `http://colegio.localhost:3000/ruta`. */
export const orgUrl = (slug: string, path = '/') => {
  const { protocol, host } = baseUrl();
  return `${protocol}//${slug}.${host}${path}`;
};

/** Abre un navegador limpio, como el de otra persona. Falla si la página muestra errores internos. */
export async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    throw error;
  });
  return page;
}

export interface CreatedPage {
  slug: string;
  name: string;
  owner: { email: string; password: string };
  joinCode: string;
}

/** Crea una organización con el asistente de la portada, tal como lo haría una persona. */
export async function createPage(page: Page): Promise<CreatedPage> {
  const slug = unique('prueba');
  const name = `Colegio ${slug}`;
  const owner = { email: `${slug}@correo.test`, password: password() };
  const next = page.getByRole('button', { name: 'Continuar' });
  await page.goto('/crear');
  await page.getByRole('radio', { name: 'Colegio' }).check();
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await expect(page.getByLabel('Dirección de tu página')).toHaveValue(`colegio-${slug}`);
  await page.getByLabel('Dirección de tu página').fill(slug);
  await expect(page.getByText('Está libre.')).toBeVisible();
  await next.click();

  await page.getByRole('radio', { name: 'Cobalto' }).check();
  await next.click();

  await page.getByLabel('Nombre del evento').fill('Semana de prueba');
  await page.getByLabel('Empieza').fill(localTime(-60));
  await page.getByLabel('Termina').fill(localTime(300));
  await page.getByLabel(/^Cursos/).fill('Cuarto, Quinto');
  await next.click();
  await next.click();

  await page.getByLabel('Tu nombre').fill('Quien organiza');
  await page.getByLabel('Correo').fill(owner.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(owner.password);
  await page.getByRole('button', { name: 'Crear página' }).click();
  await expect(page.getByRole('heading', { name: 'Tu página está lista' })).toBeVisible();
  const joinCode = await page.locator('code').innerText();
  return { slug, name, owner, joinCode };
}

/**
 * Crea una organización sin pasar por el asistente, para las pruebas que empiezan después.
 * Deja abierta la sesión de quien organiza.
 */
export async function quickPage(
  page: Page,
  options: { mode?: 'teams' | 'individual'; pack?: 'starter' | 'empty'; divisions?: string[] } = {},
): Promise<CreatedPage> {
  const slug = unique('prueba');
  const name = `Colegio ${slug}`;
  const owner = { email: `${slug}@correo.test`, password: password() };
  await page.goto('/entrar');
  await send(page, 'POST', '/organizations', {
    kind: 'school',
    name,
    slug,
    accent: 'violet',
    theme: 'dark',
    timeZone: 'America/La_Paz',
    pack: options.pack ?? 'empty',
    event: {
      name: 'Semana de prueba',
      startsAt: new Date(Date.now() - 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
      mode: options.mode ?? 'individual',
      registration: 'code',
      divisions: options.divisions ?? [],
    },
    account: { name: 'Quien organiza', ...owner },
  });
  await signIn(page, slug, owner.email, owner.password);
  const event = await send<{ joinCode: string }>(page, 'GET', `/o/${slug}/admin/event`);
  return { slug, name, owner, joinCode: event.joinCode };
}

/** Llama a la API desde la propia página, con su sesión. */
export async function send<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await page.evaluate(
    async ([method, path, body]) => {
      const response = await fetch(`/api/v1${path}`, {
        method,
        ...(body !== undefined && {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      return { ok: response.ok, status: response.status, text: await response.text() };
    },
    [method, path, body] as const,
  );
  expect(reply.ok, `${method} ${path}: ${reply.status} ${reply.text}`).toBe(true);
  return (reply.text ? JSON.parse(reply.text) : undefined) as T;
}

/** Entra con el formulario de la organización. */
export async function signIn(page: Page, slug: string, login: string, secret: string): Promise<void> {
  await page.goto(orgUrl(slug, '/entrar'));
  await page.getByLabel(/^(Correo|Usuario)/).fill(login);
  await page.getByLabel('Contraseña', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((url) => url.pathname !== '/entrar');
}

/** Se inscribe con el código, sin elegir equipo. */
export async function joinAlone(page: Page, org: CreatedPage, name: string) {
  const person = { username: unique('persona').replace('-', ''), password: password() };
  await page.goto(orgUrl(org.slug, `/registro#${org.joinCode}`));
  await page.getByLabel('Tu nombre').fill(name);
  await page.getByLabel('Usuario', { exact: true }).fill(person.username);
  await page.getByLabel('Contraseña', { exact: true }).fill(person.password);
  await page.getByRole('button', { name: 'Inscribirme' }).click();
  await page.waitForURL((url) => url.pathname !== '/registro');
  return person;
}

/** Fecha para un campo de hora, en la zona horaria con la que corren las pruebas. */
export function localTime(minutes: number): string {
  const date = new Date(Date.now() + minutes * 60_000);
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(date)
    .replace(' ', 'T');
}

/** Se inscribe con el código y arma un equipo. */
export async function joinWithTeam(page: Page, org: CreatedPage, team: string): Promise<void> {
  await page.goto(orgUrl(org.slug, `/registro#${org.joinCode}`));
  await expect(page.getByLabel('Código de acceso')).toHaveValue(org.joinCode);
  await page.getByLabel('Tu nombre').fill(`Persona de ${team}`);
  await page.getByLabel('Usuario', { exact: true }).fill(unique('persona').replace('-', ''));
  await page.getByLabel('Contraseña', { exact: true }).fill(password());
  await page.getByRole('button', { name: 'Inscribirme' }).click();
  await page.getByRole('button', { name: 'Crear uno' }).click();
  await page.getByLabel('Nombre del equipo').fill(team);
  await page.getByRole('radio', { name: 'Quinto' }).check();
  await page.getByRole('button', { name: 'Crear el equipo' }).click();
  await expect(page.getByRole('heading', { name: team })).toBeVisible();
}
