// Mide cómo responde la plataforma compilada en el momento más intenso de un evento, con datos desechables.
// Cada persona simulada hace lo mismo que su navegador: pasa por la web, mantiene la conexión en vivo y
// vuelve a pedir la lista de retos cuando llega un aviso.
//   npm run test:load
//   npm run test:load -- --personas=400 --segundos=60
import { randomBytes } from 'node:crypto';
import { Agent, request } from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { buffer } from 'node:stream/consumers';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { startDisposable } from './lib/disposable.mjs';

const { values } = parseArgs({
  options: { personas: { type: 'string', default: '200' }, segundos: { type: 'string', default: '30' } },
});
const [peopleCount, seconds] = [Number(values.personas), Number(values.segundos)];
const teamSize = 4;
const challengeCount = 40;
/** Segundos en los que entra todo el mundo al empezar. */
const arrival = 10;
/** Más de un segundo ya se nota al usar la página. */
const slow = 1000;
/** Si este programa se retrasa más que esto, mide su propio cansancio y no el de la plataforma. */
const ownLimit = 150;

const { url, logFile, close } = await startDisposable();
const { port } = new URL(url);
const slug = 'carga';
const host = `${slug}.localhost:${port}`;
const agent = new Agent({ keepAlive: true });
const times = new Map();
const failures = new Map();
const ownDelay = monitorEventLoopDelay({ resolution: 10 });
let finished = false;

const between = (from, to) => from + Math.random() * (to - from);
const record = (action, since) => {
  const list = times.get(action) ?? [];
  if (list.length === 0) times.set(action, list);
  list.push(performance.now() - since);
};
const fail = (action, reason) => {
  if (!finished) failures.set(`${action}: ${reason}`, (failures.get(`${action}: ${reason}`) ?? 0) + 1);
};

const read = ({ response, content }) =>
  String(response.headers['content-encoding'] === 'gzip' ? gunzipSync(content) : content);
const parse = (reply) => reply && JSON.parse(read(reply));

/** Una persona con su navegador: su dirección de red, sus cookies y su conexión en vivo. */
class Person {
  ip = `10.${randomBytes(3).join('.')}`;
  cookies = new Map();

  open(method, path, headers = {}, connections = agent) {
    return request({
      host: 'localhost',
      port,
      method,
      path,
      agent: connections,
      headers: {
        host,
        'x-forwarded-for': this.ip,
        'accept-encoding': 'gzip',
        cookie: [...this.cookies].map((pair) => pair.join('=')).join('; '),
        ...(method !== 'GET' && { origin: `http://${host}`, 'content-type': 'application/json' }),
        ...headers,
      },
    });
  }

  /** Pide algo y anota cuánto tardó en llegar entero. Devuelve el contenido sin abrir, o `null` si falló. */
  async visit(action, method, path, body) {
    const started = performance.now();
    try {
      const response = await new Promise((resolve, reject) =>
        this.open(method, path)
          .on('response', resolve)
          .on('error', reject)
          .end(body && JSON.stringify(body)),
      );
      const content = await buffer(response);
      record(action, started);
      for (const cookie of response.headers['set-cookie'] ?? []) {
        const [name, value] = cookie.split(';')[0].split(/=(.*)/s);
        this.cookies.set(name, value);
      }
      if (response.statusCode < 400) return { response, content };
      fail(action, `${response.statusCode} ${read({ response, content }).slice(0, 120)}`);
    } catch (error) {
      fail(action, error.code ?? error.message);
    }
    return null;
  }

  api(action, method, path, body) {
    return this.visit(action, method, `/api/v1/o/${slug}${path}`, body);
  }

  /** Mantiene abierta la conexión en vivo; termina de esperar cuando el servidor la acepta. */
  listen(onMessage) {
    return new Promise((resolve) => {
      this.open('GET', `/api/v1/o/${slug}/live`, { accept: 'text/event-stream' }, false)
        .on('response', (response) => {
          if (response.statusCode !== 200) fail('Conexión en vivo', response.statusCode);
          let rest = '';
          response.setEncoding('utf8').on('data', (chunk) => {
            const events = (rest + chunk).split('\n\n');
            rest = events.pop();
            for (const event of events) {
              const data = /^data: (.+)$/m.exec(event)?.[1];
              if (data) onMessage(JSON.parse(data));
            }
          });
          response.on('close', () => fail('Conexión en vivo', 'se cortó'));
          resolve();
        })
        .on('error', (error) => {
          fail('Conexión en vivo', error.code);
          resolve();
        })
        .end();
    });
  }
}

