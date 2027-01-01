import type { AdminPerson, AdminPersonDetail, Credentials, Page } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Api,
  type Browser,
  errorOf,
  inMinutes,
  newChallenge,
  newOrganization,
  ok,
  startApi,
  type TestOrganization,
} from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const byTeams = (changes: object = {}) =>
  api.createOrganization({ event: { ...newOrganization().event, mode: 'teams', ...changes } });
const add = (org: TestOrganization, people: object[]) =>
  org.owner.post<Credentials[]>(org.path('/admin/people'), { people });
const list = async (org: TestOrganization, query = '') =>
  ok<Page<AdminPerson>>(await org.owner.get(org.path(`/admin/people?${query}`)));
const names = async (org: TestOrganization, query = '') =>
  (await list(org, query)).items.map((person) => person.name);
const idOf = async (org: TestOrganization, name: string) =>
  (await list(org, `search=${encodeURIComponent(name)}`)).items[0]!.id;
const teamsOf = async (org: TestOrganization) =>
  ok<{ name: string; members: { name: string; isCaptain: boolean }[] }[]>(
    await org.owner.get(org.path('/admin/teams')),
  ).map(({ name, members }) => [name, members.map((person) => person.name)]);
const signIn = async (org: TestOrganization, { username, password }: Credentials): Promise<Browser> => {
  const browser = api.browser(org.owner.host);
  ok(await browser.post(org.path('/session'), { identifier: username, password }));
  return browser;
};
const answer = (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  who.post(org.path(`/challenges/${challenge}/answer`), { answer: text });

describe('añadir personas', () => {
  it('crea cuentas con usuario, las inscribe y arma los equipos de la lista', async () => {
    const org = await byTeams({ divisions: ['4.º A', '4.º B'] });
    const [first] = ok(await org.owner.get(org.path())).event.divisions;
    const people = ok(
      await add(org, [
        { displayName: 'Ana María Quispe Rojas', team: 'Cóndores', divisionId: first.id },
        { displayName: 'Ana Quispe', team: 'cóndores' },
        { displayName: 'Luis Mamani', username: 'Lucho', password: 'clave propia' },
      ]),
    );
    expect(people.map(({ username, team }) => [username, team])).toEqual([
      ['ana.quispe', 'Cóndores'],
      ['ana.quispe2', 'cóndores'],
      ['lucho', null],
    ]);
    expect(people[0]!.password).toMatch(/^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
    expect(people[2]!.password).toBe('clave propia');
    expect(await teamsOf(org)).toEqual([['Cóndores', ['Ana María Quispe Rojas', 'Ana Quispe']]]);

    const ana = await signIn(org, people[0]!);
    expect(ok(await ana.get(org.path('/team')))).toMatchObject({
      isCaptain: true,
      members: 2,
      division: { name: '4.º A' },
    });
    expect(ok(await (await signIn(org, people[2]!)).get(org.path())).viewer).toMatchObject({
      role: 'player',
      enrolled: true,
      team: null,
    });
  });

  it('en un evento individual, cada persona entra con su propio lugar en el marcador', async () => {
    const org = await api.createOrganization();
    ok(await add(org, [{ displayName: 'Ana Quispe' }, { displayName: 'Luis Mamani' }]));
    expect(await teamsOf(org)).toEqual([
      ['Ana Quispe', ['Ana Quispe']],
      ['Luis Mamani', ['Luis Mamani']],
    ]);
    expect(errorOf(await add(org, [{ displayName: 'Eva' }, { displayName: 'ana quispe' }])).fields).toEqual({
      'people.1.displayName':
        'Ya hay otra persona que se llama «Ana Quispe» en este evento. Añade algo que las distinga.',
    });
    expect(await names(org)).not.toContain('Eva');
  });

  it('con un error en una fila no crea ninguna, y dice cuál es', async () => {
    const org = await byTeams();
    await org.changeEvent({ maxTeamSize: 2 });
    ok(await add(org, [{ displayName: 'Ana', username: 'ana', team: 'Uno' }]));
    const fields = async (...people: object[]) =>
      errorOf(await add(org, [{ displayName: 'Nueva' }, ...people])).fields;
    expect(await fields({ displayName: 'Beto', username: 'ana' })).toEqual({
      'people.1.username': 'El usuario «ana» ya existe.',
    });
    expect(
      await fields({ displayName: 'Beto', username: 'beto' }, { displayName: 'B', username: 'beto' }),
    ).toEqual({ 'people.2.displayName': 'Escribe al menos 2 caracteres' });
    expect(
      await fields({ displayName: 'Beto', username: 'beto' }, { displayName: 'Otro', username: 'beto' }),
    ).toEqual({ 'people.2.username': 'El usuario «beto» ya existe.' });
    expect(await fields({ displayName: 'Beto', team: 'Uno' }, { displayName: 'Caro', team: 'UNO' })).toEqual({
      'people.2.team': '«Uno» no tiene lugar: cada equipo admite 2 personas.',
    });
    expect(await names(org)).toEqual(['Quien organiza', 'Ana']);
  });

  it('una lista de un curso entero entra de una vez', async () => {
    const org = await byTeams();
    const people = Array.from({ length: 40 }, (_, index) => ({
      displayName: `Estudiante Número ${index + 1}`,
      team: `Equipo ${Math.floor(index / 4) + 1}`,
    }));
    const created = ok(await add(org, people));
    expect(new Set(created.map((person) => person.username)).size).toBe(40);
    expect(new Set(created.map((person) => person.password)).size).toBe(40);
    expect(await teamsOf(org)).toHaveLength(10);
    await signIn(org, created.at(-1)!);
  });
});

describe('varias personas a la vez', () => {
  it('bloquea, desbloquea y da contraseñas nuevas', async () => {
    const org = await byTeams();
    const people = ok(await add(org, [{ displayName: 'Ana', team: 'Uno' }, { displayName: 'Beto' }]));
    const ids = people.map((person) => person.id);
    const ana = await signIn(org, people[0]!);
    ok(await org.owner.patch(org.path('/admin/people'), { ids, blocked: true }));
    expect(errorOf(await ana.get(org.path('/teams'))).code).toBe('blocked');
    expect(await names(org, 'filter=blocked')).toEqual(['Ana', 'Beto']);
    ok(await org.owner.patch(org.path('/admin/people'), { ids, blocked: false }));
    expect((await ana.get(org.path('/teams'))).status).toBe(200);

    const renewed = ok(
      await org.owner.post<Credentials[]>(org.path('/admin/people/passwords'), { ids: ids.toReversed() }),
    );
    expect(renewed.map(({ name, username, team }) => [name, username, team])).toEqual([
      ['Beto', people[1]!.username, null],
      ['Ana', people[0]!.username, 'Uno'],
    ]);
    // La contraseña anterior y la sesión abierta dejan de servir.
    expect((await ana.get(org.path('/teams'))).status).toBe(401);
    expect(
      (await ana.post(org.path('/session'), { identifier: 'ana', password: people[0]!.password })).status,
    ).toBe(401);
    await signIn(org, renewed[1]!);
  });

  it('todo o nada: no toca a nadie si una de las personas no se puede cambiar', async () => {
    const org = await byTeams();
    const [ana] = ok(await add(org, [{ displayName: 'Ana' }]));
    const admin = await org.invite('admin');
    const ownerId = await idOf(org, 'Quien organiza');
    const remove = (who: Browser, ids: string[]) => who.post(org.path('/admin/people/delete'), { ids });
    expect(errorOf(await remove(admin, [ana!.id, ownerId])).code).toBe('owner_only');
    expect(errorOf(await remove(org.owner, [ana!.id, ownerId])).code).toBe('own_account');
    expect(errorOf(await remove(org.owner, [ana!.id, api.missingId()])).status).toBe(404);
    const passwords = await org.owner.post(org.path('/admin/people/passwords'), {
      ids: [ana!.id, await idOf(org, 'Persona admin')],
    });
    expect(errorOf(passwords).code).toBe('has_email');
    await signIn(org, ana!);
  });

  it('inscribe en el evento nuevo a quienes ya tienen cuenta', async () => {
    const org = await api.createOrganization();
    const people = ok(await add(org, [{ displayName: 'Ana' }, { displayName: 'Beto' }]));
    const create = (copyPeople?: boolean) =>
      org.owner.post(org.path('/admin/events'), {
        name: 'Otro evento',
        startsAt: inMinutes(-1),
        endsAt: inMinutes(60),
        copyChallenges: false,
        copyPeople,
      });
    ok(await create());
    expect(await names(org, 'filter=enrolled')).toEqual([]);
    expect(await names(org, 'filter=notEnrolled')).toEqual(['Ana', 'Beto']);
    const enroll = () =>
      org.owner.post(org.path('/admin/people/enroll'), { ids: people.map((person) => person.id) });
    ok(await enroll());
    ok(await enroll());
    expect(await names(org, 'filter=enrolled')).toEqual(['Ana', 'Beto']);
    expect(await teamsOf(org)).toHaveLength(2);
    // O todas juntas, al crear el evento.
    ok(await create(true));
    expect(await names(org, 'filter=enrolled')).toEqual(['Ana', 'Beto']);
  });

  it('un evento nuevo puede empezar con los mismos equipos, sin puntos ni sanciones', async () => {
    const org = await byTeams({ divisions: ['Mañana', 'Tarde'] });
    const [, afternoon] = ok(await org.owner.get(org.path())).event.divisions;
    const challenge = await org.addChallenge();
    const [ana] = ok(
      await add(org, [
        { displayName: 'Ana', team: 'Uno', divisionId: afternoon.id },
        { displayName: 'Beto', team: 'Uno' },
        { displayName: 'Caro' },
      ]),
    );
    ok(await answer(org, await signIn(org, ana!), challenge));
    const [before] = ok(await org.owner.get(org.path('/admin/teams')));
    ok(await org.owner.patch(org.path(`/admin/teams/${before.id}`), { banned: true }));
    ok(
      await org.owner.post(org.path('/admin/events'), {
        name: 'Revancha',
        startsAt: inMinutes(-1),
        endsAt: inMinutes(60),
        copyChallenges: true,
        copyPeople: true,
      }),
    );
    const [after] = ok(await org.owner.get(org.path('/admin/teams')));
    expect(after).toMatchObject({
      name: 'Uno',
      points: 0,
      banned: false,
      division: { name: 'Tarde' },
      members: [
        { name: 'Ana', isCaptain: true },
        { name: 'Beto', isCaptain: false },
      ],
    });
    expect(after.division.id).not.toBe(afternoon.id);
    expect(after.joinCode).not.toBe(before.joinCode);
    expect(await names(org, 'filter=noTeam')).toEqual(['Caro']);
    expect(ok(await org.owner.get(org.path('/admin/events')))).toMatchObject([
      { name: 'Revancha', people: 3, teams: 1 },
      { people: 3, teams: 1 },
    ]);
  });
});

describe('borrar personas', () => {
  it('se van con sus respuestas; el equipo sigue con quien queda', async () => {
    const org = await byTeams();
    const [one, two] = [await org.addChallenge(), await org.addChallenge()];
    const [ana, beto] = ok(
      await add(org, [
        { displayName: 'Ana', team: 'Uno' },
        { displayName: 'Beto', team: 'Uno' },
      ]),
    );
    ok(await answer(org, await signIn(org, ana!), one));
    ok(await answer(org, await signIn(org, beto!), two));
    const points = async () =>
      ok(await org.owner.get(org.path('/scoreboard'))).teams.map((team: { points: number }) => team.points);
    expect(await points()).toEqual([200]);
    ok(await org.owner.post(org.path('/admin/people/delete'), { ids: [ana!.id] }));
    expect(await points()).toEqual([100]);
    expect(ok(await org.owner.get(org.path('/admin/teams')))).toMatchObject([
      { name: 'Uno', members: [{ name: 'Beto', isCaptain: true }] },
    ]);
    // El usuario queda libre para otra persona.
    ok(await add(org, [{ displayName: 'Ana Nueva', username: ana!.username }]));
    // Al borrar a la última, el equipo desaparece porque ya no tiene respuestas.
    ok(await org.owner.post(org.path('/admin/people/delete'), { ids: [beto!.id] }));
    expect(await teamsOf(org)).toEqual([]);
  });

  it('a quien entra con correo le queda su cuenta, y sus retos se conservan', async () => {
    const [org, other] = await Promise.all([api.createOrganization(), api.createOrganization()]);
    const author = await org.invite('author');
    const { url } = ok(
      await other.owner.post(other.path('/admin/invitations'), {
        role: 'author',
        note: '',
        maxUses: 1,
        days: 1,
      }),
    );
    const { token } = ok(await author.post('/session/pass'));
    const elsewhere = api.browser(other.owner.host);
    ok(await elsewhere.post('/session/claim', { token }));
    ok(await elsewhere.post(other.path('/join'), { displayName: 'Autora', invitation: url.split('#')[1] }));
    const challenge = ok(
      await author.post(org.path('/admin/challenges'), {
        ...newChallenge({ name: 'De la autora' }),
      }),
    );
    ok(await org.owner.post(org.path('/admin/people/delete'), { ids: [await idOf(org, 'Persona author')] }));
    expect(errorOf(await author.get(org.path('/admin/challenges'))).code).toBe('not_member');
    expect(ok(await org.owner.get(org.path(`/admin/challenges/${challenge.id}`))).name).toBe('De la autora');
    expect((await elsewhere.get(other.path('/admin/challenges'))).status).toBe(200);
  });
});

describe('ficha de una persona', () => {
  it('cuenta sus aciertos, sus fallos y lo que le falta', async () => {
    const org = await byTeams();
    const [solved, tried, pending] = [
      await org.addChallenge({ name: 'Reto A', points: 50 }),
      await org.addChallenge({ name: 'Reto B' }),
      await org.addChallenge({ name: 'Reto C' }),
    ];
    const [ana, beto] = ok(
      await add(org, [
        { displayName: 'Ana', team: 'Uno' },
        { displayName: 'Beto', team: 'Uno' },
      ]),
    );
    const browser = await signIn(org, ana!);
    ok(await answer(org, browser, solved, 'flag{no}'));
    ok(await answer(org, browser, solved));
    ok(await answer(org, browser, tried, 'flag{no}'));
    ok(await answer(org, await signIn(org, beto!), pending));
    const detail = ok<AdminPersonDetail>(await org.owner.get(org.path(`/admin/people/${ana!.id}`)));
    expect(detail).toMatchObject({ name: 'Ana', login: ana!.username, team: { name: 'Uno' } });
    expect(detail.progress).toEqual([
      {
        id: solved,
        name: 'Reto A',
        category: 'Varios',
        points: 50,
        state: 'solved',
        attempts: 2,
        solvedAt: expect.any(String),
        by: 'Ana',
      },
      expect.objectContaining({ id: tried, state: 'tried', attempts: 1, solvedAt: null, by: null }),
      expect.objectContaining({ id: pending, state: 'pending', attempts: 0 }),
    ]);
    expect(
      ok<AdminPersonDetail>(await org.owner.get(org.path(`/admin/people/${await idOf(org, 'Quien')}`)))
        .progress,
    ).toBeNull();
  });

  it('cambia el usuario y el nombre; en individual, también el del marcador', async () => {
    const org = await api.createOrganization();
    const [ana, beto] = ok(await add(org, [{ displayName: 'Ana' }, { displayName: 'Beto' }]));
    const change = (id: string, body: object) => org.owner.patch(org.path(`/admin/people/${id}`), body);
    ok(await change(ana!.id, { displayName: 'Ana Quispe', username: 'anita' }));
    await signIn(org, { ...ana!, username: 'anita' });
    expect(await teamsOf(org)).toContainEqual(['Ana Quispe', ['Ana Quispe']]);
    expect(errorOf(await change(beto!.id, { username: 'anita' })).fields).toEqual({
      username: 'Ese usuario ya existe. Elige otro.',
    });
    expect(errorOf(await change(beto!.id, { displayName: 'ana quispe' })).fields).toEqual({
      displayName: 'Ese nombre ya está en uso en este evento. Elige otro.',
    });
    // Y al revés: el nombre del equipo de una persona es el suyo.
    const [team] = ok(await org.owner.get(org.path('/admin/teams?')));
    ok(await org.owner.patch(org.path(`/admin/teams/${team.id}`), { name: 'Anita Q.' }));
    expect(await names(org, 'search=Anita')).toEqual(['Anita Q.']);
  });

  it('la lista para Excel lleva a todas las personas con sus datos', async () => {
    const org = await byTeams();
    ok(
      await org.owner.put(org.path('/admin/fields'), {
        person: [
          {
            label: 'Código',
            hint: '',
            kind: 'text',
            options: [],
            required: true,
            editable: false,
            public: false,
          },
        ],
        team: [
          {
            label: 'Aula',
            hint: '',
            kind: 'text',
            options: [],
            required: false,
            editable: true,
            public: true,
          },
        ],
      }),
    );
    const { fields } = ok(await org.owner.get(org.path()));
    ok(
      await add(org, [
        { displayName: 'Ana', username: 'ana', team: 'Uno', details: { [fields.person[0].id]: '=A1' } },
        { displayName: 'Beto', username: 'beto' },
      ]),
    );
    const { body, headers } = await org.owner.get<string>(org.path('/admin/people.csv'));
    expect(headers.get('content-disposition')).toBe('attachment; filename="personas.csv"');
    expect(body.split('\r\n').slice(0, 4)).toEqual([
      'Nombre;Usuario o correo;Permiso;Estado;Equipo;División;Código;Aula (equipo)',
      `Quien organiza;${org.input.account!.email};Propietario;Sin inscribir;;;;`,
      "Ana;ana;Participante;Inscrita;Uno;;'=A1;",
      'Beto;beto;Participante;Inscrita;;;;',
    ]);
    expect(await names(org, 'filter=incomplete')).toEqual(['Beto']);
    expect((await list(org, 'search=beto')).items[0]).toMatchObject({ incomplete: true });
  });
});

it('un nombre difícil también consigue un usuario', async () => {
  const org = await byTeams();
  const people = ok(
    await add(
      org,
      ['李雷', 'Al', "O'Brien-Ñandú", `${'Maximiliano'.repeat(3)} Áé`, 'Persona'].map((displayName) => ({
        displayName,
      })),
    ),
  );
  expect(people.map((person) => person.username)).toEqual([
    'persona',
    'al10',
    'o.brien',
    'maximilianomaximilianomaxi',
    'persona2',
  ]);
});
