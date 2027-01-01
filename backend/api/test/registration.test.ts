import type { OrgProfile } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Api,
  type Browser,
  errorOf,
  inMinutes,
  newOrganization,
  ok,
  startApi,
  type TestOrganization,
  unique,
} from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const visitor = (org: TestOrganization) => api.browser(org.owner.host);
const viewer = async (org: TestOrganization, who = org.owner) =>
  ok<OrgProfile>(await who.get(org.path())).viewer;
const withRegistration = (
  registration: 'open' | 'invite' | 'closed' | 'code',
  mode: 'individual' | 'teams' = 'individual',
) => api.createOrganization({ event: { ...newOrganization().event, registration, mode } });
const personId = async (org: TestOrganization, name: string) =>
  ok(await org.owner.get(org.path(`/admin/people?search=${encodeURIComponent(name)}`))).items[0].id as string;

describe('inscribirse', () => {
  it('con código: usuario propio, sin correo, y vuelve a entrar con él', async () => {
    const org = await withRegistration('code');
    const { joinCode } = ok(await org.owner.get(org.path('/admin/event')));
    const written = `${joinCode.slice(0, 4).toLowerCase()} - ${joinCode.slice(4)}`;
    const ana = visitor(org);
    ok(
      await ana.post(org.path('/join'), {
        displayName: 'Ana Ñ.',
        username: 'ana.n',
        password: 'clave123',
        code: written,
      }),
    );
    expect(await viewer(org, ana)).toMatchObject({
      name: 'Ana Ñ.',
      login: 'ana.n',
      role: 'player',
      enrolled: true,
      team: { name: 'Ana Ñ.' },
    });

    const again = visitor(org);
    ok(await again.post(org.path('/session'), { identifier: 'ANA.N', password: 'clave123' }));
    expect(await viewer(org, again)).toMatchObject({ login: 'ana.n', enrolled: true });
    ok(await again.delete('/session'));
    expect(await viewer(org, again)).toBeNull();
  });

  it('el mismo usuario puede existir en dos organizaciones sin mezclarse', async () => {
    const [first, second] = await Promise.all([withRegistration('code'), withRegistration('code')]);
    const [one, two] = [
      await first.join('Ana', { username: 'ana' }),
      await second.join('Ana', { username: 'ana', password: 'otra clave' }),
    ];
    expect((await viewer(first, one))!.userId).not.toBe((await viewer(second, two))!.userId);
    const attempt = await visitor(second).post(second.path('/session'), {
      identifier: 'ana',
      password: 'clave123',
    });
    expect(errorOf(attempt)).toMatchObject({
      status: 401,
      message: 'El usuario o la contraseña no coinciden.',
    });
  });

  it('explica cada problema en su campo', async () => {
    const org = await withRegistration('code');
    const { joinCode } = ok(await org.owner.get(org.path('/admin/event')));
    await org.join('Ana', { username: 'ana' });
    const join = async (changes: object) => {
      const body = {
        displayName: 'Beto',
        username: unique('beto'),
        password: 'clave123',
        code: joinCode,
        ...changes,
      };
      return errorOf(await visitor(org).post(org.path('/join'), body)).fields;
    };
    expect(await join({ code: 'NOES' })).toEqual({
      code: 'Ese código no es correcto. Revísalo con la organización.',
    });
    expect(await join({ code: undefined })).toEqual({ code: 'Escribe el código de acceso.' });
    expect(await join({ username: 'ana' })).toEqual({ username: 'Ese usuario ya existe. Elige otro.' });
    expect(await join({ displayName: 'ana' })).toEqual({
      displayName: 'Ese nombre ya está en uso en este evento. Elige otro.',
    });
  });

  it('abierta: pide correo; cerrada y con invitación: no deja pasar sin enlace', async () => {
    const [open, invite, closed] = await Promise.all([
      withRegistration('open'),
      withRegistration('invite'),
      withRegistration('closed'),
    ]);
    const person = { displayName: 'Ana', username: 'ana', password: 'clave123' };
    expect(errorOf(await visitor(open).post(open.path('/join'), person)).fields).toEqual({
      email: 'Escribe tu correo',
    });
    ok(await visitor(open).post(open.path('/join'), { ...person, email: `${unique('ana')}@correo.test` }));
    expect(errorOf(await visitor(invite).post(invite.path('/join'), person)).code).toBe(
      'invitation_required',
    );
    expect(errorOf(await visitor(closed).post(closed.path('/join'), person)).code).toBe(
      'registration_closed',
    );
    // Las invitaciones sirven aunque las inscripciones estén cerradas.
    const { url } = ok(
      await closed.owner.post(closed.path('/admin/invitations'), {
        role: 'player',
        note: '4.º A',
        maxUses: 1,
        days: 1,
      }),
    );
    const invitation = url.split('#')[1];
    expect(url).toBe(`http://${closed.owner.host}/invitacion#${invitation}`);
    const guest = visitor(closed);
    expect(ok(await guest.get(closed.path(`/invitations/${invitation}`)))).toMatchObject({ role: 'player' });
    ok(
      await guest.post(closed.path('/join'), {
        displayName: 'Ana',
        email: `${unique('ana')}@correo.test`,
        password: 'clave123',
        invitation,
      }),
    );
    expect((await guest.get(closed.path(`/invitations/${invitation}`))).status).toBe(404);
  });

  it('una invitación de una persona no sirve para dos, aunque lleguen a la vez', async () => {
    const org = await withRegistration('invite');
    const { url } = ok(
      await org.owner.post(org.path('/admin/invitations'), { role: 'admin', note: '', maxUses: 50, days: 1 }),
    );
    const invitation = url.split('#')[1];
    const replies = await Promise.all(
      Array.from({ length: 4 }, () =>
        visitor(org).post(org.path('/join'), {
          displayName: 'Admin',
          email: `${unique('admin')}@correo.test`,
          password: 'una clave larga',
          invitation,
        }),
      ),
    );
    expect(replies.filter((reply) => reply.status === 204)).toHaveLength(1);
    const people = ok(await org.owner.get(org.path('/admin/people'))).items;
    expect(people.map((person: { role: string }) => person.role)).toEqual(['owner', 'admin']);
  });

  it('solo entran los correos de la organización, salvo con invitación', async () => {
    const org = await withRegistration('code');
    await org.changeEvent({ emailDomains: ['empresa.com', '*.edu.bo'] });
    const { joinCode } = ok(await org.owner.get(org.path('/admin/event')));
    const join = (who: Browser, changes: object) =>
      who.post(org.path('/join'), {
        displayName: unique('Persona'),
        password: 'clave123',
        code: joinCode,
        ...changes,
      });
    // Con dominios, el código no basta: hace falta un correo.
    expect(errorOf(await join(visitor(org), { username: 'ana' })).fields).toEqual({
      email: 'Escribe tu correo',
    });
    const other = { email: `${unique('ana')}@otra.com` };
    expect(errorOf(await join(visitor(org), other)).fields).toEqual({
      email: 'Este evento solo admite correos de empresa.com, *.edu.bo.',
    });
    ok(await join(visitor(org), { email: `${unique('ana')}@umsa.edu.bo` }));
    const { url } = ok(
      await org.owner.post(org.path('/admin/invitations'), { role: 'player', note: '', maxUses: 1, days: 1 }),
    );
    ok(await join(visitor(org), { ...other, invitation: url.split('#')[1] }));
    // También a quien ya tenía la sesión abierta desde otra organización.
    const [elsewhere, guest] = [await api.createOrganization(), visitor(org)];
    ok(await guest.post('/session/claim', { token: ok(await elsewhere.owner.post('/session/pass')).token }));
    expect(errorOf(await join(guest, {})).fields).toHaveProperty('email');
  });

  it('cuando se llenan los lugares no entra nadie más por su cuenta', async () => {
    const org = await withRegistration('open');
    await org.changeEvent({ maxPeople: 2 });
    const join = () =>
      visitor(org).post(org.path('/join'), {
        displayName: unique('Persona'),
        email: `${unique('ana')}@correo.test`,
        password: 'clave123',
      });
    expect(ok<OrgProfile>(await visitor(org).get(org.path())).full).toBe(false);
    const replies = await Promise.all(Array.from({ length: 4 }, join));
    expect(replies.map((reply) => reply.status).toSorted()).toEqual([204, 204, 409, 409]);
    expect(errorOf(replies.find((reply) => reply.status === 409)!).code).toBe('event_full');
    expect(ok<OrgProfile>(await visitor(org).get(org.path())).full).toBe(true);
    // Lo que añade la organización no cuenta con ese tope.
    ok(await org.owner.post(org.path('/admin/people'), { people: [{ displayName: 'Añadida a mano' }] }));
  });

  it('quien ya tiene cuenta se une a otra organización con su sesión', async () => {
    const [first, second] = await Promise.all([api.createOrganization(), withRegistration('open')]);
    const { token } = ok(await first.owner.post('/session/pass'));
    const person = visitor(second);
    ok(await person.post('/session/claim', { token }));
    expect(await viewer(second, person)).toMatchObject({ role: null, enrolled: false });
    expect(errorOf(await person.get(second.path('/challenges'))).code).toBe('not_member');
    ok(await person.post(second.path('/join'), { displayName: 'Desde otra' }));
    expect(await viewer(second, person)).toMatchObject({ role: 'player', enrolled: true });
    // El pase es de un solo uso.
    expect(errorOf(await visitor(second).post('/session/claim', { token })).code).toBe('pass_expired');
  });

  it('frena los intentos de adivinar una contraseña', async () => {
    const org = await api.createOrganization();
    await org.join('Ana', { username: 'ana' });
    const thief = visitor(org);
    const attempt = (password: string) => thief.post(org.path('/session'), { identifier: 'ana', password });
    for (let index = 0; index < 10; index++) expect((await attempt(`intento${index}`)).status).toBe(401);
    expect(errorOf(await attempt('clave123'))).toMatchObject({ status: 429 });
  });
});

