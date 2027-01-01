import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, link, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import pg from 'pg';

const version = 1;
const batchSize = 1000;
/** Duran minutos u horas: no se guardan, así una copia robada no lleva ninguna sesión abierta. */
const temporaryTables = new Set(['attempt_counters', 'sessions', 'verifications']);

/** Un problema que quien administra puede resolver leyendo el mensaje. */
export class CopyProblem extends Error {}

const dataPath = (folder, table) => join(folder, 'datos', `${table}.jsonl.gz`);
const filePath = (folder, key) => join(folder, 'archivos', key);

/** Cada copia es una carpeta con la fecha y la hora de este equipo: así se ordenan solas. */
export function copyName(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-');
}

/** Nombres de las copias terminadas que hay en una carpeta, de la más antigua a la más reciente. */
export async function completeCopies(folder) {
  const names = await readdir(folder).catch(() => []);
  return names
    .filter((name) => /^\d{4}(-\d\d){2}_\d\d(-\d\d){2}$/.test(name))
    .filter((name) => existsSync(join(folder, name, 'copia.json')))
    .sort();
}

/**
 * Guarda en una carpeta nueva todas las organizaciones, con sus cuentas y archivos. La plataforma puede
 * seguir en uso: todas las tablas se leen como estaban en un mismo instante. Los archivos que ya estén
 * en la copia `previous` se comparten con ella, para no ocupar el disco con cada copia.
 */
export async function createCopy({ ownerUrl, filesDir, folder, previous }) {
  await mkdir(dirname(folder), { recursive: true });
  // Falla si ya existe: nunca se escribe encima de otra copia.
  await mkdir(folder, { mode: 0o700 });
  try {
    const manifest = { version, createdAt: new Date().toISOString(), migrations: [], tables: {}, files: [] };
    const keys = await withDatabase(ownerUrl, async (client) => {
      await client.query('begin isolation level repeatable read read only');
      manifest.migrations = await appliedMigrations(client);
      await mkdir(join(folder, 'datos'));
      for (const table of await tablesInOrder(client)) {
        if (temporaryTables.has(table)) continue;
        const path = dataPath(folder, table);
        const rows = await saveTable(client, table, path);
        manifest.tables[table] = { rows, sha256: await hashOf(path) };
      }
      return storedKeys(client);
    });

    const earlier = previous ? JSON.parse(await readFile(join(previous, 'copia.json'), 'utf8')).files : [];
    const known = new Map(earlier.map(({ key, sha256 }) => [key, sha256]));
    const missing = [];
    for (const key of keys) {
      const target = filePath(folder, key);
      await mkdir(dirname(target), { recursive: true });
      // Un archivo nunca cambia: sirve el de la copia anterior, con otro nombre para el mismo contenido.
      // Si no se puede compartir o se dañó, se toma otra vez de la plataforma.
      if (known.has(key)) await link(filePath(previous, key), target).catch(() => {});
      let sha256 = await hashOf(target);
      if (!sha256 || sha256 !== known.get(key)) {
        await rm(target, { force: true });
        try {
          await copyFile(join(filesDir, key), target);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          missing.push(key);
          continue;
        }
        sha256 = await hashOf(target);
      }
      manifest.files.push({ key, sha256 });
    }
    // Va al final: una carpeta sin este archivo es una copia que no llegó a terminar.
    await writeFile(join(folder, 'copia.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return { manifest, missing };
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}

/** Lee una copia y comprueba, archivo por archivo, que no le falte nada ni haya cambiado. */
export async function readCopy(folder) {
  const text = await readFile(join(folder, 'copia.json'), 'utf8').catch(() => null);
  if (!text) throw new CopyProblem(`No hay una copia completa en ${folder}`);
  const manifest = JSON.parse(text);
  if (manifest.version !== version)
    throw new CopyProblem('La copia tiene un formato que esta versión de la plataforma no conoce.');
  const check = async (path, sha256) => {
    if ((await hashOf(path)) !== sha256)
      throw new CopyProblem(`La copia está dañada: falta o cambió ${path}`);
  };
  for (const [table, { sha256 }] of Object.entries(manifest.tables))
    await check(dataPath(folder, table), sha256);
  for (const { key, sha256 } of manifest.files) {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(key))
      throw new CopyProblem(`La copia nombra un archivo no válido: ${key}`);
    await check(filePath(folder, key), sha256);
  }
  return manifest;
}

/**
 * Sustituye todo lo que hay en la base por lo que trae la copia, con sus archivos. Es todo o nada: si
 * algo falla, la plataforma queda como estaba. Tiene que estar apagada.
 */
export async function restoreCopy({ ownerUrl, filesDir, folder }) {
  const manifest = await readCopy(folder);
  const replaced = await withDatabase(ownerUrl, async (client) => {
    if (`${await appliedMigrations(client)}` !== `${manifest.migrations}`)
      throw new CopyProblem(
        'La copia es de otra versión de la plataforma. Restáurala con el código de esa fecha y actualiza después.',
      );
    // Cada archivo tiene un nombre irrepetible: añadirlos antes no estropea lo que hay.
    for (const { key, sha256 } of manifest.files) {
      const target = join(filesDir, key);
      if ((await hashOf(target)) === sha256) continue;
      await mkdir(dirname(target), { recursive: true });
      await copyFile(filePath(folder, key), target);
    }
    await client.query('begin');
    const before = await storedKeys(client);
    const tables = await tablesInOrder(client);
    await client.query(`truncate ${tables.map(pg.escapeIdentifier).join(', ')}`);
    for (const table of tables) {
      const expected = manifest.tables[table]?.rows ?? 0;
      const loaded = expected > 0 ? await loadTable(client, table, dataPath(folder, table)) : 0;
      if (loaded !== expected)
        throw new CopyProblem(`En «${table}» entraron ${loaded} filas de ${expected}. No se cambió nada.`);
    }
    await client.query('commit');
    return before;
  });
  const kept = new Set(manifest.files.map(({ key }) => key));
  for (const key of replaced) if (!kept.has(key)) await rm(join(filesDir, key), { force: true });
  return manifest;
}

async function withDatabase(connectionString, work) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await work(client);
  } finally {
    // Cerrar sin confirmar deshace lo que quedara a medias.
    await client.end();
  }
}

