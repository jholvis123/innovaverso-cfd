import type { ReactNode } from 'react';

/** Una línea de la ventana de un reto: un archivo, una pista, un enlace… */
export const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-line border-t py-2.5">{children}</div>
);