describe('equipos', () => {
  it('crear, unirse con código, llenarse y salir', async () => {
    const org = await withRegistration('code', 'teams');
    await org.changeEvent({ maxTeamSize: 2 });
    const [ana, beto, caro] = [await org.join('Ana'), await org.join('Beto'), await org.join('Caro')];
    const challenge = await org.addChallenge();
    const attempt = errorOf(
      await ana.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{ok}' }),
    );
    expect(attempt).toMatchObject({ code: 'team_required' });

    ok(await ana.post(org.path('/team'), { name: 'Los Cóndores' }));
    const { joinCode, isCaptain } = ok(await ana.get(org.path('/team')));
    expect(isCaptain).toBe(true);
    ok(await beto.post(org.path('/team/join'), { code: joinCode.toLowerCase() }));
    expect(errorOf(await caro.post(org.path('/team/join'), { code: joinCode }))).toMatchObject({
      code: 'team_full',
      message: 'Ese equipo ya está completo: admite 2 personas.',
    });
    expect(errorOf(await caro.post(org.path('/team'), { name: 'los cóndores' })).fields).toEqual({
      name: 'Ese nombre ya está en uso en este evento. Elige otro.',
    });

    // Al salir quien lo creó, el equipo sigue con otra persona al frente.
    ok(await ana.post(org.path('/team/leave')));
    expect(ok(await beto.get(org.path('/team')))).toMatchObject({ isCaptain: true, members: 1 });
    ok(await beto.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{ok}' }));
    expect(errorOf(await beto.post(org.path('/team/leave'))).code).toBe('team_started');
  });

  it('la organización puede pasar a una persona a otro equipo', async () => {
    const org = await withRegistration('code', 'teams');
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await ana.post(org.path('/team'), { name: 'Uno' }));
    ok(await beto.post(org.path('/team'), { name: 'Dos' }));
    const teams = ok(await org.owner.get(org.path('/admin/teams')));
    const one = teams.find((team: { name: string }) => team.name === 'Uno').id;
    ok(await org.owner.patch(org.path(`/admin/people/${await personId(org, 'Beto')}`), { teamId: one }));
    expect(ok(await beto.get(org.path('/team')))).toMatchObject({
      name: 'Uno',
      members: 2,
      isCaptain: false,
    });
    // «Dos» quedó vacío y sin envíos: desaparece.
    expect(
      ok(await org.owner.get(org.path('/admin/teams'))).map((team: { name: string }) => team.name),
    ).toEqual(['Uno']);
  });
});

