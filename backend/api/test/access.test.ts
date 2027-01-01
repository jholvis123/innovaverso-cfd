import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, type Browser, errorOf, startApi, type TestOrganization } from './support/api.js';

let api: Api;
let org: TestOrganization;
let other: TestOrganization;
const people: Record<string, Browser> = {};

interface Route {
  method: string;
  path: string;
}
let routes: Route[];

/** Lo que se puede usar sin cuenta. Una ruta pública nueva tiene que añadirse aquí a propósito. */
const publicRoutes = [
  'GET /health',
  'GET /slugs/{text}',
  'GET /starter-pack',
  'POST /organizations',
  'GET /session',
  'POST /session',
  'DELETE /session',
  'POST /session/claim',
  'GET /o/{slug}',
  'GET /o/{slug}/logo/{version}',
  'POST /o/{slug}/session',
  'POST /o/{slug}/join',
  'GET /o/{slug}/invitations/{token}',
  'POST /o/{slug}/password-links',
  // Estas dos deciden solas: sin cuenta solo responden si el marcador es público.
  'GET /o/{slug}/scoreboard',
  'GET /o/{slug}/live',
];
/** Rutas de administración que también usa quien solo crea retos. */
const authorRoutes = [
  'GET /o/{slug}/admin/challenges',
  'POST /o/{slug}/admin/challenges',
  'PATCH /o/{slug}/admin/challenges',
  'POST /o/{slug}/admin/challenges/delete',
  'POST /o/{slug}/admin/challenges/import',
  'PUT /o/{slug}/admin/challenges/order',
  'POST /o/{slug}/admin/challenges/test',
  'POST /o/{slug}/admin/challenges/test/copy',
  'GET /o/{slug}/admin/challenges/{id}',
  'PUT /o/{slug}/admin/challenges/{id}',
  'DELETE /o/{slug}/admin/challenges/{id}',
  'POST /o/{slug}/admin/challenges/{id}/files',
  'DELETE /o/{slug}/admin/challenges/{id}/files/{file}',
  'POST /o/{slug}/admin/challenges/{id}/notes',
  'DELETE /o/{slug}/admin/challenges/{id}/notes/{note}',
  'GET /o/{slug}/admin/modules',
  'PUT /o/{slug}/admin/modules',
  'POST /o/{slug}/admin/sites',
  'GET /o/{slug}/admin/sites/example',
  'GET /o/{slug}/admin/sites/{id}/{name}',
  'POST /o/{slug}/admin/lists',
  'GET /o/{slug}/admin/overview',
  'POST /o/{slug}/admin/alerts/{challenge}/remove-requirements',
  'GET /o/{slug}/admin/submissions',
  'GET /o/{slug}/admin/report',
  'GET /o/{slug}/admin/report/matrix',
  'GET /o/{slug}/admin/report/matrix.csv',
  'GET /o/{slug}/admin/report/results.csv',
  'GET /o/{slug}/admin/report/submissions.csv',
];

const key = ({ method, path }: Route) => `${method} ${path}`;
const isPublic = (route: Route) => publicRoutes.includes(key(route));

beforeAll(async () => {
  api = await startApi();
  [org, other] = await Promise.all([api.createOrganization(), api.createOrganization()]);
  people.player = await org.join();
  people.author = await org.invite('author');
  people.admin = await org.invite('admin');
  people.outsider = other.owner;

  const document = SwaggerModule.createDocument(api.app, new DocumentBuilder().build());
  routes = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => ({
      method: method.toUpperCase(),
      path: path.replace('/api/v1', ''),
    })),
  );
});
afterAll(() => api.close());

/** Llama a la ruta con identificadores que no existen: si el permiso deja pasar, no cambia nada. */
const call = (browser: Browser, { method, path }: Route) =>
  browser.send(method, path.replace('{slug}', org.slug).replaceAll(/\{\w+\}/g, api.missingId()));

describe('permisos de todas las rutas', () => {
  it('conoce todas las rutas de la API', () => {
    expect(routes.length).toBeGreaterThan(60);
    const known = routes.map(key);
    for (const route of [...publicRoutes, ...authorRoutes]) expect(known, route).toContain(route);
  });

  it('sin cuenta solo responden las públicas', async () => {
    for (const route of routes.filter((route) => !isPublic(route)))
      expect((await call(api.browser(), route)).status, key(route)).toBe(401);
  });

  it('una cuenta de otra organización no entra en ninguna', async () => {
    for (const route of routes.filter((route) => !isPublic(route) && route.path.startsWith('/o/')))
      expect(errorOf(await call(people.outsider!, route)), key(route)).toMatchObject({
        status: 403,
        code: 'not_member',
      });
  });

  it('un participante no entra en la administración', async () => {
    const admin = routes.filter((route) => route.path.includes('/admin/'));
    expect(admin.length).toBeGreaterThan(35);
    for (const route of admin)
      expect(errorOf(await call(people.player!, route)), key(route)).toMatchObject({
        status: 403,
        code: 'forbidden',
      });
  });

  it('quien crea retos no maneja el evento, las personas ni la marca', async () => {
    for (const route of routes.filter((route) => route.path.includes('/admin/'))) {
      const { status } = await call(people.author!, route);
      if (authorRoutes.includes(key(route))) expect(status, key(route)).not.toBe(403);
      else expect(status, key(route)).toBe(403);
    }
  });

  it('sin cuenta, el marcador responde solo si la organización lo hace público', async () => {
    expect((await api.browser().get(org.path('/scoreboard'))).status).toBe(403);
    expect((await api.browser().get(org.path('/live'))).status).toBe(403);
    await other.changeEvent({ publicScoreboard: true });
    expect((await api.browser().get(other.path('/scoreboard'))).status).toBe(200);
  });
});

describe('peticiones desde otras páginas', () => {
  const change = (headers: Record<string, string>) =>
    org.owner.send('POST', org.path('/admin/event/pause'), { paused: false }, headers);

  it('rechaza un cambio que sale de otro sitio o de otra organización', async () => {
    for (const origin of ['https://malicioso.test', `http://${other.slug}.plataforma.test`, 'null'])
      expect(errorOf(await change({ origin })), origin).toMatchObject({ status: 403, code: 'other_site' });
  });

  it('acepta el que sale de la propia página', async () => {
    expect((await change({ origin: `http://${org.owner.host}` })).status).toBe(204);
  });
});
