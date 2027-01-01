import { z } from 'zod';
import { type Role, signUpSchema } from './accounts.js';
import type { Difficulty } from './challenges.js';
import { lineSchema, textSchema } from './common.js';
import { type EventSummary, newEventSchema } from './events.js';
import type { CustomFields } from './fields.js';

export const ORG_KINDS = ['company', 'institute', 'school', 'university'] as const;
export type OrgKind = (typeof ORG_KINDS)[number];
export const orgKindLabels: Record<OrgKind, string> = {
  company: 'Empresa',
  institute: 'Instituto',
  school: 'Colegio',
  university: 'Universidad',
};

export const ACCENTS = ['violet', 'garnet', 'terracotta', 'cobalt'] as const;
export type Accent = (typeof ACCENTS)[number];
export const accentLabels: Record<Accent, string> = {
  violet: 'Morado',
  garnet: 'Granate',
  terracotta: 'Teja',
  cobalt: 'Cobalto',
};

export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];
export const themeLabels: Record<Theme, string> = { dark: 'Oscuro', light: 'Claro' };

/** Direcciones que usa la propia plataforma y ninguna organización puede tomar. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'admin',
  'administracion',
  'ajustes',
  'api',
  'app',
  'archivos',
  'auth',
  'ayuda',
  'blog',
  'cdn',
  'correo',
  'crear',
  'cuenta',
  'docs',
  'entrar',
  'estado',
  'ftp',
  'innova',
  'innovaverso',
  'innova-verso',
  'localhost',
  'mail',
  'news',
  'ns1',
  'ns2',
  'panel',
  'pagos',
  'planes',
  'precios',
  'registro',
  'retos',
  'seguridad',
  'smtp',
  'soporte',
  'static',
  'status',
  'test',
  'www',
]);

export const slugSchema = z
  .string('Escribe la dirección')
  .trim()
  .min(3, 'La dirección necesita al menos 3 caracteres')
  .max(40, 'Usa como máximo 40 caracteres')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Usa letras minúsculas sin tildes, números y guiones sueltos')
  .refine((slug) => !RESERVED_SLUGS.has(slug), 'Esa dirección la usa la plataforma. Elige otra');

export const timeZoneSchema = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('es', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'Zona horaria no válida');

export const PACKS = ['starter', 'empty'] as const;
export type Pack = (typeof PACKS)[number];

/** Reto del paquete de inicio, tal como se anuncia antes de crear la página. */
export interface PackItem {
  name: string;
  category: string;
  difficulty: Difficulty;
  points: number;
}

export const createOrganizationSchema = z.object({
  kind: z.enum(ORG_KINDS, 'Elige el tipo de organización'),
  name: lineSchema(3, 80),
  slug: slugSchema,
  accent: z.enum(ACCENTS, 'Elige un color'),
  theme: z.enum(THEMES, 'Elige un aspecto'),
  timeZone: timeZoneSchema,
  event: newEventSchema,
  pack: z.enum(PACKS, 'Elige cómo empezar'),
  /** Cuenta de quien la crea, si todavía no tiene la sesión abierta. */
  account: signUpSchema.optional(),
});
export type CreateOrganizationInput = z.input<typeof createOrganizationSchema>;
export type CreateOrganization = z.output<typeof createOrganizationSchema>;

export const brandSchema = z.object({
  name: lineSchema(3, 80),
  accent: z.enum(ACCENTS),
  theme: z.enum(THEMES),
  timeZone: timeZoneSchema,
  welcome: textSchema(4000),
});
export type BrandInput = z.input<typeof brandSchema>;

export interface SlugAvailability {
  available: boolean;
  /** Por qué no se puede usar. */
  reason: string | null;
  /** Una dirección parecida que sí está libre. */
  suggestion: string | null;
}

export interface Viewer {
  userId: string;
  /** Nombre visible dentro de esta organización. */
  name: string;
  /** Correo o usuario con el que entra. */
  login: string;
  /** `null` si la persona tiene cuenta, pero todavía no pertenece a esta organización. */
  role: Role | null;
  /** La organización le quitó el acceso. */
  blocked: boolean;
  /** Está inscrita en el evento actual. */
  enrolled: boolean;
  team: { id: string; name: string; isCaptain: boolean } | null;
  /** Le faltan datos obligatorios: tiene que completarlos antes de ver los retos. */
  incomplete: boolean;
}

export interface OrgProfile {
  slug: string;
  name: string;
  kind: OrgKind;
  accent: Accent;
  theme: Theme;
  timeZone: string;
  welcome: string;
  logoUrl: string | null;
  event: EventSummary;
  /** Ya no caben más personas en el evento. */
  full: boolean;
  /** Datos que se piden a cada persona y a cada equipo. */
  fields: CustomFields;
  viewer: Viewer | null;
  /** Hora del servidor, para que las cuentas atrás no dependan del reloj de cada equipo. */
  now: string;
}

export interface MyOrganization {
  slug: string;
  name: string;
  role: Role;
}

/** Quién tiene la sesión abierta y a qué páginas pertenece. */
export interface SessionInfo {
  user: { name: string } | null;
  organizations: MyOrganization[];
}
