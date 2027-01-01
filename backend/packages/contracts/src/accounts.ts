import { z } from 'zod';
import { idSchema, lineSchema } from './common.js';
import { type FieldValues, fieldValuesSchema } from './fields.js';

export const ROLES = ['player', 'author', 'admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];
export const roleLabels: Record<Role, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  author: 'Autor de retos',
  player: 'Participante',
};
export const roleDescriptions: Record<Role, string> = {
  owner: 'Puede todo, incluso cambiar roles de administradores.',
  admin: 'Maneja el evento, las personas, los retos y la marca.',
  author: 'Crea y edita retos. No ve ajustes ni personas.',
  player: 'Participa en el evento.',
};

/** Un rol incluye los permisos de los roles anteriores de la lista. */
export const hasRole = (role: Role | null | undefined, minimum: Role): boolean =>
  !!role && ROLES.indexOf(role) >= ROLES.indexOf(minimum);
export const isStaff = (role: Role | null | undefined): boolean => hasRole(role, 'author');

export const emailSchema = z
  .string('Escribe tu correo')
  .trim()
  .toLowerCase()
  .max(254, 'Ese correo es demasiado largo')
  .pipe(z.email('Escribe un correo válido, como nombre@ejemplo.com'));

export const usernameSchema = z
  .string('Escribe un usuario')
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9]|[._-](?=[a-z0-9])){2,29}$/,
    'Usa de 3 a 30 letras sin tildes, números, puntos o guiones',
  );

const passwordSchema = (min: number) =>
  z
    .string('Escribe una contraseña')
    .min(min, `Usa al menos ${min} caracteres`)
    .max(128, 'Usa como máximo 128 caracteres');

/** Quien administra una página maneja datos de otras personas: su contraseña es más larga. */
export const staffPasswordSchema = passwordSchema(10);
export const playerPasswordSchema = passwordSchema(8);

export const signUpSchema = z.object({
  name: lineSchema(2, 60),
  email: emailSchema,
  password: staffPasswordSchema,
});
export type SignUpInput = z.input<typeof signUpSchema>;

export const signInSchema = z.object({
  identifier: z
    .string('Escribe tu correo o usuario')
    .trim()
    .toLowerCase()
    .min(1, 'Escribe tu correo o usuario')
    .max(254),
  password: z.string('Escribe tu contraseña').min(1, 'Escribe tu contraseña').max(128),
});
export type SignInInput = z.input<typeof signInSchema>;

/**
 * Inscripción en el evento. Quien ya tiene la sesión abierta solo envía el nombre;
 * quien no, crea su cuenta con correo o, si se entra con código, con un usuario.
 */
export const joinSchema = z.object({
  displayName: lineSchema(2, 40),
  email: emailSchema.optional(),
  username: usernameSchema.optional(),
  password: z.string().max(128).optional(),
  code: z.string().trim().max(40).optional(),
  invitation: z.string().trim().max(200).optional(),
  divisionId: idSchema.optional(),
  details: fieldValuesSchema.optional(),
});
export type JoinInput = z.input<typeof joinSchema>;
export type Join = z.output<typeof joinSchema>;

export const newPasswordSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: playerPasswordSchema,
});
export type NewPasswordInput = z.input<typeof newPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string('Escribe tu contraseña actual').min(1, 'Escribe tu contraseña actual').max(128),
  newPassword: playerPasswordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

// La propia cuenta

export interface MyAccount {
  displayName: string;
  /** Correo o usuario con el que entra. */
  login: string;
  /** Entra con un usuario, sin correo. */
  hasUsername: boolean;
  details: FieldValues;
}

export const myAccountSchema = z.object({
  displayName: lineSchema(2, 40),
  details: fieldValuesSchema,
});
export type MyAccountInput = z.input<typeof myAccountSchema>;

export const changeEmailSchema = z.object({
  email: emailSchema,
  password: z.string('Escribe tu contraseña').min(1, 'Escribe tu contraseña').max(128),
});
export type ChangeEmailInput = z.input<typeof changeEmailSchema>;

export interface InvitationInfo {
  role: Role;
  expiresAt: string;
}
