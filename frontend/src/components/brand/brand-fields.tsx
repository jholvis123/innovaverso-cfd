'use client';

import { ACCENTS, type Accent, accentLabels, THEMES, type Theme, themeLabels } from '@innovaverso/contracts';
import { ImageUp } from 'lucide-react';
import { useId } from 'react';
import { changeColor } from '@/components/effects/change-color';
import { Choices, FieldError } from '@/components/ui/field';
import { useBrand } from './theme';

export function AccentChoices({ value, onChange }: { value: Accent; onChange: (accent: Accent) => void }) {
  const { theme } = useBrand();
  return (
    <Choices
      legend="Color principal"
      value={value}
      onChange={(next) => changeColor(document.activeElement, theme === 'dark', () => onChange(next))}
      hint="Los cuatro colores están comprobados: el texto se lee bien en claro y en oscuro."
      options={ACCENTS.map((accent) => ({
        value: accent,
        label: accentLabels[accent],
        icon: (
          <span
            aria-hidden
            data-theme={theme}
            data-accent={accent}
            className="size-6.5 flex-none rounded-full bg-fill"
          />
        ),
      }))}
    />
  );
}

export function ThemeChoices({ value, onChange }: { value: Theme; onChange: (theme: Theme) => void }) {
  return (
    <Choices
      legend="Aspecto"
      value={value}
      onChange={(next) => changeColor(document.activeElement, next === 'dark', () => onChange(next))}
      hint="Es el que se ve al entrar. Cada persona puede cambiarlo para sí misma."
      options={THEMES.map((theme) => ({ value: theme, label: themeLabels[theme] }))}
    />
  );
}

const maxSize = 2 * 1024 * 1024;
const accepted = ['image/png', 'image/jpeg', 'image/webp'];

/** Motivo por el que un logotipo no se puede usar. La API lo vuelve a comprobar. */
export function logoProblem(file: File): string {
  if (!accepted.includes(file.type)) return 'Usa una imagen PNG, JPG o WebP.';
  return file.size > maxSize ? 'La imagen pesa más de 2 MB. Usa una más liviana.' : '';
}

export function LogoInput(props: {
  fileName: string | null;
  onPick: (file: File) => void;
  error?: string | undefined;
  disabled?: boolean;
}) {
  const { fileName, onPick, error, disabled } = props;
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 font-bold">Logotipo</div>
      <label
        htmlFor={id}
        className="flex min-h-13 items-center justify-center gap-2.5 rounded-[10px] border border-field border-dashed px-4 font-semibold hover:border-accent has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent"
      >
        <ImageUp aria-hidden className="size-5 flex-none" />
        <span className="min-w-0 wrap-anywhere">{fileName ?? 'Elegir una imagen'}</span>
        <input
          id={id}
          type="file"
          accept={accepted.join(',')}
          disabled={disabled}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Permite volver a elegir el mismo archivo después de un error.
            event.target.value = '';
            if (file) onPick(file);
          }}
        />
      </label>
      <p className="mt-1.5 text-muted text-note">
        PNG, JPG o WebP, de hasta 2 MB. Mejor con fondo transparente.
      </p>
      <FieldError>{error}</FieldError>
    </div>
  );
}
