/**
 * Lo que puede hacer en cada tabla el usuario de base de datos de la API. Una tabla que no aparezca
 * aquí queda sin acceso, y una prueba comprueba que no falte ninguna.
 */
type Privilege = 'select' | 'insert' | 'update' | 'delete';
const all: Privilege[] = ['select', 'insert', 'update', 'delete'];

export const tablePrivileges: Record<string, Privilege[]> = {
  users: all,
  sessions: all,
  accounts: all,
  verifications: all,
  attempt_counters: all,
  organizations: ['select', 'insert', 'update'],
  memberships: all,
  custom_fields: all,
  invitations: all,
  password_links: all,
  events: all,
  divisions: all,
  teams: all,
  participants: all,
  sites: all,
  modules: all,
  module_divisions: all,
  challenges: all,
  challenge_answers: all,
  challenge_hints: all,
  challenge_files: all,
  challenge_requirements: all,
  challenge_notes: ['select', 'insert', 'delete'],
  challenge_ratings: all,
  hint_unlocks: ['select', 'insert'],
  submissions: ['select', 'insert'],
  submission_reviews: all,
  solves: ['select', 'insert', 'delete'],
  awards: ['select', 'insert', 'delete'],
  announcements: ['select', 'insert', 'delete'],
  audit_log: ['select', 'insert'],
};
