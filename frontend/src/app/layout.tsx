import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { BrandProvider } from '@/components/brand/theme';
import { SoundProvider } from '@/components/effects/sound';
import { ToastProvider } from '@/components/ui/toast';
import { currentBrand, currentOrg, orgUrl, platformUrl } from '@/lib/org';

export async function generateMetadata(): Promise<Metadata> {
  const org = await currentOrg();
  const name = org?.name ?? 'INNOVA VERSO';
  return {
    metadataBase: new URL(org ? orgUrl(org.slug) : platformUrl),
    robots: { index: false, follow: false },
    title: {
      default: org ? `${org.event.name} | ${name}` : 'Retos CTF | INNOVA VERSO',
      template: `%s | ${name}`,
    },
    description: org
      ? `Página de retos de ciberseguridad de ${name}.`
      : 'Crea la página de retos de ciberseguridad de tu empresa, instituto, colegio o universidad.',
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { accent, theme } = await currentBrand();
  return (
    <html lang="es" data-accent={accent} data-theme={theme}>
      <head>
        <meta name="color-scheme" content={theme} />
      </head>
      <body>
        <a
          href="#contenido"
          className="fixed top-3 left-3 z-50 -translate-y-20 rounded-[10px] bg-fill px-5 py-3 font-semibold text-white focus:translate-y-0"
        >
          Ir al contenido
        </a>
        <BrandProvider accent={accent} theme={theme}>
          <SoundProvider>
            <ToastProvider>{children}</ToastProvider>
          </SoundProvider>
        </BrandProvider>
      </body>
    </html>
  );
}
