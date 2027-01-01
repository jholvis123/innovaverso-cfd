'use client';

import { type RefObject, useEffect, useState } from 'react';

const question = 'Tienes cambios sin guardar. ¿Quieres salir y perderlos?';

/** Pregunta antes de perder lo que se escribió: al cerrar, al recargar o al ir a otra página. */
function useUnsavedWarning(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest('a');
      if (!link?.href) return;
      const staysHere = link.target || link.hasAttribute('download');
      if (staysHere || event.ctrlKey || event.metaKey || event.shiftKey || window.confirm(question)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('click', onClick, true);
    };
  }, [unsaved]);
}

/** Datos de un formulario largo que se guarda con un botón. */
export function useDraft<T extends object>(initial: T | (() => T), alsoUnsaved = false) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(values);
  const unsaved = alsoUnsaved || JSON.stringify(values) !== JSON.stringify(saved);
  useUnsavedWarning(unsaved);
  const change = (changes: Partial<T>) => setValues((old) => ({ ...old, ...changes }));
  return {
    values,
    unsaved,
    change,
    /** Un dato que se guardó aparte, con su propio botón. El resto sigue como estaba. */
    changeSaved: (changes: Partial<T>) => {
      change(changes);
      setSaved((old) => ({ ...old, ...changes }));
    },
    /** Lo que quedó guardado pasa a ser el punto de partida. */
    markSaved: (next: T) => {
      setValues(next);
      setSaved(next);
    },
    discard: () => setValues(saved),
  };
}

/** Errores de cada campo. Al aparecer, el foco va al primero que hay que corregir. */
export function useFieldErrors(form: RefObject<HTMLElement | null>) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (Object.keys(errors).length > 0)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors, form]);
  return [errors, setErrors] as const;
}
