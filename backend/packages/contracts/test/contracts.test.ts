import { describe, expect, it } from 'vitest';
import {
  challengeInputSchema,
  challengeValue,
  eventPhase,
  eventSettingsSchema,
  formatNumber,
  formatSize,
  formErrors,
  hasRole,
  isEmailAllowed,
  isStaff,
  joinSchema,
  normalizeCode,
  plural,
  slugify,
  slugSchema,
  usernameSchema,
  webTemplates,
} from '../dist/index.js';

const firstError = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues[0]?.message;

describe('textos', () => {
  it('convierte un nombre en una dirección', () => {
    expect(slugify('Colegio San José')).toBe('colegio-san-jose');
    expect(slugify('  ¡Ñandú & Cía.!  ')).toBe('nandu-cia');
    expect(slugify('Unidad Educativa República de los Estados Unidos de América', 20)).toBe(
      'unidad-educativa-rep',
    );
  });

  it('compara códigos sin guiones, espacios ni mayúsculas', () => {
    expect(normalizeCode(' ab3d-ef 5g ')).toBe('AB3DEF5G');
  });

  it('escribe números y tamaños como se leen en español', () => {
    expect(formatNumber(12345)).toBe('12.345');
    expect(formatNumber(-1200)).toBe('-1.200');
    expect(plural(1, 'punto', 'puntos')).toBe('1 punto');
    expect(plural(2500, 'punto', 'puntos')).toBe('2.500 puntos');
    expect(formatSize(1536)).toBe('1,5 KB');
    expect(formatSize(25_000_000)).toBe('24 MB');
  });
});

describe('direcciones y usuarios', () => {
  it('acepta solo lo que funciona como subdominio', () => {
    for (const slug of ['colegio-andino', 'ue2026', 'a1b'])
      expect(slugSchema.safeParse(slug).success, slug).toBe(true);
    for (const slug of [
      'ab',
      '-colegio',
      'colegio-',
      'a--b',
      'Colegio',
      'colegio.sur',
      'niñez',
      'www',
      'retos',
    ])
      expect(slugSchema.safeParse(slug).success, slug).toBe(false);
  });

  it('el usuario no termina en signo ni los repite', () => {
    for (const name of ['ana', 'ana.perez', 'ana_p-2'])
      expect(usernameSchema.safeParse(name).success, name).toBe(true);
    for (const name of ['an', 'ana.', '.ana', 'ana..p', 'ana p', 'aña'])
      expect(usernameSchema.safeParse(name).success, name).toBe(false);
  });

  it('guarda el correo sin espacios y en minúsculas', () => {
    expect(joinSchema.parse({ displayName: 'Ana', email: '  Ana@Correo.BO ' }).email).toBe('ana@correo.bo');
  });
});

describe('roles', () => {
  it('cada rol incluye los permisos de los anteriores', () => {
    expect(hasRole('owner', 'admin')).toBe(true);
    expect(hasRole('author', 'admin')).toBe(false);
    expect(hasRole(null, 'player')).toBe(false);
    expect([isStaff('player'), isStaff('author')]).toEqual([false, true]);
  });
});

describe('puntos', () => {
  const rule = { scoring: 'decreasing', points: 500, minPoints: 100, decay: 20 } as const;

  it('el primer acierto conserva el valor y el mínimo se alcanza en el acierto indicado', () => {
    expect([0, 1, 2, 10, 19, 20, 500].map((solves) => challengeValue(rule, solves))).toEqual([
      500, 500, 499, 411, 141, 100, 100,
    ]);
  });

  it('nunca sube al haber más aciertos', () => {
    const values = Array.from({ length: 40 }, (_, solves) => challengeValue(rule, solves));
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });

  it('un reto de puntos fijos no cambia', () => {
    expect(challengeValue({ ...rule, scoring: 'static' }, 30)).toBe(500);
  });
});

