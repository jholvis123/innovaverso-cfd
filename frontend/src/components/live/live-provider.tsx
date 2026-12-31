'use client';

import type { LiveMessage } from '@innovaverso/contracts';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '@/lib/api';

type Handler = (message: LiveMessage) => void;
interface Live {
  /** `refresh` se llama al recuperar la conexión: pudo perderse algún aviso. */
  subscribe: (handler: Handler, refresh: () => void) => () => void;
}

const LiveContext = createContext<Live | null>(null);

/**
 * Avisos en vivo del evento. Solo la pestaña que se está mirando mantiene la conexión: los navegadores
 * admiten pocas por sitio, y varias pestañas abiertas dejarían la página sin responder.
 */
export function LiveProvider(props: { path: string | null; children: ReactNode }) {
  const { path, children } = props;
  const listeners = useRef(new Set<{ handler: Handler; refresh: () => void }>());

  useEffect(() => {
    if (!path) return;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let missed = false;

    const open = () => {
      clearTimeout(retry);
      if (source || document.hidden) return;
      source = new EventSource(path);
      source.onopen = () => {
        if (missed) for (const listener of listeners.current) listener.refresh();
        missed = false;
      };
      source.onmessage = (event) => {
        if (!event.data) return;
        const message: LiveMessage = JSON.parse(event.data);
        for (const listener of [...listeners.current]) listener.handler(message);
      };
      source.onerror = () => {
        missed = true;
        // El navegador reintenta solo, salvo cuando el servidor rechaza la conexión.
        if (source?.readyState !== EventSource.CLOSED) return;
        close();
        retry = setTimeout(open, 15_000 + Math.random() * 15_000);
      };
    };
    const close = () => {
      source?.close();
      source = null;
    };
    const onVisibility = () => {
      if (!document.hidden) return open();
      if (source) missed = true;
      close();
    };

    open();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisibility);
      close();
    };
  }, [path]);

  const live = useMemo<Live>(
    () => ({
      subscribe: (handler, refresh) => {
        const listener = { handler, refresh };
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [],
  );
  return <LiveContext value={live}>{children}</LiveContext>;
}

/** Reacciona a los avisos en vivo. */
export function useLive(handler: Handler, refresh: () => void = () => {}): void {
  const live = useContext(LiveContext);
  const latest = useRef({ handler, refresh });
  useEffect(() => {
    latest.current = { handler, refresh };
  });
  useEffect(
    () =>
      live?.subscribe(
        (message) => latest.current.handler(message),
        () => latest.current.refresh(),
      ),
    [live],
  );
}

/**
 * Datos que se renuevan solos. Empieza con lo que trajo el servidor y vuelve a pedirlos cuando llega uno
 * de los avisos indicados, con una pausa al azar para que no pregunten todos los navegadores a la vez.
 */
export function useLiveData<T>(
  path: string | null,
  initial: T,
  types: readonly LiveMessage['type'][],
): [data: T, reload: () => Promise<void>] {
  const [data, setData] = useState(initial);
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setData(initial);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const revision = useRef(0);

  const reload = useCallback(async () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!path) return;
    const request = ++revision.current;
    try {
      const fresh = await api.get<T>(path);
      if (request === revision.current) setData(fresh);
    } catch {
      // Conserva los datos hasta el próximo aviso si se interrumpe la conexión.
    }
  }, [path]);
  const soon = () => {
    if (path) timer.current ??= setTimeout(reload, 300 + Math.random() * 1200);
  };
  useLive((message) => types.includes(message.type) && soon(), soon);
  // biome-ignore lint/correctness/useExhaustiveDependencies: invalida las peticiones al recibir datos del servidor
  useEffect(
    () => () => {
      revision.current++;
      clearTimeout(timer.current);
      timer.current = undefined;
    },
    [path, initial],
  );
  return [data, reload];
}
