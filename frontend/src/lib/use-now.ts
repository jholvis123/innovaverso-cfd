'use client';

import { createContext, useContext, useEffect, useState } from 'react';

/** Milisegundos entre el reloj del servidor y el de este equipo. */
export const ClockContext = createContext(0);
export const useServerOffset = () => useContext(ClockContext);

/** Hora actual según el servidor. Empieza con la que trajo la página y se renueva cada segundo. */
export function useNow(initial: string, every = 1000): number {
  const offset = useServerOffset();
  const [now, setNow] = useState(() => Date.parse(initial));
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => setNow(Date.now() + offset);
    const sync = () => {
      clearInterval(timer);
      if (document.hidden) return;
      update();
      timer = setInterval(update, every);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [offset, every]);
  return now;
}
