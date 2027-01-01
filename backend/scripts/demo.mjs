// Crea dos páginas con datos inventados para conocer la plataforma:
//   http://ejemplo.localhost:3000  un colegio con su evento en marcha
//   http://empresa.localhost:3000  una empresa que acaba de crear la suya
// Se puede repetir: borra las anteriores, las vuelve a crear y conserva las contraseñas.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { filesDir, root } from './lib/env.mjs';
import { migrate, prepare, runOnce, typescript } from './lib/services.mjs';

const slug = 'ejemplo';
const customerSlug = 'empresa';
const recordFile = join(root, '.data/ejemplo.json');
const record = existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, 'utf8')) : {};
const [minute, hour, day] = [60_000, 3_600_000, 86_400_000];
const startedAt = Date.now() - 2.5 * hour;

const teamNames = [
  'Cóndores de prueba',
  'Los Bits',
  'Raíz Cuadrada',
  'Capa Ocho',
  'Las Vicuñas',
  'Punto y Coma',
  'Cero Absoluto',
  'Kernel Andino',
  'Tres Pasos',
  'Sin Señal',
  'Los Inquietos',
  'Bucle Infinito',
  'Altiplano',
  'Código Abierto',
  'Las Llaves',
  'Pixel Roto',
  'Salteñas de Datos',
  'Modo Avión',
  'Búhos',
  'Efecto Eco',
  'Paquete Perdido',
  'Los Aprendices',
  'Puerto 22',
  'Última Fila',
];
const firstNames = [
  'Ana',
  'Beto',
  'Carla',
  'Diego',
  'Elsa',
  'Fabio',
  'Gina',
  'Hugo',
  'Inés',
  'Jaime',
  'Karen',
];
const initials = 'ABCDFGLMPRSTV';
const praise = [
  'Se entiende bien y engancha.',
  'Me costó, pero aprendí algo nuevo.',
  'La pista ayudó mucho.',
];
const complaints = ['El enunciado podría ser más claro.', 'Se me hizo largo.'];
const wrongAnswers = ['no sé', 'flag{prueba}', '1234', 'admin', 'flag{casi}', 'contraseña', 'hola mundo'];

/** Azar que se repite igual cada vez: los datos de ejemplo no cambian entre una carga y otra. */
let seed = 20_261;
const random = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};
const pick = (list) => list[Math.floor(random() * list.length)];

const { stop } = await prepare({ ports: false });
runOnce('tipos', [typescript, '-b']);
migrate();
const database = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
await database.connect();
const { Config } = await import('../api/dist/core/config.js');
const { createApp } = await import('../api/dist/create-app.js');
const { exampleSite } = await import('../api/dist/sites/example.js');
const app = await createApp(new Config(process.env, root), { logger: ['error'] });

try {
  const previous = await removePrevious();
  await app.listen(0, '127.0.0.1');
  await createPage();
  await fillEvent();
  await createCustomer();
  // Si la plataforma está encendida, este aviso hace que olvide las páginas anteriores sin esperar.
  for (const orgId of previous)
    await database.query("select pg_notify('live', $1)", [
      JSON.stringify({ orgId, message: { type: 'event' } }),
    ]);
  const page = (name) => `${process.env.APP_PROTOCOL}://${name}.${process.env.APP_DOMAIN}`;
  console.log('\nPáginas de ejemplo listas. Entra con estas cuentas:\n');
  console.table({
    'Administra un evento en marcha': { página: page(slug), ...record.organizer },
    'Participa en ese evento': { página: page(slug), ...record.player },
    'Acaba de crear su página': { página: page(customerSlug), ...record.customer },
  });
  console.log('Quedan guardadas en .data/ejemplo.json, que no se sube al repositorio.');
} finally {
  await app.close();
  await database.end();
  await stop();
}

