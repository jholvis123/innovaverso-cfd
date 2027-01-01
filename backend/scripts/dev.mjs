// Arranca todo para programar: base de datos, API, retos web y web. Se detiene con Ctrl + C.
import { migrate, next, prepare, runOnce, runServices, typescript, webPort } from './lib/services.mjs';

const backendOnly = process.argv.includes('--backend');
const database = await prepare({ backendOnly });
runOnce('tipos', [typescript, '-b']);
migrate();

runServices(
  [
    { name: 'tipos', args: [typescript, '-b', '--watch', '--preserveWatchOutput'] },
    {
      name: 'api',
      args: ['api/dist/main.js'],
      watch: ['api/dist', 'packages/contracts/dist', 'packages/sites/dist'],
    },
    {
      name: 'retos',
      args: ['challenges/dist/node.js'],
      watch: ['challenges/dist', 'packages/contracts/dist', 'packages/sites/dist', 'php-runner/dist'],
    },
    ...(backendOnly
      ? []
      : [
          {
            name: 'web',
            cwd: '../frontend',
            args: [next, 'dev', '-p', webPort(), '-H', 'localhost'],
          },
        ]),
  ],
  database.stop,
);
if (!backendOnly)
  console.log(`\nLa plataforma se abre en ${process.env.APP_PROTOCOL}://${process.env.APP_DOMAIN}\n`);
