import { type ReactNode, useId } from 'react';

/** Elige un archivo del equipo. También se puede soltar encima. */
export function FilePicker(props: {
  icon: ReactNode;
  children: ReactNode;
  /** Tipos o extensiones que ofrece la ventana del navegador. */
  accept?: string;
  hint: ReactNode;
  disabled?: boolean | undefined;
  onPick: (file: File) => void;
}) {
  const { icon, children, accept, hint, disabled, onPick } = props;
  const id = useId();
  return (
    <>
      <label className="relative flex min-h-13 items-center justify-center gap-2.5 rounded-[10px] border border-field border-dashed px-4 py-2 font-semibold hover:border-accent has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent">
        {icon}
        <span role="status" className="min-w-0 wrap-anywhere">
          {children}
        </span>
        <input
          type="file"
          accept={accept}
          disabled={disabled}
          aria-describedby={id}
          // Sin esto, el navegador muestra «Ningún archivo seleccionado» al pasar por encima.
          title=""
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Permite volver a elegir el mismo archivo después de un error.
            event.target.value = '';
            if (file) onPick(file);
          }}
        />
      </label>
      <p id={id} className="mt-1.5 text-muted text-note">
        {hint}
      </p>
    </>
  );
}
