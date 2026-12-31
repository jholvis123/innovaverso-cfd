import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { Copies, copySchema } from './copies.js';
import { styles } from './site.js';

interface Options {
  /** Dominio de las copias, con su puerto si lo tiene: `retos.localhost:4100`. */
  domain: string;
  /** Clave que comparte con la API. */
  secret: string;
  copies?: Copies;
}

const headers = {
  'Content-Security-Policy':
    "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
  'Cache-Control': 'no-store',
};

/**
 * Servicio de los retos web. Cada copia vive en su propia dirección, en un dominio distinto al de la
 * plataforma: lo que pase dentro de una no llega a otra copia ni a las cuentas de nadie.
 */
export function createChallengesApp({ domain, secret, copies = new Copies() }: Options): Hono {
  const app = new Hono();
  app.use(bodyLimit({ maxSize: 32 * 1024 }));
  app.use(async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(headers)) c.res.headers.set(name, value);
  });

  app.use(async (c, next) => {
    const host = c.req.header('host') ?? '';
    // Fuera del dominio de las copias solo existe el control, para la API.
    if (host !== domain && !host.endsWith(`.${domain}`)) return next();
    const id = host.slice(0, -domain.length - 1);
    const site = /^[a-z2-7]{26}$/.test(id) ? copies.find(id) : null;
    if (site) return site.fetch(c.req.raw);
    if (c.req.path === '/estilos.css')
      return c.body(styles({ hue: 255 }), 200, { 'Content-Type': 'text/css; charset=utf-8' });
    return c.html(closedPage, 404);
  });

  const control = new Hono();
  control.use(async (c, next) => {
    if (!sameSecret(c.req.header('authorization') ?? '', `Bearer ${secret}`))
      return c.json({ error: 'forbidden' }, 403);
    await next();
  });
  control.put('/copies/:id{[a-z2-7]{26}}', async (c) => {
    const spec = copySchema.safeParse(await c.req.json().catch(() => null));
    if (!spec.success) return c.json({ error: 'invalid' }, 400);
    copies.open(c.req.param('id'), spec.data);
    return c.json({ open: copies.size });
  });

  return app.get('/health', (c) => c.json({ status: 'ok' })).route('/_control', control);
}

const digest = (text: string) => createHash('sha256').update(text).digest();
const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

const closedPage = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Esta copia está cerrada</title>
<link rel="stylesheet" href="/estilos.css"></head>
<body><header></header><main><h1>Esta copia está cerrada</h1>
<p>Las copias se cierran cuando nadie las usa durante un rato. Vuelve a la página de retos y pulsa «Abrir el reto»: tu respuesta sigue siendo la misma.</p></main><footer></footer></body>
</html>`;
