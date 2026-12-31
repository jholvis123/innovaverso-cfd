// Guarda una copia de todas las organizaciones y sus archivos. Se puede usar con la plataforma encendida.
//   npm run backup
//   npm run backup -- --destino=D:/respaldos --conservar=14
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CopyProblem, completeCopies, copyName, createCopy } from './lib/copies.mjs';
import { copiesDir, filesDir } from './lib/env.mjs';
import { prepare } from './lib/services.mjs';

const { values } = parseArgs({ options: { destino: { type: 'string' }, conservar: { type: 'string' } } });
const keep = values.conservar === undefined ? null : Number(values.conservar);
if (keep !== null && !(Number.isInteger(keep) && keep > 0)) {
  console.error('--conservar necesita un número de copias, por ejemplo --conservar=14');
  process.exit(1);
}

const { stop } = await prepare({ ports: false });
try {
  const target = values.destino ? resolve(process.env.INIT_CWD ?? '.', values.destino) : copiesDir();
  const folder = join(target, copyName());
  const previous = (await completeCopies(target)).at(-1);
  const { manifest, missing } = await createCopy({
    ownerUrl: process.env.DATABASE_OWNER_URL,
    filesDir: filesDir(),
    folder,
    previous: previous && join(target, previous),
  });
  const { organizations, users, submissions } = manifest.tables;
  console.log(`\nCopia completa en ${folder}`);
  console.log(
    `Organizaciones: ${organizations.rows}. Cuentas: ${users.rows}. Envíos: ${submissions.rows}. Archivos: ${manifest.files.length}.`,
  );
  if (missing.length > 0)
    console.warn(`Faltaban ${missing.length} archivos en el disco y no entraron en la copia.`);
  console.log(
    'Lleva datos personales y las respuestas de los retos: guárdala en otro disco y en privado.\n' +
      'Guarda aparte backend/.env, que no va en la copia: de sus claves salen las respuestas de los retos web.',
  );

  if (keep !== null) {
    const old = (await completeCopies(target)).slice(0, -keep);
    for (const name of old) await rm(join(target, name), { recursive: true });
    if (old.length > 0) console.log(`Copias antiguas borradas: ${old.join(', ')}`);
  }
} catch (error) {
  console.error(error instanceof CopyProblem ? `\n${error.message}` : error);
  process.exitCode = 1;
} finally {
  await stop();
}
