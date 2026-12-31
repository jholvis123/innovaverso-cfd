/** Ruta interna a la que volver después de entrar. Nunca lleva a otra dirección. */
export function safePath(path: string | null | undefined, fallback = '/'): string {
  if (!path?.startsWith('/')) return fallback;
  const base = 'http://interno';
  if (!URL.canParse(path, base)) return fallback;
  const url = new URL(path, base);
  return url.origin === base ? url.pathname + url.search : fallback;
}
