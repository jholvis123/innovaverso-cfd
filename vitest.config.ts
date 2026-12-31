import { defineConfig } from 'vitest/config';

// Las pruebas usan el código compilado (`tsc -b`): es exactamente el que se ejecuta.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'contratos', include: ['packages/contracts/test/**/*.test.ts'] } },
      { test: { name: 'retos', include: ['apps/challenges/test/**/*.test.ts'] } },
      {
        test: {
          name: 'api',
          include: ['apps/api/test/**/*.test.ts'],
          globalSetup: 'apps/api/test/support/global-setup.ts',
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
