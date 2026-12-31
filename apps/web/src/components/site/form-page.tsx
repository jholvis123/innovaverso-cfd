import type { ReactNode } from 'react';
import { Sky } from '@/components/brand/sky';

/** Página con un formulario corto al centro: entrar, inscribirse, cambiar la contraseña. */
export function FormPage(props: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  below?: ReactNode;
}) {
  const { title, intro, children, below } = props;
  return (
    <div className="relative overflow-hidden">
      <Sky aside className="h-105" />
      <div className="wrap relative py-10 sm:py-16">
        <div className="mx-auto max-w-[480px]">
          <h1 className="display text-[34px] leading-[1.1] sm:text-[42px]">{title}</h1>
          {intro && <div className="mt-2.5 text-muted">{intro}</div>}
          <div className="mt-6 rounded-[18px] border border-line bg-panel p-5 sm:p-7">{children}</div>
          {below && <div className="mt-5">{below}</div>}
        </div>
      </div>
    </div>
  );
}
