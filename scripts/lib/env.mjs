import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const envFile = join(root, '.env');

/** Carga `.env`. La primera vez lo crea con claves aleatorias. Las variables ya definidas tienen prioridad. */
export function loadEnv() {
  const created = !existsSync(envFile);
  if (created) {
    const example = readFileSync(join(root, '.env.example'), 'utf8');
    const settings = example.replace(
      /^([A-Z_]+=.*)<\w+>/gm,
      (_, before) => before + randomBytes(32).toString('hex'),
    );
    writeFileSync(envFile, settings.replace(/^#.*\n#.*\n\n/, ''), { mode: 0o600, flag: 'wx' });
  }
  process.loadEnvFile(envFile);
  return { created };
}
