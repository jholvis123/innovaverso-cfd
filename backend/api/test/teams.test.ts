import type { AdminTeam, AdminTeamDetail, MyTeam, PersonProfile } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Api,
  type Browser,
  errorOf,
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

const withTeams = (changes: object = {}) =>
  api.createOrganization({ event: { ...newOrganization().event, mode: 'teams', ...changes } });
const answer = (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  who.post(org.path(`/challenges/${challenge}/answer`), { answer: text });
const mine = async (org: TestOrganization, who: Browser) => ok<MyTeam>(await who.get(org.path('/team')));
const adminTeams = async (org: TestOrganization) =>
  ok<AdminTeam[]>(await org.owner.get(org.path('/admin/teams')));

/** Ana arma un equipo y Beto se une. */
async function pair(org: TestOrganization) {
  const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
  ok(await ana.post(org.path('/team'), { name: 'Uno' }));
  ok(await beto.post(org.path('/team/join'), { code: (await mine(org, ana)).joinCode }));
  const people = (await mine(org, ana)).people;
  const idOf = (name: string) => people.find((person) => person.name === name)!.id;
  return { ana, beto, idOf };
}

describe('el propio equipo', () => {
  it('quien lo encabeza le cambia el nombre, pasa el mando y saca a alguien', async () => {
    const org = await withTeams();
    const { ana, beto, idOf } = await pair(org);
    const caro = await org.join('Caro');
    ok(await caro.post(org.path('/team'), { name: 'Dos' }));
    const rename = (who: Browser, name: string) => who.patch(org.path('/team'), { name });
    ok(await rename(ana, 'Los Cóndores'));
    expect(errorOf(await rename(beto, 'Otro')).code).toBe('captain_only');
    expect(errorOf(await rename(ana, 'DOS')).fields).toEqual({
      name: 'Ese nombre ya está en uso en este evento. Elige otro.',
    });
    ok(await ana.patch(org.path('/team'), { captainId: idOf('Beto') }));
    expect(await mine(org, beto)).toMatchObject({ name: 'Los Cóndores', isCaptain: true, started: false });
    expect(errorOf(await ana.delete(org.path(`/team/members/${idOf('Beto')}`))).code).toBe('captain_only');
    expect(errorOf(await beto.delete(org.path(`/team/members/${idOf('Beto')}`))).code).toBe('yourself');
    ok(await beto.delete(org.path(`/team/members/${idOf('Ana')}`)));
    expect((await ana.get(org.path('/team'))).status).toBe(404);
    expect((await beto.delete(org.path(`/team/members/${idOf('Ana')}`))).status).toBe(404);
  });

  it('se deshace y cada persona puede armar otro, hasta que envía la primera respuesta', async () => {
    const org = await withTeams();
    const challenge = await org.addChallenge();
    const { ana, beto, idOf } = await pair(org);
    expect(errorOf(await beto.delete(org.path('/team'))).code).toBe('captain_only');
    ok(await ana.delete(org.path('/team')));
    expect(await adminTeams(org)).toEqual([]);
    ok(await beto.post(org.path('/team'), { name: 'Uno' }));
    ok(await ana.post(org.path('/team/join'), { code: (await mine(org, beto)).joinCode }));
    ok(await answer(org, ana, challenge, 'flag{no}'));
    expect((await mine(org, beto)).started).toBe(true);
    expect(errorOf(await beto.delete(org.path('/team'))).code).toBe('team_started');
    expect(errorOf(await beto.delete(org.path(`/team/members/${idOf('Ana')}`))).code).toBe('team_started');
    // El nombre y quién lo encabeza sí pueden cambiar.
    ok(await beto.patch(org.path('/team'), { name: 'Dos' }));
  });

  it('la organización puede armar los equipos ella misma y fijar los nombres', async () => {
    const org = await withTeams();
    await org.changeEvent({ teamCreation: false, nameChanges: false });
    const ana = await org.join('Ana');
    expect(errorOf(await ana.post(org.path('/team'), { name: 'Uno' })).code).toBe('teams_by_staff');
    const { id } = ok(await org.owner.post(org.path('/admin/teams'), { name: 'Uno', divisionId: null }));
    const [team] = await adminTeams(org);
    expect(team).toMatchObject({ id, name: 'Uno', members: [] });
    ok(await ana.post(org.path('/team/join'), { code: team!.joinCode }));
    expect(errorOf(await ana.post(org.path('/team/leave'))).code).toBe('teams_by_staff');
    expect(errorOf(await ana.delete(org.path('/team'))).code).toBe('teams_by_staff');
    expect(errorOf(await ana.patch(org.path('/team'), { name: 'Dos' })).code).toBe('names_locked');
    expect(errorOf(await ana.put(org.path('/me'), { displayName: 'Anita', details: {} })).code).toBe(
      'names_locked',
    );
  });

  it('el evento admite una cantidad de equipos, aunque lleguen a la vez', async () => {
    const org = await withTeams();
    await org.changeEvent({ maxTeams: 2 });
    const people = await Promise.all(['Ana', 'Beto', 'Caro', 'Dani'].map((name) => org.join(name)));
    const replies = await Promise.all(
      people.map((who, index) => who.post(org.path('/team'), { name: `Equipo ${index}` })),
    );
    expect(replies.map((reply) => reply.status).toSorted()).toEqual([204, 204, 409, 409]);
    expect(errorOf(replies.find((reply) => reply.status === 409)!)).toMatchObject({
      code: 'teams_full',
      message: 'Ya están los 2 equipos que admite el evento. Únete a uno con su código.',
    });
    // La organización sí puede añadir otro.
    ok(await org.owner.post(org.path('/admin/teams'), { name: 'Extra', divisionId: null }));
  });
});

describe('ficha pública de una persona', () => {
  it('muestra lo que resolvió ella y respeta el marcador congelado', async () => {
    const org = await withTeams();
    const [one, two] = [
      await org.addChallenge({ name: 'Primero', points: 50 }),
      await org.addChallenge({ name: 'Segundo' }),
    ];
    const { ana, beto, idOf } = await pair(org);
    const caro = await org.join('Caro');
    ok(await answer(org, ana, one));
    ok(await answer(org, beto, two));
    const profile = async (who: Browser) =>
      ok<PersonProfile>(await who.get(org.path(`/people/${idOf('Ana')}`)));
    expect(await profile(caro)).toEqual({
      id: idOf('Ana'),
      name: 'Ana',
      team: { id: expect.any(String), name: 'Uno' },
      facts: [],
      points: 50,
      solves: [{ challengeId: one, name: 'Primero', category: 'Varios', points: 50, at: expect.any(String) }],
      otherSolves: 0,
    });
    await org.changeEvent({ freezeAt: new Date(Date.now() - 30_000).toISOString() });
    expect((await profile(caro)).solves).toEqual([]);
    expect((await profile(beto)).solves).toHaveLength(1);
    // De un equipo oculto no se ve ni a sus personas.
    const [team] = await adminTeams(org);
    ok(await org.owner.patch(org.path(`/admin/teams/${team!.id}`), { hidden: true }));
    expect((await caro.get(org.path(`/people/${idOf('Ana')}`))).status).toBe(404);
    expect((await beto.get(org.path(`/people/${idOf('Ana')}`))).status).toBe(200);
  });
});

describe('administrar equipos', () => {
  it('su ficha dice cómo va con cada reto y permite elegir quién lo encabeza', async () => {
    const org = await withTeams();
    const [one, two] = [
      await org.addChallenge({ name: 'Uno a uno' }),
      await org.addChallenge({ name: 'Zeta' }),
    ];
    const { beto } = await pair(org);
    ok(await answer(org, beto, one));
    const [team] = await adminTeams(org);
    const path = org.path(`/admin/teams/${team!.id}`);
    const detail = ok<AdminTeamDetail>(await org.owner.get(path));
    expect(detail.progress).toMatchObject([
      { id: one, state: 'solved', by: 'Beto', attempts: 1 },
      { id: two, state: 'pending', by: null, attempts: 0 },
    ]);
    const next = detail.members.find((person) => person.name === 'Beto')!;
    ok(await org.owner.patch(path, { captainId: next.id }));
    expect((await mine(org, beto)).isCaptain).toBe(true);
    expect(errorOf(await org.owner.patch(path, { captainId: api.missingId() })).fields).toEqual({
      captainId: 'Esa persona no está en el equipo.',
    });
  });

  it('borrar un equipo se lleva sus puntos, no a sus personas', async () => {
    const org = await withTeams();
    const challenge = await org.addChallenge();
    const { ana } = await pair(org);
    ok(await answer(org, ana, challenge));
    const [team] = await adminTeams(org);
    ok(await org.owner.post(org.path(`/admin/teams/${team!.id}/awards`), { points: 10, reason: 'Orden' }));
    ok(await org.owner.post(org.path('/admin/teams/delete'), { ids: [team!.id] }));
    expect(await adminTeams(org)).toEqual([]);
    expect(ok(await org.owner.get(org.path('/admin/submissions'))).total).toBe(0);
    expect(ok(await ana.get(org.path())).viewer).toMatchObject({ enrolled: true, team: null });
    ok(await ana.post(org.path('/team'), { name: 'Uno' }));
  });

  it('en un evento individual, sale del evento y conserva su cuenta', async () => {
    const org = await api.createOrganization();
    const ana = await org.join('Ana');
    const [team] = await adminTeams(org);
    ok(await org.owner.post(org.path('/admin/teams/delete'), { ids: [team!.id] }));
    expect(ok(await ana.get(org.path())).viewer).toMatchObject({ role: 'player', enrolled: false });
  });

  it('varios a la vez: división, marcador y sanciones', async () => {
    const org = await withTeams({ divisions: ['Mañana', 'Tarde'] });
    const [morning, afternoon] = ok(await org.owner.get(org.path())).event.divisions;
    for (const name of ['Uno', 'Dos', 'Tres'])
      ok(await org.owner.post(org.path('/admin/teams'), { name, divisionId: morning.id }));
    const ids = (await adminTeams(org)).filter(({ name }) => name !== 'Tres').map(({ id }) => id);
    const change = (body: object) => org.owner.patch(org.path('/admin/teams'), { ids, ...body });
    ok(await change({ divisionId: afternoon.id, hidden: true }));
    const state = async () =>
      Object.fromEntries(
        (await adminTeams(org)).map(({ name, division, hidden, banned }) => [
          name,
          [division?.name, hidden, banned],
        ]),
      );
    expect(await state()).toEqual({
      Uno: ['Tarde', true, false],
      Dos: ['Tarde', true, false],
      Tres: ['Mañana', false, false],
    });
    ok(await change({ hidden: false, banned: true }));
    expect((await state()).Uno).toEqual(['Tarde', false, true]);
    expect(errorOf(await change({ divisionId: api.missingId() })).fields).toEqual({
      divisionId: 'Esa división ya no existe. Elige otra',
    });
    const { items } = ok(await org.owner.get(org.path('/admin/activity')));
    expect(items.slice(0, 2).map((row: { what: string }) => row.what)).toEqual([
      'sancionó a 2 equipos',
      'volvió a mostrar en el marcador a 2 equipos',
    ]);
  });
});
