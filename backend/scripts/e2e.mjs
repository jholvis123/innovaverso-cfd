// Recorre la plataforma compilada con un navegador, como lo haría una persona. Usa datos desechables.
// Los argumentos pasan a Playwright, por ejemplo: npm run test:e2e -- accounts --headed
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { startDisposable } from './lib/disposable.mjs';
import { root } from './lib/env.mjs';

const { url, logFile, close } = await startDisposable();
const browser = spawn(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)],
  { cwd: join(root, '../frontend'), env: { ...process.env, E2E_URL: url }, stdio: 'inherit' },
);
browser.on('exit', (code) => {
  if (code !== 0) console.error(`\nLo que escribieron los programas quedó en ${logFile}`);
  close(code ?? 1);
});
