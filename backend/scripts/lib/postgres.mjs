import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { root } from './env.mjs';

let dataDir = join(root, '.data/postgres');
const platform = process.platform === 'win32' ? 'windows' : process.platform;

async function pgCtl(...args) {
  const { pg_ctl } = await import(`@embedded-postgres/${platform}-${process.arch}`);
  return new Promise((resolve, reject) => {
    // Sin tuberías: el servidor las heredaría y este programa no podría terminar.
    const child = spawn(pg_ctl, ['-D', dataDir, ...args], { stdio: 'ignore', windowsHide: true });
    child.on('error', reject);
    child.on('exit', resolve);
  });
}

/**
 * Cambia al servidor de las pruebas, que tiene su propia carpeta, puerto y clave. Así las pruebas nunca
 * tocan la base configurada en `.env`, aunque sea un PostgreSQL externo.
 */
export function useTestServer() {
  dataDir = join(root, '.data/postgres-tests');
  const keyFile = `${dataDir}.key`;
  mkdirSync(join(root, '.data'), { recursive: true });
  if (!existsSync(keyFile))
    writeFileSync(keyFile, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  process.env.LOCAL_POSTGRES_PASSWORD = readFileSync(keyFile, 'utf8');
  process.env.DATABASE_OWNER_URL = 'postgres://postgres@127.0.0.1:54339/postgres';
}

const isRunning = async () => existsSync(join(dataDir, 'PG_VERSION')) && (await pgCtl('status')) === 0;

/** Dirección de administración del PostgreSQL local, para crear usuarios y bases. */
export function adminUrl(database = 'postgres') {
  const url = new URL(process.env.DATABASE_OWNER_URL);
  url.username = 'postgres';
  url.password = process.env.LOCAL_POSTGRES_PASSWORD;
  url.pathname = `/${database}`;
  return url.href;
}

/** Enciende el PostgreSQL del proyecto; la primera vez crea sus archivos en `.data/postgres`. */
export async function startPostgres() {
  if (await isRunning()) return { started: false };
  const port = Number(new URL(process.env.DATABASE_OWNER_URL).port);
  if (!existsSync(join(dataDir, 'PG_VERSION'))) {
    mkdirSync(join(root, '.data'), { recursive: true });
    // Solo se carga aquí porque deja vigilantes que avisan al cerrar cualquier programa.
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    await new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: process.env.LOCAL_POSTGRES_PASSWORD,
      authMethod: 'scram-sha-256',
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
    }).initialise();
  }
  const code = await pgCtl(
    '-w',
    '-l',
    `${dataDir}.log`,
    '-o',
    `-p ${port} -c listen_addresses=127.0.0.1`,
    'start',
  );
  if (code !== 0)
    throw new Error(`PostgreSQL no arrancó. Revisa ${dataDir}.log y que el puerto ${port} esté libre.`);
  return { started: true };
}

export async function stopPostgres() {
  if (await isRunning()) await pgCtl('-w', '-m', 'fast', 'stop');
}

/** Crea, si faltan, la base y los dos usuarios que indican las direcciones de conexión. */
export async function prepareDatabase({
  ownerUrl = process.env.DATABASE_OWNER_URL,
  appUrl = process.env.DATABASE_URL,
} = {}) {
  const owner = new URL(ownerUrl);
  const app = new URL(appUrl);
  const database = owner.pathname.slice(1);
  const client = new pg.Client({ connectionString: adminUrl() });
  await client.connect();
  try {
    for (const { username, password } of [owner, app]) {
      const name = client.escapeIdentifier(username);
      const exists = await client.query('select 1 from pg_roles where rolname = $1', [username]);
      await client.query(
        `${exists.rowCount ? 'alter' : 'create'} role ${name} login nosuperuser nobypassrls nocreatedb nocreaterole password ${client.escapeLiteral(password)}`,
      );
    }
    const exists = await client.query('select 1 from pg_database where datname = $1', [database]);
    if (!exists.rowCount) {
      const name = client.escapeIdentifier(database);
      await client.query(`create database ${name} owner ${client.escapeIdentifier(owner.username)}`);
      await client.query(`revoke all on database ${name} from public`);
      await client.query(`grant connect on database ${name} to ${client.escapeIdentifier(app.username)}`);
    }
  } finally {
    await client.end();
  }
}

/** Crea una base vacía con un nombre y unos usuarios que solo existen durante la prueba. */
export async function createTemporaryDatabase() {
  const name = `prueba_${randomBytes(4).toString('hex')}`;
  const url = (user) => {
    const base = new URL(process.env.DATABASE_OWNER_URL);
    base.username = `${name}_${user}`;
    base.password = randomBytes(16).toString('hex');
    base.pathname = `/${name}`;
    return base.href;
  };
  const [ownerUrl, appUrl] = [url('owner'), url('app')];
  await prepareDatabase({ ownerUrl, appUrl });
  return {
    ownerUrl,
    appUrl,
    appRole: `${name}_app`,
    drop: () => dropDatabase(name, [`${name}_owner`, `${name}_app`]),
  };
}

export async function dropDatabase(database, roles = []) {
  const client = new pg.Client({ connectionString: adminUrl() });
  await client.connect();
  try {
    await client.query(`drop database if exists ${client.escapeIdentifier(database)} with (force)`);
    for (const role of roles) await client.query(`drop role if exists ${client.escapeIdentifier(role)}`);
  } finally {
    await client.end();
  }
}
