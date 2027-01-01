import { createHash, timingSafeEqual } from 'node:crypto';
import { WEB_TEMPLATE_IDS, webTemplateConfigSchema } from '@innovaverso/contracts';
import { SiteProblem } from '@innovaverso/sites';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { Copies, type WebSite } from './copies.js';
import { notice } from './notice.js';
import { Library } from './own/library.js';
import { type Network, OwnSite } from './own/own-site.js';
import { sites } from './templates/index.js';

interface Options {
  /** Dominio de las copias, con su puerto si lo tiene: `retos.localhost:4100`. */
  domain: string;
  /** Clave que comparte con la API. */
  secret: string;
  network?: Network;
  copies?: Copies;
}

/** Una plantilla con sus textos, o una página que subió la organización. */
const copySchema = z.union([
  z.object({
    template: z.enum(WEB_TEMPLATE_IDS),
    config: webTemplateConfigSchema,
    answer: z.string().min(1).max(200),
  }),
  z.object({ site: z.string(), answer: z.string().max(200) }),
]);

const copyId = ':id{[a-z2-7]{26}}';
const kilobyte = 1024;

/**
 * Servicio de los retos web. Cada copia vive en su propia dirección, en un dominio distinto al de la
 * plataforma: lo que pase dentro de una no llega a otra copia ni a las cuentas de nadie.
 */
export function createChallengesApp({
  domain,
  secret,
  network = { https: false, proxyHops: 0 },
  copies = new Copies(),
}: Options): Hono {
  const library = new Library();
  const app = new Hono();
  app.use(async (c, next) => {
    await next();
    const { headers } = c.res;
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Robots-Tag', 'noindex');
    headers.set('Cache-Control', 'no-store');
    if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'no-referrer');
    if (!headers.has('Content-Security-Policy'))
      headers.set(
        'Content-Security-Policy',
        "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
  });

  app.use(async (c, next) => {
    const host = c.req.header('host') ?? '';
    // Fuera del dominio de las copias solo existe el control, para la API.
    if (host !== domain && !host.endsWith(`.${domain}`)) return next();
    const id = host.slice(0, -domain.length - 1);
    const site = /^[a-z2-7]{26}$/.test(id) ? copies.find(id) : null;
    return site ? site.fetch(c.req.raw) : closed();
  });

  const control = new Hono();
  control.use(async (c, next) => {
    if (!sameSecret(c.req.header('authorization') ?? '', `Bearer ${secret}`))
      return c.json({ error: 'forbidden' }, 403);
    await next();
  });
  control.put(`/copies/${copyId}`, bodyLimit({ maxSize: 32 * kilobyte }), async (c) => {
    const spec = copySchema.safeParse(await c.req.json().catch(() => null));
    if (!spec.success) return c.json({ error: 'invalid' }, 400);
    const { data } = spec;
    const id = c.req.param('id');
    if ('template' in data) copies.open(id, data, () => withTemplate(data));
    else {
      const site = library.find(data.site);
      // La API la tiene guardada: la manda y vuelve a pedir la copia.
      if (!site) return c.json({ error: 'site_missing' }, 409);
      copies.open(id, data, () => new OwnSite({ id, site, answer: data.answer, network }));
    }
    return c.json({ open: copies.size });
  });
  control.delete(`/copies/${copyId}`, (c) => {
    copies.close(c.req.param('id'));
    return c.json({ open: copies.size });
  });
  control.put('/sites/:hash', bodyLimit({ maxSize: 24 * kilobyte * kilobyte }), async (c) => {
    try {
      const added = library.add(c.req.param('hash'), new Uint8Array(await c.req.arrayBuffer()));
      return added ? c.json({}) : c.json({ error: 'invalid' }, 400);
    } catch (error) {
      if (error instanceof SiteProblem) return c.json({ error: 'invalid' }, 400);
      throw error;
    }
  });

  return app.get('/health', (c) => c.json({ status: 'ok' })).route('/_control', control);
}

function withTemplate({ template, ...options }: z.output<(typeof copySchema)['options'][0]>): WebSite {
  const site = sites[template](options);
  const app = new Hono().use(bodyLimit({ maxSize: 32 * kilobyte })).all('*', (c) => site.fetch(c.req.raw));
  return { fetch: (request) => app.fetch(request) };
}

const digest = (text: string) => createHash('sha256').update(text).digest();
const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

const closed = () =>
  notice(
    404,
    'Esta copia está cerrada',
    'Las copias se cierran cuando nadie las usa durante un rato. Vuelve a la página de retos y pulsa «Abrir el reto»: tu respuesta sigue siendo la misma.',
  );
