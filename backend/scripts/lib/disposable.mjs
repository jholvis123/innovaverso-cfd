import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { loadEnv, root } from './env.mjs';
import { createTemporaryDatabase, startPostgres, stopPostgres, useTestServer } from './postgres.mjs';
import {
  compiledServices,
  migrate,
  requireBuild,
  requireFreePorts,
  runServices,
  webPort,
} from './services.mjs';

/**
 * Enciende la plataforma compilada con una base, unos archivos y unas claves que solo existen durante la
 * prueba. De `.env` toma únicamente los puertos. `close` la apaga y borra todo lo que se creó.
 */
export async function startDisposable() {
  requireBuild();
  loadEnv();
  const { API_PORT = '4000', CHALLENGES_PORT } = process.env;
  const port = webPort();
  await requireFreePorts([port, API_PORT, CHALLENGES_PORT]);

  useTestServer();
  const { started } = await startPostgres();
  const database = await createTemporaryDatabase();
  const filesDir = mkdtempSync(join(tmpdir(), 'innovaverso-'));
  const secret = () => randomBytes(32).toString('hex');
  Object.assign(process.env, {
    APP_PROTOCOL: 'http',
    APP_DOMAIN: `localhost:${port}`,
    AUTH_SECRET: secret(),
    DATABASE_URL: database.appUrl,
    DATABASE_OWNER_URL: database.ownerUrl,
    FILES_DIR: filesDir,
    CHALLENGES_PROTOCOL: 'http',
    CHALLENGES_DOMAIN: `retos.localhost:${CHALLENGES_PORT}`,
    CHALLENGES_CONTROL_URL: `http://127.0.0.1:${CHALLENGES_PORT}`,
    CHALLENGES_SECRET: secret(),
    ANSWERS_SECRET: secret(),
    // Cada prueba crea su organización, y todas salen de la misma conexión.
    NEW_PAGES_PER_HOUR: '1000',
  });
  migrate();

  const logFile = join(root, '.data/pruebas.log');
  const log = createWriteStream(logFile);
  const close = runServices(
    compiledServices(),
    async () => {
      await database.drop();
      rmSync(filesDir, { recursive: true, force: true });
      if (started) await stopPostgres();
    },
    (line) => log.write(`${line}\n`),
  );

  const url = `http://localhost:${port}`;
  const apiUrl = `http://127.0.0.1:${API_PORT}`;
  // La portada necesita la web, la API y la base: si responde, está todo encendido.
  for (let attempt = 0; !(await responds(url)); attempt++) {
    if (attempt === 300) {
      console.error(`La plataforma no respondió en un minuto. Revisa ${logFile}`);
      await close(1);
    }
    await wait(200);
  }
  return { url, apiUrl, logFile, close };
}

const responds = (url) =>
  fetch(url).then(
    (response) => response.ok,
    () => false,
  );
