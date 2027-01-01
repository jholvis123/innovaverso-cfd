import { serve } from '@hono/node-server';
import { z } from 'zod';
import { createChallengesApp } from './app.js';
import { stopPhp } from './own/php.js';
import { stopQueries } from './sql/sandbox.js';

const environment = z
  .object({
    CHALLENGES_HOST: z.string().default('127.0.0.1'),
    CHALLENGES_PORT: z.coerce.number().int(),
    CHALLENGES_PROTOCOL: z.enum(['http', 'https']),
    CHALLENGES_DOMAIN: z.string().min(1),
    CHALLENGES_SECRET: z.string().min(32),
    PROXY_HOPS: z.coerce.number().int().min(1).default(1),
  })
  .safeParse(process.env);
if (!environment.success)
  throw new Error(`Falta configurar los retos web:\n${z.prettifyError(environment.error)}`);

const settings = environment.data;
const domain = settings.CHALLENGES_DOMAIN;
const https = settings.CHALLENGES_PROTOCOL === 'https';
const { fetch } = createChallengesApp({
  domain,
  secret: settings.CHALLENGES_SECRET,
  // Con HTTPS hay un servidor delante; sin él, las visitas llegan directas.
  network: { https, proxyHops: https ? settings.PROXY_HOPS : 0 },
});
const server = serve({ fetch, port: settings.CHALLENGES_PORT, hostname: settings.CHALLENGES_HOST }, () =>
  console.log(`Retos web listos en ${settings.CHALLENGES_PROTOCOL}://<copia>.${domain}`),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    stopQueries();
    stopPhp();
    server.close(() => process.exit());
  });
