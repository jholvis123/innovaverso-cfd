'use client';

import type { LiveMessage, LiveNotice } from '@innovaverso/contracts';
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

type Handler = (message: LiveNotice) => void;
interface Live {
  /** `refresh` se llama al recuperar la conexión: pudo perderse algún aviso. */
  subscribe: (handler: Handler, refresh: () => void) => () => void;
}

const LiveContext = createContext<Live | null>(null);

/** Un corte afecta a todos a la vez: al volver, cada navegador se pone al día en un momento distinto. */
const catchUpWait = 5000;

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
    let catchUp: ReturnType<typeof setTimeout> | undefined;
    /** Plazo para ponerse al día al volver; `null` si no se perdió nada. */
    let missed: number | null = null;

    const open = () => {
      clearTimeout(retry);
      if (source || document.hidden) return;
      source = new EventSource(path);
      source.onopen = () => {
        if (missed === null) return;
        clearTimeout(catchUp);
        catchUp = setTimeout(() => {
          for (const listener of [...listeners.current]) listener.refresh();
        }, Math.random() * missed);
        missed = null;
      };
      source.onmessage = (event) => {
        if (!event.data) return;
        const message: LiveNotice = JSON.parse(event.data);
        for (const listener of [...listeners.current]) listener.handler(message);
      };
      source.onerror = () => {
        missed = catchUpWait;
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
      // Quien vuelve a la pestaña la está mirando: se pone al día enseguida.
      if (source) missed ??= 0;
      close();
    };

    open();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(retry);
      clearTimeout(catchUp);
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

/** Un acierto cambia el marcador: no hace falta esperarlo aparte. */
type Topic = Exclude<LiveMessage['type'], 'solve'>;
const topicOf = ({ type }: LiveMessage): Topic => (type === 'solve' ? 'scoreboard' : type);

/**
 * Datos que se renuevan solos. Empieza con lo que trajo el servidor y vuelve a pedirlos cuando llega uno
 * de los avisos indicados, en algún momento al azar del plazo que da el aviso: así no preguntan todos los
 * navegadores a la vez. `longest` acorta ese plazo donde la espera se nota más.
 */
export function useLiveData<T>(
  path: string | null,
  initial: T,
  topics: readonly Topic[],
  longest = Number.POSITIVE_INFINITY,
): [data: T, reload: () => Promise<void>] {
  const [data, setData] = useState(initial);
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setData(initial);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const due = useRef(Number.POSITIVE_INFINITY);
  const revision = useRef(0);

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    due.current = Number.POSITIVE_INFINITY;
  }, []);
  const reload = useCallback(async () => {
    cancel();
    if (!path) return;
    const request = ++revision.current;
    try {
      const fresh = await api.get<T>(path);
      if (request === revision.current) setData(fresh);
    } catch {
      // Conserva los datos hasta el próximo aviso si se interrumpe la conexión.
    }
  }, [path, cancel]);
  const soon = (within: number) => {
    const wait = 300 + Math.random() * Math.min(within, longest);
    // Varios avisos seguidos se juntan en una sola consulta: la que toque antes.
    if (!path || performance.now() + wait >= due.current) return;
    cancel();
    due.current = performance.now() + wait;
    timer.current = setTimeout(reload, wait);
  };
  useLive(
    (message) => topics.includes(topicOf(message)) && soon(message.within),
    () => soon(1000),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: invalida las peticiones al recibir datos del servidor
  useEffect(
    () => () => {
      revision.current++;
      cancel();
    },
    [path, initial],
  );
  return [data, reload];
}
