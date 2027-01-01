import {
  ACCENTS,
  ANSWER_KINDS,
  CHALLENGE_KINDS,
  CHALLENGE_STATES,
  DIFFICULTIES,
  EVENT_MODES,
  FIELD_KINDS,
  type FieldValues,
  ORG_KINDS,
  RATING_MODES,
  REGISTRATIONS,
  ROLES,
  SCORINGS,
  SOLUTION_TIMES,
  SOLVE_RULES,
  THEMES,
  VERDICTS,
  WEB_TEMPLATE_IDS,
  type WebTemplateConfig,
} from '@innovaverso/contracts';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Cada tabla de una organización lleva `org_id` y dos barreras en la propia base:
 *  - la política `own_organization` solo deja ver y escribir filas de la organización activa;
 *  - las claves foráneas incluyen `org_id`, así que una fila no puede apuntar a otra organización.
 * La organización activa se fija en cada transacción (ver database.ts).
 */
const currentOrg = sql`(select nullif(current_setting('app.org_id', true), '')::uuid)`;
const currentUser = sql`(select nullif(current_setting('app.user_id', true), '')::uuid)`;
const ownOrganization = () =>
  pgPolicy('own_organization', {
    for: 'all',
    using: sql`org_id = ${currentOrg}`,
    withCheck: sql`org_id = ${currentOrg}`,
  });

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const moment = () => timestamp({ withTimezone: true });
const createdAt = () => moment().notNull().defaultNow();
const orgId = () =>
  uuid()
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' });

// Cuentas (Better Auth). Son globales: una persona puede pertenecer a varias organizaciones.

export const users = pgTable('users', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    token: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: moment().notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: id(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: moment(),
    refreshTokenExpiresAt: moment(),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: moment().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.identifier)],
);

/** Contadores con vencimiento: limitan los intentos de entrar, de inscribirse y de responder. */
export const attemptCounters = pgTable('attempt_counters', {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: moment().notNull(),
});

// Organizaciones y personas

