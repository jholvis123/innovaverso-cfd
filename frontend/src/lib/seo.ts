import type { Metadata } from 'next';
import { orgUrl, platformUrl } from './org';

/** Solo las portadas y el asistente público tienen URL canónica. */
export function publicMetadata(title: string, description: string, url: string): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { type: 'website', locale: 'es_BO', siteName: 'INNOVA VERSO', title, description, url },
    twitter: { card: 'summary', title, description },
  };
}

export const landing = publicMetadata(
  'Retos CTF de ciberseguridad para equipos y centros educativos | INNOVA VERSO',
  'Organiza una competición de ciberseguridad con retos CTF, equipos y marcador en vivo. Personaliza tu página para colegios, universidades o empresas.',
  platformUrl,
);

export const eventMetadata = (slug: string, name: string, event: string) =>
  publicMetadata(
    `${event} | ${name}`,
    `Consulta las fechas y cómo participar en ${event}, el evento de retos de ciberseguridad de ${name}.`,
    orgUrl(slug),
  );
