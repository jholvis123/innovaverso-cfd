import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ApiErrorBody, ChallengeInput, CreateOrganizationInput } from '@innovaverso/contracts';
import { inject } from 'vitest';
import { Config } from '../../dist/core/config.js';
import { createApp } from '../../dist/create-app.js';

export interface Reply<T> {
  status: number;
  body: T;
  headers: Headers;
}

const minute = 60_000;
export const inMinutes = (minutes: number) => new Date(Date.now() + minutes * minute).toISOString();
export const unique = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;

/** Un navegador: guarda sus cookies y dice desde qué página hace cada petición. */
export class Browser {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly baseUrl: string,
    /** Dirección de la página abierta. */
    readonly host = 'plataforma.test',
    private readonly ip = `10.${randomBytes(3).join('.')}`,
  ) {}

  get = <T = any>(path: string) => this.send<T>('GET', path);
  post = <T = any>(path: string, body?: unknown) => this.send<T>('POST', path, body);
  put = <T = any>(path: string, body?: unknown) => this.send<T>('PUT', path, body);
  patch = <T = any>(path: string, body?: unknown) => this.send<T>('PATCH', path, body);
  delete = <T = any>(path: string) => this.send<T>('DELETE', path);

  async send<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply<T>> {
    const response = await this.fetch(method, path, body, headers);
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('json');
    return {
      status: response.status,
      body: (json ? JSON.parse(text) : text) as T,
      headers: response.headers,
    };
  }

  async fetch(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const isForm = body instanceof FormData;
    const response = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      headers: {
        'x-forwarded-host': this.host,
        'x-forwarded-for': this.ip,
        ...(method !== 'GET' && { origin: `http://${this.host}` }),
        ...(this.cookies.size > 0 && {
          cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        }),
        ...(body !== undefined && !isForm && { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body !== undefined && { body: isForm ? body : JSON.stringify(body) }),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';');
      const [name, value] = pair!.split(/=(.*)/s);
      if (attributes.some((item) => /^\s*max-age=0$/i.test(item))) this.cookies.delete(name!);
      else this.cookies.set(name!, value!);
    }
    return response;
  }
}

/** Falla con el mensaje de la API si la petición no salió bien. */
export function ok<T>(reply: Reply<T>): T {
  if (reply.status >= 300) throw new Error(`La API respondió ${reply.status}: ${JSON.stringify(reply.body)}`);
  return reply.body;
}

export const errorOf = (reply: Reply<unknown>) => {
  const { statusCode, code, message, fields } = reply.body as ApiErrorBody;
  return { status: statusCode, code, message, fields };
};

export const newOrganization = (changes: Partial<CreateOrganizationInput> = {}): CreateOrganizationInput => {
  const slug = unique('org');
  return {
    kind: 'school',
    name: `Colegio ${slug}`,
    slug,
    accent: 'violet',
    theme: 'dark',
    timeZone: 'America/La_Paz',
    pack: 'empty',
    account: { name: 'Quien organiza', email: `${slug}@correo.test`, password: 'una clave larga' },
    ...changes,
    event: {
      name: 'Primer reto',
      startsAt: inMinutes(-60),
      endsAt: inMinutes(60),
      mode: 'individual',
      registration: 'code',
      divisions: [],
      ...changes.event,
    },
  };
};

export const newChallenge = (changes: Partial<ChallengeInput> = {}): ChallengeInput => ({
  name: unique('Reto'),
  category: 'Varios',
  difficulty: 'easy',
  description: 'Escribe la respuesta.',
  state: 'visible',
  scoring: 'static',
  points: 100,
  minPoints: 100,
  decay: 20,
  maxAttempts: null,
  kind: 'question',
  siteId: null,
  connectionInfo: '',
  template: null,
  templateConfig: null,
  answers: [{ kind: 'exact', value: 'flag{ok}', tolerant: false }],
  hints: [],
  requires: [],
  ...changes,
});

