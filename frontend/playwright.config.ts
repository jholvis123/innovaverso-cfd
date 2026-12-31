import { defineConfig } from '@playwright/test';

/** Usa una instancia de pruebas ya encendida: estos flujos crean organizaciones y usuarios. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_URL ?? 'http://localhost:3000',
    // En Windows usa el navegador Edge del sistema: no hay que descargar otro.
    ...(process.platform === 'win32' && { channel: 'msedge' }),
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    screenshot: 'only-on-failure',
  },
});
