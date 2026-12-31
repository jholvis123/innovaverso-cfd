'use client';

import type { Accent, Theme } from '@innovaverso/contracts';
import { Moon, Sun } from 'lucide-react';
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
import { changeColor, prepareColor } from '@/components/effects/change-color';
import { SoundToggle } from '@/components/effects/sound';

interface Brand {
  accent: Accent;
  theme: Theme;
  toggleTheme: () => void;
}

const BrandContext = createContext<Brand | null>(null);

export function useBrand(): Brand {
  const brand = useContext(BrandContext);
  if (!brand) throw new Error('Falta BrandProvider');
  return brand;
}

const year = 60 * 60 * 24 * 365;

/** Colores de la organización y aspecto claro u oscuro. La elección de cada persona se guarda en su navegador. */
export function BrandProvider(props: { accent: Accent; theme: Theme; children: ReactNode }) {
  const { accent, children } = props;
  const [theme, setTheme] = useState(props.theme);
  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', next);
    // biome-ignore lint/suspicious/noDocumentCookie: Safari aún no ofrece Cookie Store en todas sus versiones
    document.cookie = `aspecto=${next}; path=/; max-age=${year}; samesite=lax`;
    setTheme(next);
  }, [theme]);
  const brand = useMemo(() => ({ accent, theme, toggleTheme }), [accent, theme, toggleTheme]);
  return <BrandContext value={brand}>{children}</BrandContext>;
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useBrand();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => prepareColor(button.current), 650);
    return () => clearTimeout(timer);
  }, []);
  const Icon = theme === 'dark' ? Sun : Moon;
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <SoundToggle />
      <button
        ref={button}
        type="button"
        onPointerEnter={(e) => prepareColor(e.currentTarget)}
        onClick={(e) => changeColor(e.currentTarget, theme === 'light', toggleTheme)}
        aria-label={theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro'}
        className="grid size-11 flex-none place-items-center rounded-full bg-soft hover:text-accent"
      >
        <Icon aria-hidden className="theme-icon size-5" />
      </button>
    </div>
  );
}
