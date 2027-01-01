import { normalizeText } from '@innovaverso/contracts';
import { newCode } from '../core/secrets.js';

/**
 * Usuario corto y fácil de recordar: el nombre y el primer apellido, que en español suele ser la penúltima
 * palabra. «Ana María Quispe Rojas» → `ana.quispe`. Si ya está en uso, añade un número.
 */
export function makeUsername(name: string, taken: ReadonlySet<string>): string {
  const words = normalizeText(name)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const [first = 'persona', second] = words;
  const surname = words.length > 2 ? words.at(-2) : second;
  const base = [first, surname].filter(Boolean).join('.').slice(0, 26).replace(/\.$/, '');
  for (let number = base.length < 3 ? 10 : 1; ; number++) {
    const username = number === 1 ? base : `${base}${number}`;
    if (!taken.has(username)) return username;
  }
}

/** Contraseña que se puede copiar de una tarjeta sin confundirse: dos grupos de cuatro, en minúsculas. */
export const makePassword = (): string => `${newCode(4)}-${newCode(4)}`.toLowerCase();
