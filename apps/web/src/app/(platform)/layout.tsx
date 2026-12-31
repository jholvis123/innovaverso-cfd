import type { SessionInfo } from '@innovaverso/contracts';
import type { ReactNode } from 'react';
import { PlatformHeader } from '@/components/platform/platform-header';
import { fetchApi } from '@/lib/server-api';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const { user } = await fetchApi<SessionInfo>('/session');
  return (
    <div className="flex min-h-dvh flex-col">
      <PlatformHeader userName={user?.name ?? null} />
      <main id="contenido" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <footer className="border-line border-t">
        <p className="wrap py-5 text-muted text-note">Plataforma de retos de INNOVA VERSO</p>
      </footer>
    </div>
  );
}