describe('evento', () => {
  const event = { startsAt: '2026-03-10T14:00:00Z', endsAt: '2026-03-10T18:00:00Z', paused: false };
  const at = (time: string) => new Date(`2026-03-10T${time}Z`);

  it('sabe en qué momento está', () => {
    expect(eventPhase(event, at('13:59:59'))).toBe('upcoming');
    expect(eventPhase(event, at('14:00:00'))).toBe('running');
    expect(eventPhase({ ...event, paused: true }, at('15:00:00'))).toBe('paused');
    expect(eventPhase({ ...event, paused: true }, at('18:00:00'))).toBe('ended');
  });

  const settings = {
    ...event,
    name: 'Reto',
    mode: 'teams',
    registration: 'code',
    description: '',
    maxTeamSize: 4,
    maxPeople: null,
    maxTeams: null,
    emailDomains: [],
    teamCreation: true,
    nameChanges: true,
    publicScoreboard: false,
    freezeAt: null,
    showSubmissions: true,
    retryMinutes: null,
    ratings: 'private',
    answerPrefix: 'flag',
    divisions: [],
  };

  it('no deja congelar el marcador después del final', () => {
    expect(eventSettingsSchema.safeParse({ ...settings, freezeAt: '2026-03-10T17:30:00Z' }).success).toBe(
      true,
    );
    expect(firstError(eventSettingsSchema, { ...settings, freezeAt: '2026-03-10T18:00:00Z' })).toBe(
      'Tiene que ser antes de que termine el evento',
    );
  });

  it('señala el campo exacto que hay que corregir', () => {
    expect(formErrors(eventSettingsSchema, settings)).toEqual({});
    const broken = { ...settings, maxTeamSize: Number.NaN, divisions: [{ name: 'Cuarto' }, { name: ' ' }] };
    expect(formErrors(eventSettingsSchema, broken)).toEqual({
      maxTeamSize: 'Escribe un número',
      'divisions.1.name': 'Este dato es obligatorio',
    });
    const repeated = { ...settings, divisions: [{ name: 'Cuarto' }, { name: 'cuarto' }] };
    expect(formErrors(eventSettingsSchema, repeated)).toEqual({ divisions: 'Hay divisiones repetidas' });
  });

  it('acepta solo los correos de los dominios elegidos', () => {
    const { emailDomains } = eventSettingsSchema.parse({
      ...settings,
      emailDomains: ['@Empresa.com', '*.edu.bo'],
    });
    expect(emailDomains).toEqual(['empresa.com', '*.edu.bo']);
    const isAllowed = (email: string) => isEmailAllowed(email, emailDomains);
    expect(
      ['ana@empresa.com', 'ana@EMPRESA.COM', 'ana@umsa.edu.bo', 'ana@fcpn.umsa.edu.bo'].filter(isAllowed),
    ).toHaveLength(4);
    expect(
      ['ana@otra.com', 'ana@sub.empresa.com', 'ana@edu.bo', 'ana@falsaempresa.com'].filter(isAllowed),
    ).toEqual([]);
    expect(isEmailAllowed('ana@otra.com', [])).toBe(true);
    expect(formErrors(eventSettingsSchema, { ...settings, emailDomains: ['empresa'] })).toEqual({
      'emailDomains.0': 'Escribe dominios como empresa.com o *.edu.bo',
    });
  });
});

describe('retos', () => {
  const challenge = {
    name: 'Reto',
    category: 'Web',
    difficulty: 'easy',
    description: '',
    state: 'visible',
    scoring: 'static',
    points: 100,
    minPoints: 100,
    decay: 20,
    maxAttempts: null,
    kind: 'question',
    siteId: null,
    connectionInfo: '',
    template: null,
    templateConfig: null,
    answers: [],
    hints: [],
    requires: [],
  };

  it('para publicarlo hace falta lo que corresponde a cada tipo', () => {
    const { id, config } = webTemplates[0]!;
    const answers = [{ kind: 'exact', value: 'flag{a}', tolerant: false }];
    const problems = (changes: object) => formErrors(challengeInputSchema, { ...challenge, ...changes });
    expect(problems({})).toEqual({ answers: 'Escribe la respuesta correcta para poder publicarlo' });
    expect(problems({ state: 'draft' })).toEqual({});
    expect(problems({ kind: 'template', template: id, templateConfig: config })).toEqual({});
    expect(Object.keys(problems({ kind: 'template' }))).toEqual(['template', 'templateConfig']);
    expect(Object.keys(problems({ kind: 'site', answers }))).toEqual(['siteId']);
    expect(Object.keys(problems({ kind: 'server' }))).toEqual(['connectionInfo', 'answers']);
    expect(problems({ kind: 'server', answers, connectionInfo: 'https://reto.test' })).toEqual({});
  });
});
