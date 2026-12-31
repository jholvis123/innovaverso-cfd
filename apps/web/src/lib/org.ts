import type { Accent, Theme } from '@innovaverso/contracts';
import { cookies, headers } from 'next/headers';
import 'server-only';
import { findOrg } from './server-api';

/** Dominio de la plataforma y dirección de cada organización. */
export const domain = process.env.APP_DOMAIN ?? 'localhost:3000';
export const protocol = process.env.APP_PROTOCOL ?? 'http';
export const platformUrl = `${protocol}://${domain}`;
export const orgUrl = (slug: string) => `${protocol}://${slug}.${domain}`;

/** Organización de la dirección que se visita, o `null` en la portada de la plataforma. */
export async function currentOrg() {
  const slug = (await headers()).get('x-org-slug');
  return slug ? findOrg(slug) : null;
}

/** Colores con los que se dibuja la página: los de la organización y el aspecto que eligió la persona. */
export async function currentBrand(): Promise<{ accent: Accent; theme: Theme }> {
  const org = await currentOrg();
  const chosen = (await cookies()).get('aspecto')?.value;
  const theme = chosen === 'light' || chosen === 'dark' ? chosen : (org?.theme ?? 'dark');
  return { accent: org?.accent ?? 'violet', theme };
}
