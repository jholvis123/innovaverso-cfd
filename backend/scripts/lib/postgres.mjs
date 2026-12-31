import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { root } from './env.mjs';

const dataDir = join(root, process.env.VITEST ? '.data/postgres-tests' : '.data/postgres');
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
    throw new Error(`PostgreSQL no arrancó. Revisa .data/postgres.log y que el puerto ${port} esté libre.`);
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
