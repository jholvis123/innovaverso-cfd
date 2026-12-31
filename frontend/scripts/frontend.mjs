// La web solo usa los contratos y su propia configuración. No importa .env del backend.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const mode = process.argv[2];
if (!['dev', 'build', 'start'].includes(mode)) throw new Error('Usa dev, build o start.');
const web = join(import.meta.dirname, '..');
const local = join(web, '.env.local');
if (existsSync(local)) process.loadEnvFile(local);
// Un dominio propio no lleva puerto: ahí responde el servidor con HTTPS que va delante.
const port =
  process.env.WEB_PORT || new URL(`http://${process.env.APP_DOMAIN ?? 'localhost:3000'}`).port || '3000';
const run = (cwd, args) => {
  const result = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};
if (mode !== 'start') run(web, ['node_modules/typescript/bin/tsc', '-b', '../backend/packages/contracts']);
run(web, [
  join(web, 'node_modules/next/dist/bin/next'),
  mode,
  ...(mode === 'build' ? [] : ['-p', port, '-H', 'localhost']),
  // Los proxys guardan sus conexiones hasta dos minutos: si Next las cerrara antes, alguna petición fallaría.
  ...(mode === 'start' ? ['--keepAliveTimeout', '125000'] : []),
]);
