import { serve } from '@hono/node-server';
import { z } from 'zod';
import { createChallengesApp } from './app.js';
import { stopQueries } from './sql/sandbox.js';

const environment = z
  .object({
    CHALLENGES_PORT: z.coerce.number().int(),
    CHALLENGES_DOMAIN: z.string().min(1),
    CHALLENGES_SECRET: z.string().min(32),
  })
  .safeParse(process.env);
if (!environment.success)
  throw new Error(`Falta configurar los retos web:\n${z.prettifyError(environment.error)}`);

const { CHALLENGES_PORT: port, CHALLENGES_DOMAIN: domain, CHALLENGES_SECRET: secret } = environment.data;
const server = serve({ fetch: createChallengesApp({ domain, secret }).fetch, port }, () =>
  console.log(`Retos web listos en http://<copia>.${domain}`),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    stopQueries();
    server.close(() => process.exit());
  });
