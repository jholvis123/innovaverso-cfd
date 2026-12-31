import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const envFile = join(root, '.env');
/** Carpeta de los archivos de los retos y logotipos, que `.env` puede poner en otro disco. */
export const filesDir = () => resolve(root, process.env.FILES_DIR);

/** Carpeta de las copias de seguridad, que también puede estar en otro disco. */
export const copiesDir = () => resolve(root, process.env.BACKUPS_DIR ?? '.data/copias');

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
