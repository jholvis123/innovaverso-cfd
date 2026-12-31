import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { completeCopies, copyName } from './copies.mjs';
import { copiesDir, root } from './env.mjs';

const firstHour = 3;
const kept = 14;
const halfHour = 30 * 60_000;

/** ¿Toca ya la copia de hoy? Desde las tres de la madrugada, si todavía no hay ninguna con esta fecha. */
export const isDue = (names, now) =>
  now.getHours() >= firstHour && !names.some((name) => name.slice(0, 10) === copyName(now).slice(0, 10));

/**
 * Guarda una copia al día mientras la plataforma está encendida: de madrugada o, si entonces estaba
 * apagada, al encenderla. Tienen carpeta propia y ahí se borran las antiguas: las hechas a mano no se tocan.
 */
export async function keepDailyCopies() {
  const folder = join(copiesDir(), 'diarias');
  for (;;) {
    if (isDue(await completeCopies(folder), new Date()))
      console.log(
        (await makeCopy(folder))
          ? `Copia de seguridad de hoy guardada en ${folder}`
          : 'La copia de seguridad de hoy falló. Se intentará otra vez en media hora.',
      );
    await wait(halfHour);
  }
}

/** En un programa aparte: comprimir los datos no frena a la plataforma, y si falla no la apaga. */
const makeCopy = (folder) =>
  new Promise((resolve) => {
    const args = ['scripts/backup.mjs', `--destino=${folder}`, `--conservar=${kept}`];
    const child = spawn(process.execPath, args, {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
      windowsHide: true,
    });
    child.once('error', () => resolve(false));
    child.once('exit', (code) => resolve(code === 0));
  });
