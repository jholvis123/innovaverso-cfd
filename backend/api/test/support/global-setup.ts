import type { TestProject } from 'vitest/node';
import {
  createTemporaryDatabase,
  startPostgres,
  stopPostgres,
  useTestServer,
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
  useTestServer();
  const { started } = await startPostgres();
  const { ownerUrl, appUrl, appRole, drop } = await createTemporaryDatabase();
  await migrate(ownerUrl, appRole);
  project.provide('ownerUrl', ownerUrl);
  project.provide('databaseUrl', appUrl);

  return async () => {
    await drop();
    if (started) await stopPostgres();
  };
}
