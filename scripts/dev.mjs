// Arranca todo para programar: base de datos, API, retos web y web. Se detiene con Ctrl + C.
import { migrate, next, prepare, runOnce, runServices, typescript, webPort } from './lib/services.mjs';

const database = await prepare();
runOnce('tipos', [typescript, '-b']);
migrate();

runServices(
  [
    { name: 'tipos', args: [typescript, '-b', '--watch', '--preserveWatchOutput'] },
    { name: 'api', args: ['apps/api/dist/main.js'], watch: ['apps/api/dist', 'packages/contracts/dist'] },
    {
      name: 'retos',
      args: ['apps/challenges/dist/node.js'],
      watch: ['apps/challenges/dist', 'packages/contracts/dist'],
    },
    {
      name: 'web',
      cwd: 'apps/web',
      args: [next, 'dev', '-p', webPort(), '-H', 'localhost'],
    },
  ],
  database.stop,
);
console.log(`\nLa plataforma se abre en ${process.env.APP_PROTOCOL}://${process.env.APP_DOMAIN}\n`);
