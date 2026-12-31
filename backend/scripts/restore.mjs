// Vuelve a dejar la plataforma como estaba en una copia. Tiene que estar apagada.
//   npm run restore -- 2026-12-31_18-30-00
//   npm run restore -- D:/respaldos/2026-12-31_18-30-00 --reemplazar
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { CopyProblem, copyName, createCopy, readCopy, restoreCopy } from './lib/copies.mjs';
import { copiesDir, filesDir, loadEnv } from './lib/env.mjs';
import { migrate, prepare, runOnce, typescript } from './lib/services.mjs';

const { values, positionals } = parseArgs({
  options: { reemplazar: { type: 'boolean', default: false } },
  allowPositionals: true,
});
const [chosen] = positionals;
if (!chosen) {
  console.error('Indica qué copia restaurar, por ejemplo: npm run restore -- 2026-12-31_18-30-00');
  process.exit(1);
}
loadEnv();
const named = join(copiesDir(), chosen);
const folder = existsSync(named) ? named : resolve(process.env.INIT_CWD ?? '.', chosen);

let stop;
try {
  const { createdAt } = await readCopy(folder);
  runOnce('tipos', [typescript, '-b']);
  ({ stop } = await prepare());
  migrate();

  const platform = { ownerUrl: process.env.DATABASE_OWNER_URL, filesDir: filesDir() };
  const accounts = await countAccounts(platform.ownerUrl);
  if (accounts > 0 && !values.reemplazar)
    throw new CopyProblem(
      `La plataforma ya tiene datos (cuentas: ${accounts}) y no se cambió nada.\n` +
        'Para sustituirlos por la copia, repite la orden con --reemplazar. Antes se guarda una copia de lo que hay ahora.',
    );
  if (accounts > 0) {
    const safety = join(copiesDir(), copyName());
    await createCopy({ ...platform, folder: safety });
    console.log(`\nLo que había queda guardado en ${safety}`);
  }
  const { tables, files } = await restoreCopy({ ...platform, folder });
  console.log(`\nRestaurada la copia del ${new Date(createdAt).toLocaleString('es-BO')}`);
  console.log(
    `Organizaciones: ${tables.organizations.rows}. Cuentas: ${tables.users.rows}. Envíos: ${tables.submissions.rows}. Archivos: ${files.length}.`,
  );
  console.log('Cada persona tiene que volver a entrar con su contraseña de siempre.');
} catch (error) {
  console.error(error instanceof CopyProblem ? `\n${error.message}` : error);
  process.exitCode = 1;
} finally {
  await stop?.();
}

async function countAccounts(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query('select count(*)::int as total from users');
    return rows[0].total;
  } finally {
    await client.end();
  }
}
