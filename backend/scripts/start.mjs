// Arranca lo que dejó preparado `npm run build`, en un solo servidor. Se detiene con Ctrl + C.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib/env.mjs';
import { migrate, next, prepare, runServices, webPort } from './lib/services.mjs';

const backendOnly = process.argv.includes('--backend');
if (!backendOnly && !existsSync(join(root, '../frontend/.next/BUILD_ID'))) {
  console.error('Falta preparar la plataforma. Ejecuta antes: npm run build');
  process.exit(1);
}
const database = await prepare({ backendOnly });
migrate();

const env = { NODE_ENV: 'production' };
runServices(
  [
    { name: 'api', env, args: ['api/dist/main.js'] },
    { name: 'retos', env, args: ['challenges/dist/node.js'] },
    ...(backendOnly
      ? []
      : [
          {
            name: 'web',
            env,
            cwd: '../frontend',
            args: [next, 'start', '-p', webPort(), '-H', 'localhost'],
          },
        ]),
  ],
  database.stop,
);
if (!backendOnly)
  console.log(`\nLa plataforma se abre en ${process.env.APP_PROTOCOL}://${process.env.APP_DOMAIN}\n`);
