'use client';

import { useEffect, useState } from 'react';

/** Un enlace escrito a mano puede traer un `%` suelto. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Lo que llega detrás de `#` en un enlace, que no viaja al servidor. Es `null` hasta que la página
 * carga y queda vacío si el enlace no trae nada. Con `secret`, además se quita de la dirección para
 * que no quede en el historial.
 */
export function useLinkHash({ secret = false } = {}): string | null {
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const { hash, pathname, search } = window.location;
      const text = decode(hash.slice(1));
      // Si el efecto se repite, la dirección ya está limpia: vale lo que se leyó antes.
      setValue((old) => text || (old ?? ''));
      if (secret && text) window.history.replaceState(null, '', pathname + search);
    };
    read();
    // Abrir otro enlace a esta misma página no la recarga.
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [secret]);
  return value;
}