/** Solo borra las páginas que creó este mismo programa. Devuelve los identificadores de las que había. */
async function removePrevious() {
  const known = { [slug]: record.organizationId, [customerSlug]: record.customerId };
  const { rows } = await database.query('select id, slug from organizations where slug = any($1)', [
    Object.keys(known),
  ]);
  const real = rows.find((row) => row.id !== known[row.slug]);
  if (real)
    throw new Error(`Ya hay una organización real en la dirección «${real.slug}». No se cambió nada.`);
  const ids = rows.map((row) => row.id);
  const people = await database.query('select user_id from memberships where org_id = any($1)', [ids]);
  await database.query('delete from organizations where id = any($1)', [ids]);
  // Quien se inscribe sin correo lleva uno interno, con el identificador de su organización.
  await database.query(
    `delete from users where id = any($1) and (email like '%@ejemplo.invalid' or email like any($2))
     and not exists (select 1 from memberships where user_id = users.id)`,
    [people.rows.map((row) => row.user_id), ids.map((id) => `%@${id}.users.invalid`)],
  );
  for (const id of ids) rmSync(join(filesDir(), id), { recursive: true, force: true });
  return ids;
}

/** Conserva la contraseña de la vez anterior: quien la apuntó sigue entrando con ella. */
function account(role, entra) {
  return { entra, clave: record[role]?.clave ?? randomBytes(9).toString('base64url') };
}

/** Se guarda en cuanto existe cada página: si después se interrumpe, la próxima vez se puede repetir. */
function remember(values) {
  Object.assign(record, values);
  writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
}

async function idOf(name) {
  const { rows } = await database.query('select id from organizations where slug = $1', [name]);
  return rows[0].id;
}

