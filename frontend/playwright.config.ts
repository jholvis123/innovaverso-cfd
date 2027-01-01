import { defineConfig } from '@playwright/test';

/**
 * Desde la raíz, `npm run test:e2e` enciende una plataforma desechable y ejecuta estas pruebas contra ella.
 * Sin ese guion usan la que indique `E2E_URL`: ojo, crean organizaciones y usuarios.
 */
export default defineConfig({
  testDir: 'e2e',
  // Cada prueba crea su propia organización: pueden ir a la vez.
  fullyParallel: true,
  workers: 3,
  // Una de las pruebas crea un archivo de 100 MB: solo se guarda lo que ayude a entender un fallo.
  preserveOutput: 'failures-only',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_URL ?? 'http://localhost:3000',
    // En Windows usa el navegador Edge del sistema: no hay que descargar otro.
    ...(process.platform === 'win32' && { channel: 'msedge' }),
    // Un botón que no aparece se sabe pronto, sin gastar todo el tiempo de la prueba.
    actionTimeout: 20_000,
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    screenshot: 'only-on-failure',
  },
});