/** Igual que en la página: pregunta en algún momento del plazo y junta los avisos seguidos en una vez. */
function gathered(work) {
  let timer;
  let due = Number.POSITIVE_INFINITY;
  return (within) => {
    const delay = between(300, 300 + within);
    if (performance.now() + delay >= due) return;
    clearTimeout(timer);
    due = performance.now() + delay;
    timer = setTimeout(() => {
      due = Number.POSITIVE_INFINITY;
      if (!finished) work();
    }, delay);
  };
}

const answers = new Map();
const announcedAt = new Map();

async function prepareEvent() {
  const owner = new Person();
  const now = Date.now();
  await owner.visit('Crear la página', 'POST', '/api/v1/organizations', {
    kind: 'university',
    name: 'Prueba de carga',
    slug,
    accent: 'violet',
    theme: 'dark',
    timeZone: 'America/La_Paz',
    pack: 'empty',
    account: {
      name: 'Prueba',
      email: 'carga@correo.test',
      password: randomBytes(9).toString('base64url'),
    },
    event: {
      name: 'Evento de prueba',
      startsAt: new Date(now + 3_600_000).toISOString(),
      endsAt: new Date(now + 7_200_000).toISOString(),
      mode: 'teams',
      registration: 'code',
      divisions: [],
    },
  });
  for (let index = 1; index <= challengeCount; index++) {
    const name = `Reto ${index}`;
    const answer = `flag{respuesta-${index}}`;
    const reply = await owner.api('Crear un reto', 'POST', '/admin/challenges', {
      name,
      category: ['Web', 'Cripto', 'Forense', 'Redes', 'Varios'][index % 5],
      difficulty: ['easy', 'medium', 'hard'][index % 3],
      description: 'Lee con atención y escribe la respuesta. '.repeat(20),
      state: 'visible',
      scoring: 'decreasing',
      points: 500,
      minPoints: 100,
      decay: 20,
      maxAttempts: null,
      kind: 'question',
      siteId: null,
      connectionInfo: '',
      template: null,
      templateConfig: null,
      answers: [{ kind: 'exact', value: answer, tolerant: false }],
      hints: [],
      requires: [],
    });
    if (reply) answers.set(parse(reply).id, { name, answer });
  }
  const {
    joinCode,
    id: _,
    phase: __,
    paused: ___,
    ...settings
  } = parse(await owner.api('Ver el evento', 'GET', '/admin/event'));
  return { owner, joinCode, settings };
}

/** Se inscribe, entra en su equipo y abre la lista de retos. */
async function enter(team, index, joinCode) {
  const person = new Person();
  await wait(between(0, arrival * 1000));
  await person.visit('Abrir la inscripción', 'GET', '/registro');
  await person.api('Inscribirse', 'POST', '/join', {
    displayName: `Persona ${team.name} ${index}`,
    username: `p${randomBytes(6).toString('hex')}`,
    password: 'clave-de-prueba',
    code: joinCode,
  });
  if (index === 0) {
    await person.api('Crear o unirse a un equipo', 'POST', '/team', { name: team.name });
    team.ready(parse(await person.api('Mi equipo', 'GET', '/team'))?.joinCode);
  } else {
    await person.api('Crear o unirse a un equipo', 'POST', '/team/join', { code: await team.code });
  }
  await person.visit('Abrir la página de retos', 'GET', '/retos');
  const redraw = gathered(() => person.visit('Redibujar al cambiar el evento', 'GET', '/retos'));
  const refresh = gathered(() => person.api('Lista de retos', 'GET', '/challenges'));
  await person.listen((message) => {
    if (['scoreboard', 'solve'].includes(message.type) && team.started) refresh(message.within);
    if (message.type === 'event') redraw(message.within);
    const key = message.type === 'solve' ? `${message.team}/${message.challenge}` : message.title;
    if (announcedAt.has(key)) record('Llega un aviso en vivo', announcedAt.get(key));
  });
  return { person, team };
}