export const organizations = pgTable(
  'organizations',
  {
    id: id(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    kind: text({ enum: ORG_KINDS }).notNull(),
    accent: text({ enum: ACCENTS }).notNull(),
    theme: text({ enum: THEMES }).notNull(),
    timeZone: text().notNull(),
    welcome: text().notNull().default(''),
    logoKey: text(),
    logoType: text({ enum: ['image/png', 'image/jpeg', 'image/webp'] }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'organizations_slug_format',
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.slug}) between 3 and 40`,
    ),
    // El nombre, los colores y el logotipo son públicos; solo la propia organización los cambia.
    pgPolicy('read_public_profile', { for: 'select', using: sql`true` }),
    pgPolicy('create_own', { for: 'insert', withCheck: sql`id = ${currentOrg}` }),
    pgPolicy('update_own', {
      for: 'update',
      using: sql`id = ${currentOrg}`,
      withCheck: sql`id = ${currentOrg}`,
    }),
  ],
);

export const memberships = pgTable(
  'memberships',
  {
    id: id(),
    orgId: orgId(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: ROLES }).notNull(),
    displayName: text().notNull(),
    /** Usuario para entrar sin correo; solo existe dentro de su organización. */
    username: text(),
    blocked: boolean().notNull().default(false),
    /** Lo que contestó en los datos propios de la organización, por identificador (ver `customFields`). */
    details: jsonb().$type<FieldValues>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.orgId, t.id),
    unique().on(t.orgId, t.userId),
    unique().on(t.orgId, t.username),
    index().on(t.userId),
    ownOrganization(),
    // Cada persona puede ver en qué organizaciones está.
    pgPolicy('read_own_memberships', { for: 'select', using: sql`user_id = ${currentUser}` }),
  ],
);

/** Datos que la organización pide además del nombre: el curso, el código de estudiante, el área… */
export const customFields = pgTable(
  'custom_fields',
  {
    id: id(),
    orgId: orgId(),
    /** Se pide a cada persona o a cada equipo. */
    owner: text({ enum: ['person', 'team'] }).notNull(),
    label: text().notNull(),
    hint: text().notNull(),
    kind: text({ enum: FIELD_KINDS }).notNull(),
    options: jsonb().$type<string[]>().notNull(),
    required: boolean().notNull(),
    editable: boolean().notNull(),
    public: boolean().notNull(),
    position: integer().notNull(),
  },
  (t) => [index().on(t.orgId), ownOrganization()],
);

export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    orgId: orgId(),
    role: text({ enum: ROLES }).notNull(),
    note: text().notNull().default(''),
    /** Solo se guarda la huella: el enlace completo se muestra una vez. */
    tokenHash: text().notNull().unique(),
    maxUses: integer().notNull(),
    uses: integer().notNull().default(0),
    expiresAt: moment().notNull(),
    createdBy: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.createdBy], foreignColumns: [memberships.orgId, memberships.id] }),
    index().on(t.orgId),
    ownOrganization(),
  ],
);

/** Enlaces para que una persona sin correo cree una contraseña nueva. */
export const passwordLinks = pgTable(
  'password_links',
  {
    id: id(),
    orgId: orgId(),
    membershipId: uuid().notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: moment().notNull(),
    usedAt: moment(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orgId, t.membershipId],
      foreignColumns: [memberships.orgId, memberships.id],
    }).onDelete('cascade'),
    ownOrganization(),
  ],
);

// Eventos y equipos

export const events = pgTable(
  'events',
  {
    id: id(),
    orgId: orgId(),
    name: text().notNull(),
    description: text().notNull().default(''),
    mode: text({ enum: EVENT_MODES }).notNull(),
    maxTeamSize: integer().notNull().default(4),
    registration: text({ enum: REGISTRATIONS }).notNull(),
    joinCode: text().notNull(),
    maxPeople: integer(),
    maxTeams: integer(),
    /** Si no está vacía, solo se inscriben correos de estos dominios. */
    emailDomains: jsonb().$type<string[]>().notNull().default([]),
    teamCreation: boolean().notNull().default(true),
    nameChanges: boolean().notNull().default(true),
    startsAt: moment().notNull(),
    endsAt: moment().notNull(),
    freezeAt: moment(),
    paused: boolean().notNull().default(false),
    showSubmissions: boolean().notNull().default(true),
    /** Espera de un equipo que gastó los intentos de un reto; vacío: ya no puede responder. */
    retryMinutes: integer(),
    ratings: text({ enum: RATING_MODES }).notNull().default('private'),
    answerPrefix: text().notNull().default('flag'),
    /** El marcador se puede ver sin entrar. */
    publicScoreboard: boolean().notNull().default(false),
    /** El evento que muestra la página; cada organización tiene uno. */
    isCurrent: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.orgId, t.id),
    uniqueIndex('events_one_current').on(t.orgId).where(sql`is_current`),
    check('events_dates', sql`${t.endsAt} > ${t.startsAt}`),
    ownOrganization(),
  ],
);

export const divisions = pgTable(
  'divisions',
  {
    id: id(),
    orgId: orgId(),
    eventId: uuid().notNull(),
    name: text().notNull(),
    position: integer().notNull().default(0),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    unique().on(t.orgId, t.eventId, t.id),
    ownOrganization(),
  ],
);

/** En los eventos individuales cada participante tiene un equipo de una sola persona. */
export const teams = pgTable(
  'teams',
  {
    id: id(),
    orgId: orgId(),
    eventId: uuid().notNull(),
    divisionId: uuid(),
    name: text().notNull(),
    joinCode: text().notNull(),
    /** No aparece en el marcador, por ejemplo un equipo de prueba. */
    hidden: boolean().notNull().default(false),
    /** Sancionado: no puede responder ni aparece en el marcador. */
    banned: boolean().notNull().default(false),
    details: jsonb().$type<FieldValues>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    foreignKey({
      columns: [t.orgId, t.eventId, t.divisionId],
      foreignColumns: [divisions.orgId, divisions.eventId, divisions.id],
    }),
    unique().on(t.orgId, t.eventId, t.id),
    uniqueIndex('teams_unique_name').on(t.eventId, sql`lower(${t.name})`),
    uniqueIndex('teams_unique_code').on(t.eventId, t.joinCode),
    ownOrganization(),
  ],
);

export const participants = pgTable(
  'participants',
  {
    id: id(),
    orgId: orgId(),
    eventId: uuid().notNull(),
    membershipId: uuid().notNull(),
    teamId: uuid(),
    isCaptain: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    foreignKey({
      columns: [t.orgId, t.membershipId],
      foreignColumns: [memberships.orgId, memberships.id],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.orgId, t.eventId, t.teamId],
      foreignColumns: [teams.orgId, teams.eventId, teams.id],
    }),
    unique().on(t.eventId, t.membershipId),
    index().on(t.teamId),
    ownOrganization(),
  ],
);

// Retos

/** Páginas que subió la organización. Un mismo archivo puede servir a retos de varios eventos. */
export const sites = pgTable(
  'sites',
  {
    id: id(),
    orgId: orgId(),
    name: text().notNull(),
    size: integer().notNull(),
    files: integer().notNull(),
    start: text().notNull(),
    php: boolean().notNull(),
    /** Cada equipo recibe una respuesta distinta dentro de la página. */
    personal: boolean().notNull(),
    warnings: jsonb().$type<string[]>().notNull(),
    sha256: text().notNull(),
    storageKey: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.orgId, t.id), ownOrganization()],
);

/** Grupos de retos: unidades, semanas o temas de un curso. */
export const modules = pgTable(
  'modules',
  {
    id: id(),
    orgId: orgId(),
    eventId: uuid().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    /** Solo lo ven las divisiones de `moduleDivisions`. Sin ninguna, no lo ve nadie. */
    restricted: boolean().notNull(),
    position: integer().notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    unique().on(t.orgId, t.eventId, t.id),
    ownOrganization(),
  ],
);

export const moduleDivisions = pgTable(
  'module_divisions',
  { orgId: orgId(), eventId: uuid().notNull(), moduleId: uuid().notNull(), divisionId: uuid().notNull() },
  (t) => [
    primaryKey({ columns: [t.moduleId, t.divisionId] }),
    foreignKey({
      columns: [t.orgId, t.eventId, t.moduleId],
      foreignColumns: [modules.orgId, modules.eventId, modules.id],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.orgId, t.eventId, t.divisionId],
      foreignColumns: [divisions.orgId, divisions.eventId, divisions.id],
    }).onDelete('cascade'),
    ownOrganization(),
  ],
);

export const challenges = pgTable(
  'challenges',
  {
    id: id(),
    orgId: orgId(),
    eventId: uuid().notNull(),
    name: text().notNull(),
    category: text().notNull(),
    difficulty: text({ enum: DIFFICULTIES }).notNull(),
    description: text().notNull().default(''),
    state: text({ enum: CHALLENGE_STATES }).notNull().default('draft'),
    scoring: text({ enum: SCORINGS }).notNull().default('static'),
    points: integer().notNull(),
    minPoints: integer().notNull(),
    decay: integer().notNull().default(20),
    maxAttempts: integer(),
    kind: text({ enum: CHALLENGE_KINDS }).notNull(),
    siteId: uuid(),
    connectionInfo: text().notNull().default(''),
    template: text({ enum: WEB_TEMPLATE_IDS }),
    templateConfig: jsonb().$type<WebTemplateConfig>(),
    solveRule: text({ enum: SOLVE_RULES }).notNull().default('any'),
    hintsInOrder: boolean().notNull().default(false),
    moduleId: uuid(),
    /** Lugar que eligió la organización; vacío: por puntos y nombre, detrás de los que tienen uno. */
    position: integer(),
    /** Aunque esté publicado, los participantes no lo ven hasta esta hora. */
    publishAt: moment(),
    nextId: uuid(),
    solution: text().notNull().default(''),
    solutionTime: text({ enum: SOLUTION_TIMES }).notNull().default('never'),
    tags: jsonb().$type<string[]>().notNull().default([]),
    topics: jsonb().$type<string[]>().notNull().default([]),
    credit: text().notNull().default(''),
    authorId: uuid(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    foreignKey({ columns: [t.orgId, t.authorId], foreignColumns: [memberships.orgId, memberships.id] }),
    foreignKey({ columns: [t.orgId, t.siteId], foreignColumns: [sites.orgId, sites.id] }),
    foreignKey({
      columns: [t.orgId, t.eventId, t.moduleId],
      foreignColumns: [modules.orgId, modules.eventId, modules.id],
    }),
    foreignKey({
      columns: [t.orgId, t.eventId, t.nextId],
      foreignColumns: [t.orgId, t.eventId, t.id],
    }),
    unique().on(t.orgId, t.id),
    unique().on(t.orgId, t.eventId, t.id),
    index().on(t.siteId),
    index().on(t.moduleId),
    index().on(t.nextId),
    check('challenges_template_kind', sql`(${t.kind} = 'template') = (${t.template} is not null)`),
    check('challenges_site_kind', sql`${t.siteId} is null or ${t.kind} = 'site'`),
    ownOrganization(),
  ],
);

const challengeId = () => uuid().notNull();
const challengeReference = (t: { orgId: AnyPgColumn; challengeId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.orgId, t.challengeId],
    foreignColumns: [challenges.orgId, challenges.id],
  }).onDelete('cascade');

export const challengeAnswers = pgTable(
  'challenge_answers',
  {
    id: id(),
    orgId: orgId(),
    challengeId: challengeId(),
    kind: text({ enum: ANSWER_KINDS }).notNull(),
    value: text().notNull(),
    tolerant: boolean().notNull(),
  },
  (t) => [challengeReference(t), index().on(t.challengeId), ownOrganization()],
);

export const challengeHints = pgTable(
  'challenge_hints',
  {
    id: id(),
    orgId: orgId(),
    challengeId: challengeId(),
    title: text().notNull().default(''),
    content: text().notNull(),
    cost: integer().notNull().default(0),
    position: integer().notNull().default(0),
  },
  (t) => [challengeReference(t), unique().on(t.orgId, t.id), index().on(t.challengeId), ownOrganization()],
);

export const challengeFiles = pgTable(
  'challenge_files',
  {
    id: id(),
    orgId: orgId(),
    challengeId: challengeId(),
    name: text().notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    storageKey: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [challengeReference(t), index().on(t.challengeId), ownOrganization()],
);

/** Qué hay que resolver antes de abrir un reto. */
export const challengeRequirements = pgTable(
  'challenge_requirements',
  { orgId: orgId(), challengeId: challengeId(), requiredId: uuid().notNull() },
  (t) => [
    primaryKey({ columns: [t.challengeId, t.requiredId] }),
    challengeReference(t),
    foreignKey({
      columns: [t.orgId, t.requiredId],
      foreignColumns: [challenges.orgId, challenges.id],
    }).onDelete('cascade'),
    check('challenge_requirements_not_itself', sql`${t.challengeId} <> ${t.requiredId}`),
    ownOrganization(),
  ],
);

/** Notas entre quienes organizan. */
export const challengeNotes = pgTable(
  'challenge_notes',
  {
    id: id(),
    orgId: orgId(),
    challengeId: challengeId(),
    /** Quien la escribió puede irse de la organización: la nota queda con su nombre. */
    authorId: uuid(),
    authorName: text().notNull(),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [challengeReference(t), index().on(t.challengeId), ownOrganization()],
);

// Competencia

const eventId = () => uuid().notNull();
const teamId = () => uuid().notNull();
const membershipId = () => uuid().notNull();
const teamReference = (t: { orgId: AnyPgColumn; eventId: AnyPgColumn; teamId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.orgId, t.eventId, t.teamId],
    foreignColumns: [teams.orgId, teams.eventId, teams.id],
  }).onDelete('cascade');
const eventChallengeReference = (t: { orgId: AnyPgColumn; eventId: AnyPgColumn; challengeId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.orgId, t.eventId, t.challengeId],
    foreignColumns: [challenges.orgId, challenges.eventId, challenges.id],
  }).onDelete('cascade');
const memberReference = (t: { orgId: AnyPgColumn; membershipId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.orgId, t.membershipId],
    foreignColumns: [memberships.orgId, memberships.id],
  }).onDelete('cascade');

/** Lo que opina de un reto cada persona que lo resolvió. */
export const challengeRatings = pgTable(
  'challenge_ratings',
  {
    orgId: orgId(),
    challengeId: challengeId(),
    membershipId: membershipId(),
    positive: boolean().notNull(),
    comment: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.challengeId, t.membershipId] }),
    challengeReference(t),
    memberReference(t),
    index().on(t.membershipId),
    ownOrganization(),
  ],
);

export const hintUnlocks = pgTable(
  'hint_unlocks',
  {
    id: id(),
    orgId: orgId(),
    eventId: eventId(),
    hintId: uuid().notNull(),
    teamId: teamId(),
    membershipId: membershipId(),
    /** Lo que costó al abrirla, aunque después cambie el precio. */
    cost: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orgId, t.hintId],
      foreignColumns: [challengeHints.orgId, challengeHints.id],
    }).onDelete('cascade'),
    teamReference(t),
    memberReference(t),
    unique().on(t.hintId, t.teamId),
    index().on(t.eventId),
    ownOrganization(),
  ],
);

/** Todas las respuestas enviadas. La aplicación solo puede añadir filas, no cambiarlas ni borrarlas. */
export const submissions = pgTable(
  'submissions',
  {
    id: id(),
    orgId: orgId(),
    eventId: eventId(),
    challengeId: challengeId(),
    teamId: teamId(),
    membershipId: membershipId(),
    answer: text().notNull(),
    correct: boolean().notNull(),
    /** Equipo al que se había entregado esa respuesta, si no es la propia. */
    sharedFromTeamId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    eventChallengeReference(t),
    teamReference(t),
    memberReference(t),
    unique().on(t.orgId, t.id),
    index().on(t.eventId, t.createdAt),
    index().on(t.teamId, t.challengeId, t.createdAt),
    index().on(t.challengeId),
    ownOrganization(),
  ],
);

/** Lo que decidió la organización sobre una respuesta. La respuesta queda como se envió. */
export const submissionReviews = pgTable(
  'submission_reviews',
  {
    orgId: orgId(),
    submissionId: uuid().primaryKey(),
    verdict: text({ enum: VERDICTS }).notNull(),
    reviewer: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orgId, t.submissionId],
      foreignColumns: [submissions.orgId, submissions.id],
    }).onDelete('cascade'),
    ownOrganization(),
  ],
);

export const solves = pgTable(
  'solves',
  {
    id: id(),
    orgId: orgId(),
    eventId: eventId(),
    challengeId: challengeId(),
    teamId: teamId(),
    membershipId: membershipId(),
    submissionId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    eventChallengeReference(t),
    teamReference(t),
    memberReference(t),
    // Dos respuestas correctas a la vez cuentan una sola vez.
    unique().on(t.challengeId, t.teamId),
    index().on(t.eventId),
    ownOrganization(),
  ],
);

export const awards = pgTable(
  'awards',
  {
    id: id(),
    orgId: orgId(),
    eventId: eventId(),
    teamId: teamId(),
    points: integer().notNull(),
    reason: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [teamReference(t), index().on(t.eventId), ownOrganization()],
);

export const announcements = pgTable(
  'announcements',
  {
    id: id(),
    orgId: orgId(),
    eventId: eventId(),
    title: text().notNull(),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.eventId], foreignColumns: [events.orgId, events.id] }).onDelete(
      'cascade',
    ),
    index().on(t.eventId),
    ownOrganization(),
  ],
);

/** Quién hizo qué. Igual que en `submissions`, la aplicación solo puede añadir. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    orgId: orgId(),
    actorId: uuid(),
    actorName: text().notNull(),
    summary: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.orgId, t.createdAt), ownOrganization()],
);