async function appliedMigrations(client) {
  const { rows } = await client.query("select to_regclass('drizzle.__drizzle_migrations') as name");
  if (!rows[0].name) throw new CopyProblem('La base todavía está vacía: enciende antes la plataforma.');
  const applied = await client.query('select hash from drizzle.__drizzle_migrations order by id');
  return applied.rows.map((row) => row.hash);
}

/**
 * Archivos que la base menciona. Las columnas con el nombre de un archivo terminan en `_key`: se buscan
 * en vez de escribirlas aquí, así la copia también sirve con una base que todavía no se actualizó.
 */
async function storedKeys(client) {
  const columns = await client.query(
    `select table_name as "table", column_name as "column" from information_schema.columns
     where table_schema = 'public' and column_name like '%\\_key'`,
  );
  const keys = [];
  for (const { table, column } of columns.rows) {
    const [from, name] = [table, column].map(pg.escapeIdentifier);
    const { rows } = await client.query(`select ${name} as key from ${from} where ${name} is not null`);
    keys.push(...rows.map((row) => row.key));
  }
  return keys;
}

/** Tablas en el orden en que se pueden llenar: antes van aquellas a las que apuntan las demás. */
async function tablesInOrder(client) {
  const { rows } = await client.query(`
    select c.relname::text as name,
      coalesce(array_agg(target.relname::text) filter (where target.oid <> c.oid), '{}') as needs
    from pg_class c
    left join pg_constraint link on link.conrelid = c.oid and link.contype = 'f'
    left join pg_class target on target.oid = link.confrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    group by c.oid, c.relname
    order by c.relname`);
  const pending = new Map(rows.map(({ name, needs }) => [name, needs]));
  const ordered = [];
  while (pending.size > 0) {
    const ready = [...pending].filter(([, needs]) => !needs.some((name) => pending.has(name)));
    if (ready.length === 0) throw new Error('Hay tablas que dependen unas de otras en círculo.');
    for (const [name] of ready) {
      ordered.push(name);
      pending.delete(name);
    }
  }
  return ordered;
}

/** Una fila por línea, de mil en mil para no cargar la tabla entera en memoria. */
async function saveTable(client, table, path) {
  let saved = 0;
  async function* lines() {
    const name = pg.escapeIdentifier(table);
    await client.query(`declare filas no scroll cursor for select to_jsonb(t)::text as line from ${name} t`);
    for (;;) {
      const { rows } = await client.query(`fetch ${batchSize} from filas`);
      if (rows.length === 0) break;
      saved += rows.length;
      yield `${rows.map((row) => row.line).join('\n')}\n`;
    }
    await client.query('close filas');
  }
  await pipeline(Readable.from(lines()), createGzip(), createWriteStream(path));
  return saved;
}

async function loadTable(client, table, path) {
  const { rows } = await client.query(
    `select attname::text as name from pg_attribute
     where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = ''`,
    [`public.${pg.escapeIdentifier(table)}`],
  );
  const name = pg.escapeIdentifier(table);
  const columns = rows.map((column) => pg.escapeIdentifier(column.name)).join(', ');
  let loaded = 0;
  const insert = async (lines) => {
    const { rowCount } = await client.query(
      `insert into ${name} (${columns}) select ${columns} from jsonb_populate_recordset(null::${name}, $1::jsonb)`,
      [`[${lines.join(',')}]`],
    );
    loaded += rowCount;
  };
  await pipeline(createReadStream(path), createGunzip(), async (stream) => {
    let lines = [];
    // Se separa a mano: el lector de líneas de Node también corta en caracteres que un texto puede traer.
    let rest = '';
    for await (const text of stream.setEncoding('utf8')) {
      const parts = (rest + text).split('\n');
      rest = parts.pop();
      for (const line of parts) lines.push(line);
      if (lines.length < batchSize) continue;
      await insert(lines);
      lines = [];
    }
    if (lines.length > 0) await insert(lines);
  });
  return loaded;
}

/** Huella del contenido, o `null` si el archivo no existe. */
async function hashOf(path) {
  const hash = createHash('sha256');
  try {
    await pipeline(createReadStream(path), hash);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return hash.digest('hex');
}
