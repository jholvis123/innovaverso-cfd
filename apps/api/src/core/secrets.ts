import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';

/** Letras y números que no se confunden al leerlos en voz alta o copiarlos de una pizarra. */
const readable = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código corto para inscribirse o unirse a un equipo. */
export const newCode = (length = 8): string =>
  Array.from({ length }, () => readable[randomInt(readable.length)]).join('');

/** Secreto de un enlace. En la base solo se guarda su huella. */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Texto fijo e imposible de adivinar que sale de una clave y un dato: 100 bits en minúsculas y números. */
export function derive(secret: string, data: string, length = 20): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  return Array.from(
    createHmac('sha256', secret).update(data).digest().subarray(0, length),
    (byte) => alphabet[byte & 31],
  ).join('');
}
