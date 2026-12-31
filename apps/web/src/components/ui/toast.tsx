'use client';

import { X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';

interface Toast {
  id: number;
  content: ReactNode;
}
type ShowToast = (content: ReactNode, options?: { sticky?: boolean }) => void;

const ToastContext = createContext<ShowToast | null>(null);
const visible = 5000;
const maxToasts = 3;

/** Muestra un aviso breve al pie de la pantalla. `sticky` lo deja hasta que se cierre. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('Falta ToastProvider');
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const close = useCallback((id: number) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);
  const show = useCallback<ShowToast>(
    (content, options) => {
      nextId.current += 1;
      const id = nextId.current;
      setToasts((list) => [...list.slice(1 - maxToasts), { id, content }]);
      if (!options?.sticky) setTimeout(() => close(id), visible);
    },
    [close],
  );
  const list = useMemo(
    () => (
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2.5 p-4 sm:p-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="animate-appear pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border border-line bg-soft py-2 pr-2 pl-5 font-semibold shadow-[0_12px_40px_rgb(0_0_0/.35)]"
          >
            <div className="min-w-0 wrap-anywhere">{toast.content}</div>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => close(toast.id)}
              className="grid size-10 flex-none place-items-center rounded-full hover:text-accent"
            >
              <X aria-hidden className="size-4.5" />
            </button>
          </div>
        ))}
      </div>
    ),
    [toasts, close],
  );
  return (
    <ToastContext value={show}>
      {children}
      {list}
    </ToastContext>
  );
}