/** Abre retos y responde: más o menos la mitad de las veces, mal. */
async function compete({ person, team }, until) {
  // Todos esperan la misma cuenta atrás; la página la reparte en poco más de dos segundos.
  await wait(between(300, 2800));
  await person.visit('Abrir los retos al empezar', 'GET', '/retos');
  team.started = true;
  await wait(between(1000, 8000));
  while (performance.now() < until) {
    const [id, { name, answer }] = [...answers][Math.floor(Math.random() * answers.size)];
    await person.api('Abrir un reto', 'GET', `/challenges/${id}`);
    await wait(between(1500, 5000));
    // Más de diez fallos por minuto y la plataforma frena al equipo: aquí no se mide eso.
    const wrong = team.wrong < 8 && Math.random() < 0.5;
    if (wrong) team.wrong++;
    else if (!team.solved.has(id)) announcedAt.set(`${team.name}/${name}`, performance.now());
    team.solved.add(wrong ? '' : id);
    await person.api('Enviar una respuesta', 'POST', `/challenges/${id}/answer`, {
      answer: wrong ? 'flag{no}' : answer,
    });
    if (Math.random() < 0.3) await person.visit('Abrir el marcador', 'GET', '/marcador');
    await wait(between(3000, 10_000));
  }
}

function report() {
  const at = (sorted, part) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]);
  const rows = [...times].map(([action, list]) => {
    const sorted = list.toSorted((a, b) => a - b);
    return [
      action,
      {
        Veces: list.length,
        'Normal (ms)': at(sorted, 0.5),
        '95 de 100 (ms)': at(sorted, 0.95),
        'Peor (ms)': at(sorted, 1),
      },
    ];
  });
  console.table(Object.fromEntries(rows));
  const late = rows.filter(([, row]) => row['95 de 100 (ms)'] > slow).map(([action]) => action);
  if (late.length > 0) console.log(`Tardan más de un segundo: ${late.join(', ')}.`);
  for (const [reason, count] of failures) console.log(`Falló ${count} veces. ${reason}`);
  const delay = Math.round(ownDelay.percentile(99) / 1e6);
  if (delay > ownLimit)
    console.log(`Este equipo no pudo simular a tanta gente (se retrasó ${delay} ms): la medida no vale.`);
  const passed = late.length === 0 && failures.size === 0 && delay <= ownLimit;
  console.log(
    passed
      ? 'Sin fallos, y 95 de cada 100 respuestas llegaron en menos de un segundo.'
      : `Lo que escribieron los programas quedó en ${logFile}`,
  );
  return passed;
}

const { owner, joinCode, settings } = await prepareEvent();
const teams = Array.from({ length: Math.ceil(peopleCount / teamSize) }, (_, index) => {
  const { promise: code, resolve: ready } = Promise.withResolvers();
  return { name: `Equipo ${index + 1}`, code, ready, started: false, wrong: 0, solved: new Set() };
});
console.log(`Entran ${peopleCount} personas en ${arrival} segundos…`);
ownDelay.enable();
const players = await Promise.all(
  Array.from({ length: peopleCount }, (_, index) =>
    enter(teams[Math.floor(index / teamSize)], index % teamSize, joinCode),
  ),
);
console.log(`Empieza el evento y compiten durante ${seconds} segundos…`);
const startsAt = Date.now() + 8000;
await owner.api('Cambiar el evento', 'PUT', '/admin/event', {
  ...settings,
  startsAt: new Date(startsAt).toISOString(),
});
await wait(startsAt - Date.now());
const until = performance.now() + seconds * 1000;
const competing = Promise.all(players.map((player) => compete(player, until)));
await wait(seconds * 500);
const title = 'Aviso para todos';
announcedAt.set(title, performance.now());
await owner.api('Publicar un aviso', 'POST', '/admin/announcements', { title, body: '' });
await competing;
finished = true;
ownDelay.disable();

console.log(`\n${peopleCount} personas en ${teams.length} equipos, con ${challengeCount} retos:`);
const passed = report();
await close(passed ? 0 : 1);
