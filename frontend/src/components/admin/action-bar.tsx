import type { ReactNode } from 'react';

/** Botones de un formulario largo, siempre a la vista en el pie de la pantalla. */
export function ActionBar(props: { status: ReactNode; error?: string | undefined; children: ReactNode }) {
  const { status, error, children } = props;
  return (
    <div
      data-action-bar
      className="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center justify-end gap-x-5 gap-y-2.5 border-line border-t bg-bg px-4 py-3 sm:-mx-8 sm:px-8"
    >
      <div className="mr-auto min-w-0">
        {error ? (
          <span role="alert" className="font-semibold text-bad">
            {error}
          </span>
        ) : (
          <span role="status" className="text-muted">
            {status}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </div>
  );
}