describe('manejar personas', () => {
  it('bloquear corta el acceso al momento', async () => {
    const org = await api.createOrganization();
    const ana = await org.join('Ana');
    ok(await org.owner.patch(org.path(`/admin/people/${await personId(org, 'Ana')}`), { blocked: true }));
    expect(errorOf(await ana.get(org.path('/challenges'))).code).toBe('blocked');
    expect(await viewer(org, ana)).toMatchObject({ role: null, blocked: true });
  });

  it('un enlace de contraseña nueva sirve una vez y cierra las sesiones abiertas', async () => {
    const org = await api.createOrganization();
    const ana = await org.join('Ana');
    const { url } = ok(
      await org.owner.post(org.path(`/admin/people/${await personId(org, 'Ana')}/password-link`)),
    );
    const token = url.split('#')[1];
    const change = () => visitor(org).post(org.path('/password-links'), { token, password: 'nueva clave' });
    ok(await change());
    expect((await change()).status).toBe(404);
    expect((await ana.get(org.path('/challenges'))).status).toBe(401);
    ok(await visitor(org).post(org.path('/session'), { identifier: ana.username, password: 'nueva clave' }));
  });

  it('una organización no puede cambiar la contraseña de una cuenta con correo', async () => {
    const org = await api.createOrganization();
    await org.invite('author');
    const id = await personId(org, 'Persona author');
    expect(errorOf(await org.owner.post(org.path(`/admin/people/${id}/password-link`))).code).toBe(
      'has_email',
    );
  });

  it('un administrador no toca a otro ni se da más permisos', async () => {
    const org = await api.createOrganization();
    const admin = await org.invite('admin');
    const [ownerId, adminId] = [await personId(org, 'Quien organiza'), await personId(org, 'Persona admin')];
    const change = (id: string, body: object) => admin.patch(org.path(`/admin/people/${id}`), body);
    expect(errorOf(await change(ownerId, { role: 'player' })).code).toBe('owner_only');
    expect(errorOf(await change(adminId, { role: 'owner' })).code).toBe('own_account');
    expect(
      errorOf(await org.owner.patch(org.path(`/admin/people/${ownerId}`), { role: 'player' })).code,
    ).toBe('own_account');
    const invitation = await admin.post(org.path('/admin/invitations'), {
      role: 'admin',
      note: '',
      maxUses: 1,
      days: 1,
    });
    expect(errorOf(invitation).code).toBe('owner_only');
  });

  it('para dar permisos hace falta correo y no haber competido', async () => {
    const org = await withRegistration('open');
    const challenge = await org.addChallenge();
    const ana = visitor(org);
    ok(
      await ana.post(org.path('/join'), {
        displayName: 'Ana',
        email: `${unique('ana')}@correo.test`,
        password: 'clave123',
      }),
    );
    ok(await ana.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{ok}' }));
    const promote = async (name: string) =>
      org.owner.patch(org.path(`/admin/people/${await personId(org, name)}`), { role: 'author' });
    expect(errorOf(await promote('Ana')).code).toBe('already_played');
    const beto = visitor(org);
    ok(
      await beto.post(org.path('/join'), {
        displayName: 'Beto',
        email: `${unique('beto')}@correo.test`,
        password: 'clave123',
      }),
    );
    ok(await promote('Beto'));
    expect(await viewer(org, beto)).toMatchObject({ role: 'author', enrolled: false, team: null });
    expect(ok(await org.owner.get(org.path('/teams'))).map((team: { name: string }) => team.name)).toEqual([
      'Ana',
    ]);
  });

  it('cambiar la contraseña pide la actual y conserva la sesión', async () => {
    const org = await api.createOrganization();
    const ana = await org.join('Ana');
    const change = (currentPassword: string) =>
      ana.post('/session/password', { currentPassword, newPassword: 'nueva clave' });
    expect(errorOf(await change('otra')).fields).toEqual({
      currentPassword: 'Esa no es tu contraseña actual.',
    });
    ok(await change('clave123'));
    expect((await ana.get(org.path('/challenges'))).status).toBe(200);
  });

  it('cambiar el correo pide la contraseña, y el nuevo sirve para entrar', async () => {
    const [org, other] = await Promise.all([api.createOrganization(), api.createOrganization()]);
    const email = `${unique('nuevo')}@correo.test`;
    const change = (body: object) => org.owner.put('/session/email', { email, password: 'otra', ...body });
    expect(errorOf(await change({})).fields).toEqual({ password: 'Esa no es tu contraseña.' });
    const password = 'una clave larga';
    expect(errorOf(await change({ password, email: other.input.account!.email })).fields).toEqual({
      email: 'Ese correo ya tiene otra cuenta.',
    });
    ok(await change({ password }));
    const enter = (identifier: string) => visitor(org).post(org.path('/session'), { identifier, password });
    expect((await enter(org.input.account!.email)).status).toBe(401);
    ok(await enter(email));
    const ana = await org.join('Ana');
    expect(errorOf(await ana.put('/session/email', { email, password: 'clave123' })).code).toBe('no_email');
  });

  it('después de terminar no se inscribe nadie más', async () => {
    const org = await api.createOrganization();
    await org.changeEvent({ endsAt: inMinutes(-1) });
    const { joinCode } = ok(await org.owner.get(org.path('/admin/event')));
    const body = { displayName: 'Tarde', username: 'tarde', password: 'clave123', code: joinCode };
    expect(errorOf(await visitor(org).post(org.path('/join'), body)).code).toBe('event_ended');
  });
});
