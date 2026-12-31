'use client';

import { useOrg } from '@/components/org-context';

export function SiteFooter({ platformUrl }: { platformUrl: string }) {
  const { name, event } = useOrg();
  return (
    <footer className="mt-12 border-line border-t text-muted">
      <div className="wrap flex flex-wrap justify-between gap-x-6 gap-y-2 py-5 text-note">
        <span>
          {event.name}, de {name}
        </span>
        <a href={platformUrl} className="underline decoration-field underline-offset-4 hover:text-ink">
          Plataforma de retos de INNOVA VERSO
        </a>
      </div>
    </footer>
  );
}
