import 'server-only';
import type { ApiErrorBody, OrgProfile, PackItem, Role, Viewer } from '@innovaverso/contracts';
import { hasRole } from '@innovaverso/contracts';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

export const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000';

/** Catálogo público común: nunca se reenvían cookies ni información de una organización. */
export async function starterPack(): Promise<PackItem[]> {
  const response = await fetch(`${apiUrl}/api/v1/starter-pack`, { next: { revalidate: 3600 } });
  if (!response.ok) throw new Error('No se pudo cargar el catálogo de retos.');
  return response.json();
}

export class ApiFailure extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.message);
  }
}

/** Pide datos a la API en nombre de quien visita la página. */
export async function fetchApi<T>(path: string): Promise<T> {
  const incoming = await headers();
  const forwarded = new Headers({ 'x-forwarded-host': incoming.get('host') ?? '' });
  for (const name of ['cookie', 'x-forwarded-for']) {
    const value = incoming.get(name);
    if (value) forwarded.set(name, value);
  }
  const response = await fetch(`${apiUrl}/api/v1${path}`, { headers: forwarded, cache: 'no-store' });
  if (response.ok) return response.json();
  throw new ApiFailure(await response.json());
}

/** Como `fetchApi`, para algo que se busca por su dirección: si ya no existe, muestra la página de «no encontrado». */
export async function fetchOrNotFound<T>(path: string): Promise<T> {
  try {
    return await fetchApi<T>(path);
  } catch (error) {
    // Un identificador mal escrito da 400: para quien visita la página es lo mismo.
    if (error instanceof ApiFailure && [400, 404].includes(error.body.statusCode)) notFound();
    throw error;
  }
}

/** Perfil de la organización; se pide una sola vez por visita aunque lo usen varias partes de la página. */
export const findOrg = cache(async (slug: string): Promise<OrgProfile | null> => {
  try {
    return await fetchApi<OrgProfile>(`/o/${encodeURIComponent(slug)}`);
  } catch (error) {
    if (error instanceof ApiFailure && error.body.statusCode === 404) return null;
    throw error;
  }
});

export const getOrg = async (slug: string): Promise<OrgProfile> => (await findOrg(slug)) ?? notFound();

type MemberProfile = OrgProfile & { viewer: Viewer & { role: Role } };

/** Lleva a entrar o a inscribirse a quien todavía no puede ver una página. Al entrar, vuelve a ella. */
export async function requireMember(slug: string, minimum: Role = 'player'): Promise<MemberProfile> {
  const org = await getOrg(slug);
  if (!org.viewer) redirect(`/entrar?volver=${encodeURIComponent((await headers()).get('x-path') ?? '/')}`);
  if (!org.viewer.role) redirect(org.viewer.blocked ? '/' : '/registro');
  if (!hasRole(org.viewer.role, minimum)) notFound();
  return org as MemberProfile;
}

/** Para el marcador: basta con que sea público, aunque la persona no tenga cuenta. */
export async function requireAudience(slug: string): Promise<OrgProfile> {
  const org = await getOrg(slug);
  return org.event.publicScoreboard ? org : requireMember(slug);
}