export async function startApi({ databaseUrl = inject('databaseUrl') } = {}) {
  const filesDir = mkdtempSync(join(tmpdir(), 'innovaverso-'));
  const secret = () => randomBytes(32).toString('hex');

  /** En estas pruebas el servicio de retos web solo apunta lo que le piden, y recuerda las páginas. */
  const copyRequests: { method: string; path: string; id: string; body: any; authorization: string }[] = [];
  const knownSites = new Set<string>();
  const copies = createServer(async (request, response) => {
    const body = Buffer.concat(await request.toArray());
    const [, , kind, id] = request.url!.split('/') as [string, string, string, string];
    const content = kind === 'copies' && body.length > 0 ? JSON.parse(body.toString()) : body;
    copyRequests.push({
      method: request.method!,
      path: request.url!,
      id,
      body: content,
      authorization: request.headers.authorization!,
    });
    if (kind === 'sites') knownSites.add(id);
    response.statusCode = content.site && !knownSites.has(content.site) ? 409 : 200;
    response.end('{}');
  });
  await new Promise<void>((resolve) => copies.listen(0, '127.0.0.1', resolve));

  const config = new Config(
    {
      APP_PROTOCOL: 'http',
      APP_DOMAIN: 'plataforma.test',
      AUTH_SECRET: secret(),
      ANSWERS_SECRET: secret(),
      DATABASE_URL: databaseUrl,
      FILES_DIR: filesDir,
      CHALLENGES_PROTOCOL: 'http',
      CHALLENGES_DOMAIN: 'retos.test',
      CHALLENGES_CONTROL_URL: `http://127.0.0.1:${(copies.address() as AddressInfo).port}`,
      CHALLENGES_SECRET: secret(),
    },
    filesDir,
  );
  const app = await createApp(config, { logger: ['error'] });
  await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

  /** Crea una organización y devuelve el navegador de su propietario, ya dentro. */
  const createOrganization = async (changes: Partial<CreateOrganizationInput> = {}) => {
    const input = newOrganization(changes);
    const owner = new Browser(baseUrl, `${input.slug}.plataforma.test`);
    ok(await owner.post('/organizations', input));
    const path = (route = '') => `/o/${input.slug}${route}`;

    /** Inscribe a una persona con el código del evento. */
    const join = async (name = unique('Persona'), changes: Record<string, unknown> = {}) => {
      const { joinCode } = ok(await owner.get(path('/admin/event')));
      const person = new Browser(baseUrl, owner.host);
      const username = `u${randomBytes(5).toString('hex')}`;
      ok(
        await person.post(path('/join'), {
          displayName: name,
          username,
          password: 'clave123',
          code: joinCode,
          ...changes,
        }),
      );
      return Object.assign(person, { username });
    };
    /** Añade a una persona del equipo organizador con una invitación. */
    const invite = async (role: 'author' | 'admin') => {
      const { url } = ok(
        await owner.post(path('/admin/invitations'), { role, note: '', maxUses: 1, days: 1 }),
      );
      const person = new Browser(baseUrl, owner.host);
      const email = `${unique(role)}@correo.test`;
      const invitation = url.split('#')[1];
      ok(
        await person.post(path('/join'), {
          displayName: `Persona ${role}`,
          email,
          password: 'una clave larga',
          invitation,
        }),
      );
      return Object.assign(person, { email });
    };
    const addChallenge = async (changes: Partial<ChallengeInput> = {}): Promise<string> =>
      ok(await owner.post(path('/admin/challenges'), newChallenge(changes))).id;
    const changeEvent = async (changes: Record<string, unknown>) => {
      const {
        joinCode: _,
        paused: __,
        id: ___,
        phase: ____,
        ...settings
      } = ok(await owner.get(path('/admin/event')));
      ok(await owner.put(path('/admin/event'), { ...settings, ...changes }));
    };
    return { input, slug: input.slug, owner, path, join, invite, addChallenge, changeEvent };
  };

  return {
    app,
    baseUrl,
    config,
    copyRequests,
    /** Como si el servicio de retos se hubiera reiniciado. */
    forgetSites: () => knownSites.clear(),
    createOrganization,
    browser: (host?: string) => new Browser(baseUrl, host),
    missingId: () => randomUUID(),
    async close() {
      await app.close();
      await new Promise((resolve) => copies.close(resolve));
      rmSync(filesDir, { recursive: true, force: true });
    },
  };
}

export type Api = Awaited<ReturnType<typeof startApi>>;
export type TestOrganization = Awaited<ReturnType<Api['createOrganization']>>;
