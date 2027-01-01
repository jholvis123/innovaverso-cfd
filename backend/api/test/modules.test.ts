import type {
  AdminChallenge,
  AdminChallengeRow,
  BoardView,
  ChallengeModule,
  Scoreboard,
  TeamDetail,
} from '@innovaverso/contracts';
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

const answer = (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  who.post(org.path(`/challenges/${challenge}/answer`), { answer: text });
const board = async (org: TestOrganization, who: Browser) =>
  ok<BoardView>(await who.get(org.path('/challenges')));
const names = async (org: TestOrganization, who: Browser) =>
  (await board(org, who)).challenges.map((challenge) => challenge.name);
const rows = async (org: TestOrganization) =>
  ok<AdminChallengeRow[]>(await org.owner.get(org.path('/admin/challenges')));
const saveModules = (org: TestOrganization, modules: Partial<ChallengeModule>[]) =>
  org.owner.put(org.path('/admin/modules'), {
    modules: modules.map((module) => ({ description: '', divisionIds: null, ...module })),
  });
const readModules = async (org: TestOrganization) =>
  ok<ChallengeModule[]>(await org.owner.get(org.path('/admin/modules')));

/** Una organización con dos divisiones, una persona en cada una y un módulo solo para la primera. */
async function withDivisions() {
  const org = await api.createOrganization({
    event: { ...newOrganization().event, divisions: ['Primero', 'Segundo'] },
  });
  const [first, second] = ok(await org.owner.get(org.path())).event.divisions.map(
    (division: { id: string }) => division.id,
  );
  ok(
    await saveModules(org, [
      { name: 'Para todos', description: 'Lo que ve cualquiera' },
      { name: 'Solo primero', divisionIds: [first] },
      { name: 'Nadie todavía', divisionIds: [] },
    ]),
  );
  const [everyone, own, nobody] = (await readModules(org)).map((module) => module.id);
  return {
    org,
    first,
    second,
    modules: { everyone: everyone!, own: own!, nobody: nobody! },
    ana: await org.join('Ana', { divisionId: first }),
    beto: await org.join('Beto', { divisionId: second }),
  };
}

describe('módulos y divisiones', () => {
  it('cada equipo ve lo que no tiene módulo y los módulos de su división', async () => {
    const { org, modules, ana, beto } = await withDivisions();
    await org.addChallenge({ name: 'Suelto' });
    await org.addChallenge({ name: 'Común', moduleId: modules.everyone });
    await org.addChallenge({ name: 'Reservado', moduleId: modules.own });
    await org.addChallenge({ name: 'Guardado', moduleId: modules.nobody });
    expect((await names(org, ana)).sort()).toEqual(['Común', 'Reservado', 'Suelto']);
    expect((await names(org, beto)).sort()).toEqual(['Común', 'Suelto']);
    expect((await board(org, ana)).modules).toEqual([
      { id: modules.everyone, name: 'Para todos', description: 'Lo que ve cualquiera' },
      { id: modules.own, name: 'Solo primero', description: '' },
    ]);
    // De un módulo que no es suyo no se sabe ni el nombre.
    expect((await board(org, beto)).modules.map((module) => module.name)).toEqual(['Para todos']);
    expect(await names(org, org.owner)).toHaveLength(4);
    expect(Object.fromEntries((await rows(org)).map((row) => [row.name, row.audience]))).toEqual({
      Suelto: 2,
      Común: 2,
      Reservado: 1,
      Guardado: 0,
    });
  });

  it('un reto de otra división no se abre por ningún camino', async () => {
    const { org, modules, ana, beto } = await withDivisions();
    const challenge = await org.addChallenge({
      moduleId: modules.own,
      hints: [{ content: 'Pista', cost: 0 }],
    });
    const form = new FormData();
    form.set('file', new Blob(['contenido']), 'datos.txt');
    const file = ok(await org.owner.post(org.path(`/admin/challenges/${challenge}/files`), form)).id;
    const hint = ok(await ana.get(org.path(`/challenges/${challenge}`))).hints[0].id;
    const path = (rest = '') => org.path(`/challenges/${challenge}${rest}`);
    for (const reply of [
      await beto.get(path()),
      await beto.get(path('/solves')),
      await beto.get(path('/submissions')),
      await beto.post(path(`/hints/${hint}`)),
      await beto.put(path('/rating'), { positive: true }),
      await beto.post(path('/copy')),
      await beto.get(org.path(`/files/${file}/datos.txt`)),
      await answer(org, beto, challenge),
    ])
      expect(reply.status).toBe(404);
    expect((await ana.get(org.path(`/files/${file}/datos.txt`))).status).toBe(200);
  });

  it('el marcador suma sus puntos, pero a los demás no les dice de qué reto son', async () => {
    const { org, modules, ana, beto } = await withDivisions();
    const own = await org.addChallenge({ name: 'Reservado', moduleId: modules.own });
    const common = await org.addChallenge({ name: 'Común' });
    for (const challenge of [own, common]) ok(await answer(org, ana, challenge));
    const seenBy = async (who: Browser) => {
      const { teams, categories } = ok<Scoreboard>(await who.get(org.path('/scoreboard')));
      const team = teams.find((item) => item.name === 'Ana')!;
      return { text: JSON.stringify(categories), points: team.points, solved: team.solved, id: team.id };
    };
    const seen = await seenBy(beto);
    expect(seen).toMatchObject({ points: 200, solved: [common] });
    expect(seen.text).not.toContain('Reservado');
    expect((await seenBy(ana)).solved.sort()).toEqual([own, common].sort());
    const profile = async (who: Browser) => ok<TeamDetail>(await who.get(org.path(`/teams/${seen.id}`)));
    expect(await profile(beto)).toMatchObject({ points: 200, solves: [{ name: 'Común' }], otherSolves: 1 });
    expect((await profile(ana)).otherSolves).toBe(0);
  });

  it('un requisito que el equipo no puede ver no lo deja fuera', async () => {
    const { org, modules, ana, beto } = await withDivisions();
    const required = await org.addChallenge({ moduleId: modules.own });
    const final = await org.addChallenge({ name: 'Final', requires: [required] });
    const locked = async (who: Browser) =>
      (await board(org, who)).challenges.find((challenge) => challenge.id === final)!.locked;
    expect([await locked(ana), await locked(beto)]).toEqual([true, false]);
    expect(ok(await answer(org, beto, final)).result).toBe('correct');
    expect(errorOf(await answer(org, ana, final)).code).toBe('locked');
  });

  it('quitar una división no abre su módulo, y quitar el módulo deja sus retos a la vista', async () => {
    const { org, modules, second, ana, beto } = await withDivisions();
    await org.addChallenge({ name: 'Reservado', moduleId: modules.own });
    await org.changeEvent({ divisions: [{ id: second, name: 'Segundo' }] });
    expect((await readModules(org))[1]).toMatchObject({ name: 'Solo primero', divisionIds: [] });
    expect([await names(org, ana), await names(org, beto)]).toEqual([[], []]);
    ok(await saveModules(org, [{ id: modules.everyone, name: 'Para todos' }]));
    expect([await names(org, ana), await names(org, beto)]).toEqual([['Reservado'], ['Reservado']]);
  });

  it('guarda el orden de la lista y rechaza lo que ya no existe', async () => {
    const { org, modules, first } = await withDivisions();
    ok(
      await saveModules(org, [
        { name: 'Nuevo' },
        { id: modules.own, name: 'Solo primero', divisionIds: [first] },
      ]),
    );
    expect((await readModules(org)).map((module) => module.name)).toEqual(['Nuevo', 'Solo primero']);
    expect(errorOf(await saveModules(org, [{ id: modules.nobody, name: 'Borrado' }])).code).toBe(
      'module_gone',
    );
    expect(
      errorOf(await saveModules(org, [{ name: 'Nuevo', divisionIds: [api.missingId()] }])).fields,
    ).toEqual({ 'modules.0.divisionIds': 'Una de esas divisiones ya no existe' });
    expect(
      errorOf(await org.owner.post(org.path('/admin/challenges'), newChallenge({ moduleId: modules.nobody })))
        .fields,
    ).toEqual({ moduleId: 'Ese módulo ya no existe. Elige otro' });
  });
});

describe('retos programados', () => {
  it('aparecen a su hora, sin que nadie haga nada', async () => {
    const org = await api.createOrganization();
    await org.addChallenge({ name: 'Ya está' });
    const publishAt = new Date(Date.now() + 1500).toISOString();
    const later = await org.addChallenge({ name: 'Más tarde', publishAt });
    await org.addChallenge({ name: 'Mañana', publishAt: inMinutes(24 * 60) });
    const ana = await org.join();
    expect(await board(org, ana)).toMatchObject({ challenges: [{ name: 'Ya está' }], nextAt: publishAt });
    expect((await ana.get(org.path(`/challenges/${later}`))).status).toBe(404);
    expect((await answer(org, ana, later)).status).toBe(404);
    expect(JSON.stringify(ok(await ana.get(org.path('/scoreboard'))).categories)).not.toContain('Más tarde');
    expect((await rows(org)).map((row) => [row.name, row.state, row.publishAt !== null]).sort()).toEqual([
      ['Mañana', 'visible', true],
      ['Más tarde', 'visible', true],
      ['Ya está', 'visible', false],
    ]);
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect((await names(org, ana)).sort()).toEqual(['Más tarde', 'Ya está']);
    expect(ok(await answer(org, ana, later)).result).toBe('correct');
  });

  it('no anuncia a un equipo los que no va a ver', async () => {
    const { org, modules, ana, beto } = await withDivisions();
    const publishAt = inMinutes(30);
    await org.addChallenge({ moduleId: modules.own, publishAt });
    expect([(await board(org, ana)).nextAt, (await board(org, beto)).nextAt]).toEqual([publishAt, null]);
  });
});

describe('orden de los retos', () => {
  it('lo elige la organización, y los demás van detrás de menos a más puntos', async () => {
    const org = await api.createOrganization();
    const [a, b, c, d] = [
      await org.addChallenge({ name: 'Uno', points: 10 }),
      await org.addChallenge({ name: 'Dos', points: 20 }),
      await org.addChallenge({ name: 'Tres', points: 30 }),
      await org.addChallenge({ name: 'Cuatro', points: 40 }),
    ];
    const ana = await org.join();
    expect(await board(org, ana)).toMatchObject({ ordered: false });
    expect(await names(org, ana)).toEqual(['Uno', 'Dos', 'Tres', 'Cuatro']);
    ok(await org.owner.put(org.path('/admin/challenges/order'), { ids: [d, b] }));
    expect(await names(org, ana)).toEqual(['Cuatro', 'Dos', 'Uno', 'Tres']);
    expect((await board(org, ana)).ordered).toBe(true);
    expect((await rows(org)).map((row) => [row.id, row.position])).toEqual([
      [d, 1],
      [b, 2],
      [a, null],
      [c, null],
    ]);
    ok(await org.owner.put(org.path('/admin/challenges/order'), { ids: [] }));
    expect(await names(org, ana)).toEqual(['Uno', 'Dos', 'Tres', 'Cuatro']);
  });
});

describe('varios retos a la vez', () => {
  it('cambia solo lo que se pide', async () => {
    const org = await api.createOrganization();
    const fixed = await org.addChallenge({ name: 'Fijo', points: 100 });
    const falling = await org.addChallenge({
      name: 'Bajan',
      scoring: 'decreasing',
      points: 500,
      minPoints: 300,
    });
    const other = await org.addChallenge({ name: 'Otro' });
    const ids = [fixed, falling];
    ok(await org.owner.patch(org.path('/admin/challenges'), { ids, category: 'Forense', points: 200 }));
    const read = async (id: string) =>
      ok<AdminChallenge>(await org.owner.get(org.path(`/admin/challenges/${id}`)));
    expect(await read(fixed)).toMatchObject({ category: 'Forense', points: 200, minPoints: 200 });
    expect(await read(falling)).toMatchObject({ category: 'Forense', points: 200, minPoints: 200 });
    expect(await read(other)).toMatchObject({ category: 'Varios', points: 100, state: 'visible' });
    const publishAt = inMinutes(60);
    ok(await org.owner.patch(org.path('/admin/challenges'), { ids, publishAt }));
    expect((await read(fixed)).publishAt).toBe(publishAt);
    ok(await org.owner.patch(org.path('/admin/challenges'), { ids, publishAt: null }));
    expect((await read(fixed)).publishAt).toBeNull();
  });

  it('borra varios, también si otro los propone como siguiente', async () => {
    const org = await api.createOrganization();
    const [one, two] = [await org.addChallenge(), await org.addChallenge()];
    const kept = await org.addChallenge({ name: 'Se queda', nextId: one });
    ok(await org.owner.post(org.path('/admin/challenges/delete'), { ids: [one, two] }));
    expect((await rows(org)).map((row) => row.id)).toEqual([kept]);
    expect(errorOf(await org.owner.post(org.path('/admin/challenges/delete'), { ids: [one] })).status).toBe(
      404,
    );
  });

  it('añade los de una lista, todos o ninguno', async () => {
    const org = await api.createOrganization();
    const add = (challenges: unknown[]) =>
      org.owner.post(org.path('/admin/challenges/import'), { challenges });
    const list = [
      newChallenge({ name: 'Uno', tags: ['Redes', 'redes', 'Básico'] }),
      newChallenge({ name: 'Dos', state: 'draft', answers: [] }),
    ];
    expect(errorOf(await add([...list, newChallenge({ name: 'Tres', answers: [] })]))).toMatchObject({
      status: 400,
      fields: { 'challenges.2.answers': 'Escribe la respuesta correcta para poder publicarlo' },
    });
    expect(
      errorOf(await add([...list, newChallenge({ name: 'Tres', moduleId: api.missingId() })])).status,
    ).toBe(400);
    expect(await rows(org)).toEqual([]);
    ok(await add(list));
    expect((await rows(org)).map(({ name, state, tags }) => ({ name, state, tags }))).toEqual([
      { name: 'Dos', state: 'draft', tags: [] },
      { name: 'Uno', state: 'visible', tags: ['redes', 'Básico'] },
    ]);
  });
});