/** Una persona que usa una de las páginas desde su navegador. Envía datos o, con un `FormData`, archivos. */
function browser(name) {
  const api = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const host = `${name}.${process.env.APP_DOMAIN}`;
  let cookie = '';
  return async (method, path, body) => {
    const response = await fetch(api + path, {
      method,
      headers: {
        'x-forwarded-host': host,
        origin: `${process.env.APP_PROTOCOL}://${host}`,
        ...(cookie && { cookie }),
        ...(body && !(body instanceof FormData) && { 'content-type': 'application/json' }),
      },
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
    const received = response.headers.getSetCookie().map((item) => item.split(';')[0]);
    if (received.length > 0) cookie = received.join('; ');
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${text}`);
    return text && JSON.parse(text);
  };
}

async function createPage() {
  const owner = browser(slug);
  const organizer = account('organizer', 'organiza@ejemplo.invalid');
  const player = account('player', 'participa');
  await owner('POST', '/organizations', {
    kind: 'school',
    name: 'Colegio de ejemplo',
    slug,
    accent: 'violet',
    theme: 'dark',
    timeZone: 'America/La_Paz',
    pack: 'starter',
    account: { name: 'Organización de ejemplo', email: organizer.entra, password: organizer.clave },
    event: {
      name: 'Reto de ciberseguridad',
      startsAt: new Date(startedAt).toISOString(),
      endsAt: new Date(startedAt + 7 * day).toISOString(),
      mode: 'teams',
      registration: 'code',
      divisions: ['Principiantes', 'Avanzados'],
    },
  });
  remember({ organizationId: await idOf(slug), organizer, player });
  await owner('PUT', `/o/${slug}/admin/brand`, {
    name: 'Colegio de ejemplo',
    accent: 'violet',
    theme: 'dark',
    timeZone: 'America/La_Paz',
    welcome:
      'Esta página es una **demostración**: el colegio, los equipos y los resultados son inventados.\n\nLos retos sí funcionan. Entra y resuélvelos.',
  });
  const event = await owner('GET', `/o/${slug}/admin/event`);
  await arrangeChallenges(owner, event);
  const participant = browser(slug);
  await participant('POST', `/o/${slug}/join`, {
    displayName: 'Persona de ejemplo',
    username: player.entra,
    password: player.clave,
    code: event.joinCode,
  });
  await participant('POST', `/o/${slug}/team`, {
    name: 'Equipo de ejemplo',
    divisionId: event.divisions[1].id,
  });
  await owner('POST', `/o/${slug}/admin/announcements`, {
    title: 'Todo lo que ves aquí es un ejemplo',
    body: 'Los nombres y los resultados son inventados. Sirven para conocer la plataforma antes de crear tu página.',
  });
}

/** Lo que una organización suele preparar: módulos, un reto con su propia página y qué ven los equipos. */
async function arrangeChallenges(owner, event) {
  const admin = `/o/${slug}/admin`;
  const upload = new FormData();
  upload.append('file', new Blob([exampleSite()]), 'biblioteca.zip');
  const site = await owner('POST', `${admin}/sites`, upload);
  await owner('PUT', `${admin}/modules`, {
    modules: [
      {
        name: 'Para empezar',
        description: 'Retos cortos, sin conocimientos previos.',
        divisionIds: null,
      },
      {
        name: 'Para pensar',
        description: 'Piden leer código, buscar herramientas y un poco de paciencia.',
        divisionIds: null,
      },
    ],
  });
  const [first, second] = await owner('GET', `${admin}/modules`);
  const challenges = await owner('GET', `${admin}/challenges`);
  const ids = (isEasy) =>
    challenges.filter((item) => (item.difficulty === 'easy') === isEasy).map(({ id }) => id);
  await owner('PATCH', `${admin}/challenges`, { ids: ids(true), moduleId: first.id });
  await owner('PATCH', `${admin}/challenges`, { ids: ids(false), moduleId: second.id });
  await owner('POST', `${admin}/challenges`, {
    name: 'La biblioteca del barrio',
    category: 'Web',
    difficulty: 'medium',
    description:
      'El buscador de la biblioteca encuentra libros, pero la base de datos guarda algo más. Esta página la subió la organización: es la de ejemplo del editor de retos.',
    state: 'visible',
    kind: 'site',
    siteId: site.id,
    scoring: 'static',
    points: 200,
    minPoints: 200,
    decay: 20,
    maxAttempts: null,
    connectionInfo: '',
    template: null,
    templateConfig: null,
    answers: [],
    hints: [{ content: 'Escribe una comilla simple en el buscador y mira qué pasa.', cost: 0 }],
    requires: [],
    moduleId: second.id,
    topics: ['Inyección SQL'],
    tags: ['página propia'],
    solution:
      "Lo que se escribe pasa a formar parte de la consulta. Con `' union select texto, '' from notas --` la página muestra otra tabla, y ahí está la respuesta.",
    solutionTime: 'solved',
  });
  await owner('PUT', `${admin}/event`, { ...event, showSubmissions: true, ratings: 'public' });
}

/** Una empresa que acaba de crear su página: todavía no cambia nada ni invita a nadie. */
async function createCustomer() {
  const customer = account('customer', 'empresa@ejemplo.invalid');
  // Su evento empieza dentro de una semana, a las 9:00 de Bolivia.
  const opening = Math.floor(Date.now() / day) * day + 7 * day + 13 * hour;
  await browser(customerSlug)('POST', '/organizations', {
    kind: 'company',
    name: 'Empresa de ejemplo',
    slug: customerSlug,
    accent: 'cobalt',
    theme: 'light',
    timeZone: 'America/La_Paz',
    pack: 'starter',
    account: { name: 'Cliente de ejemplo', email: customer.entra, password: customer.clave },
    event: {
      name: 'Semana de la seguridad',
      startsAt: new Date(opening).toISOString(),
      endsAt: new Date(opening + 8 * hour).toISOString(),
      mode: 'teams',
      registration: 'code',
    },
  });
  remember({ customerId: await idOf(customerSlug), customer });
}

/** Equipos con aciertos repartidos a lo largo del evento, para que el marcador tenga una historia. */
async function fillEvent() {
  await database.query('begin');
  const { rows: found } = await database.query(
    `select o.id as org, e.id as event from organizations o join events e on e.org_id = o.id where o.slug = $1`,
    [slug],
  );
  const { org, event } = found[0];
  const divisions = await list('divisions', event);
  const challenges = await list('challenges', event);
  const order = { easy: 0, medium: 1, hard: 2 };
  challenges.sort((a, b) => order[a.difficulty] - order[b.difficulty] || a.points - b.points);
  const { rows: required } = await database.query(
    'select challenge_id, required_id from challenge_requirements where org_id = $1',
    [org],
  );
  const { rows: hints } = await database.query('select * from challenge_hints where org_id = $1', [org]);
  const { rows: existing } = await database.query(
    `select t.id, p.membership_id from teams t join participants p on p.team_id = t.id where t.event_id = $1`,
    [event],
  );

  await competeFrom(existing[0].id, [existing[0].membership_id], 0.42);
  for (const [index, name] of teamNames.entries()) {
    const team = await insert('teams', {
      org_id: org,
      event_id: event,
      division_id: divisions[index % 5 < 3 ? 0 : 1].id,
      name,
      join_code: randomBytes(4).toString('hex').toUpperCase(),
      created_at: new Date(startedAt - (20 + index) * minute),
    });
    const members = [];
    for (let i = 0; i < 1 + Math.floor(random() * 4); i++) {
      const person = `${pick(firstNames)} ${pick(initials)}.`;
      const user = await insert('users', {
        name: person,
        email: `${randomBytes(8).toString('hex')}@ejemplo.invalid`,
      });
      const membership = await insert('memberships', {
        org_id: org,
        user_id: user,
        role: 'player',
        display_name: person,
      });
      await insert('participants', {
        org_id: org,
        event_id: event,
        membership_id: membership,
        team_id: team,
        is_captain: i === 0,
      });
      members.push(membership);
    }
    // Los últimos equipos todavía no responden nada.
    if (index < teamNames.length - 2)
      await competeFrom(team, members, 0.82 - (index / teamNames.length) * 0.78);
  }
  await insert('awards', {
    org_id: org,
    event_id: event,
    team_id: existing[0].id,
    points: 50,
    reason: 'Mejor explicación de una solución (ejemplo)',
    created_at: new Date(startedAt + 95 * minute),
  });
  await database.query('commit');

  /** Un equipo avanza de lo fácil a lo difícil; cuanto más `skill`, más rápido y con menos fallos. */
  async function competeFrom(team, members, skill) {
    let time = startedAt + (2 + random() * 14) * minute;
    const solved = new Set();
    for (const challenge of challenges) {
      const difficulty = order[challenge.difficulty];
      const open = required.every(
        (rule) => rule.challenge_id !== challenge.id || solved.has(rule.required_id),
      );
      if (!open) continue;
      if (random() > skill + 0.32 - difficulty * 0.22) {
        if (random() < 0.45) time = await fail(team, members, challenge, time, skill);
        continue;
      }
      if (random() < 0.5 - skill / 3) time = await fail(team, members, challenge, time, skill);
      const hint = hints.find((item) => item.challenge_id === challenge.id);
      const member = pick(members);
      time += (3 + random() * 12) * (1.5 - skill) * (1 + difficulty * 0.7) * minute;
      if (time > Date.now() - minute) return;
      const row = {
        org_id: org,
        event_id: event,
        challenge_id: challenge.id,
        team_id: team,
        membership_id: member,
      };
      if (hint && random() < 0.16)
        await insert('hint_unlocks', {
          org_id: org,
          event_id: event,
          hint_id: hint.id,
          team_id: team,
          membership_id: member,
          cost: hint.cost,
          created_at: new Date(time - minute),
        });
      const at = new Date(time);
      const submission = await insert('submissions', {
        ...row,
        answer: '(respuesta de ejemplo)',
        correct: true,
        created_at: at,
      });
      await insert('solves', { ...row, submission_id: submission, created_at: at });
      solved.add(challenge.id);
      if (random() < 0.3) await rate(challenge, member, new Date(time + minute));
    }
  }

  async function rate(challenge, member, at) {
    const positive = random() < 0.85 - order[challenge.difficulty] * 0.1;
    const comment = random() < 0.35 ? pick(positive ? praise : complaints) : '';
    await database.query(
      `insert into challenge_ratings (org_id, challenge_id, membership_id, positive, comment, created_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [org, challenge.id, member, positive, comment, at],
    );
  }

  async function fail(team, members, challenge, from, skill) {
    let time = from;
    for (let i = 0; i < 1 + Math.floor(random() * 3); i++) {
      time += (1 + random() * 5) * (1.6 - skill) * minute;
      if (time > Date.now() - minute) return time;
      await insert('submissions', {
        org_id: org,
        event_id: event,
        challenge_id: challenge.id,
        team_id: team,
        membership_id: pick(members),
        answer: pick(wrongAnswers),
        correct: false,
        created_at: new Date(time),
      });
    }
    return time;
  }
}

async function list(table, event) {
  const { rows } = await database.query(`select * from ${table} where event_id = $1 order by id`, [event]);
  return rows;
}

async function insert(table, values) {
  const names = Object.keys(values);
  const { rows } = await database.query(
    `insert into ${table} (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(values),
  );
  return rows[0].id;
}
