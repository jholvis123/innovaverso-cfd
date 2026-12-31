import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { root } from '../../../scripts/lib/env.mjs';
import {
  dropDatabase,
  prepareDatabase,
  startPostgres,
  stopPostgres,
} from '../../../scripts/lib/postgres.mjs';
import { migrate } from '../../dist/database/migrate.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
    ownerUrl: string;
  }
}

/** Cada ejecución usa una base nueva, con usuarios propios, y la borra al terminar. */
export default async function setup(project: TestProject) {
  // Las pruebas nunca administran la base configurada en .env, aunque use PostgreSQL externo.
  const key = join(root, '.data/postgres-tests.key');
  mkdirSync(join(root, '.data'), { recursive: true });
  if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  process.env.LOCAL_POSTGRES_PASSWORD = readFileSync(key, 'utf8');
  process.env.DATABASE_OWNER_URL = 'postgres://postgres@127.0.0.1:54339/postgres';
  const { started } = await startPostgres();
  const name = `prueba_${randomBytes(4).toString('hex')}`;
  const url = (user: string) => {
    const base = new URL(process.env.DATABASE_OWNER_URL!);
    base.username = `${name}_${user}`;
    base.password = randomBytes(16).toString('hex');
    base.pathname = `/${name}`;
    return base.href;
  };
  const ownerUrl = url('owner');
  const databaseUrl = url('app');
  await prepareDatabase({ ownerUrl, appUrl: databaseUrl });
  await migrate(ownerUrl, `${name}_app`);
  project.provide('ownerUrl', ownerUrl);
  project.provide('databaseUrl', databaseUrl);

  return async () => {
    await dropDatabase(name, [`${name}_owner`, `${name}_app`]);
    if (started) await stopPostgres();
  };
}
