import type { AdminChallenge, AnswerResult, ChallengeDetail, OwnSubmission } from '@innovaverso/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { remainingAttempts } from '../dist/challenges/solving.js';
import {
  type Api,
  type Browser,
  errorOf,
  inMinutes,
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

const answer = (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  who.post<AnswerResult>(org.path(`/challenges/${challenge}/answer`), { answer: text });
const detail = async (org: TestOrganization, who: Browser, challenge: string) =>
  ok<ChallengeDetail>(await who.get(org.path(`/challenges/${challenge}`)));
const points = async (org: TestOrganization) =>
  ok(await org.owner.get(org.path('/scoreboard'))).teams.map((team: { points: number }) => team.points);
const exact = (...values: string[]) =>
  values.map((value) => ({ kind: 'exact' as const, value, tolerant: false }));

/** Un evento por equipos con Ana y Beto en el mismo equipo. */
async function withPair() {
  const org = await api.createOrganization({ event: { mode: 'teams' } as never });
  const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
  ok(await ana.post(org.path('/team'), { name: 'Uno' }));
  const { joinCode } = ok(await ana.get(org.path('/team')));
  ok(await beto.post(org.path('/team/join'), { code: joinCode }));
  return { org, ana, beto };
}

describe('un reto que pide varias respuestas', () => {
  it('se resuelve al encontrarlas todas, en cualquier orden', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ answers: exact('uno', 'dos', 'tres'), solveRule: 'all' });
    const ana = await org.join('Ana');
    expect(await detail(org, ana, challenge)).toMatchObject({
      solveRule: 'all',
      parts: { done: 0, total: 3, waiting: [] },
    });
    expect(ok(await answer(org, ana, challenge, 'dos'))).toEqual({
      result: 'partial',
      message: 'Es correcta. Faltan 2 respuestas para resolver el reto.',
      attemptsLeft: null,
    });
    expect(ok(await answer(org, ana, challenge, 'dos'))).toMatchObject({
      result: 'repeated',
      message: 'Esa respuesta ya contaba. Faltan 2 respuestas para resolver el reto.',
    });
    expect(ok(await answer(org, ana, challenge, 'cuatro')).result).toBe('incorrect');
    expect(ok(await answer(org, ana, challenge, 'uno')).message).toBe(
      'Es correcta. Falta 1 respuesta para resolver el reto.',
    );
    expect(await points(org)).toEqual([0]);
    expect(ok(await answer(org, ana, challenge, 'tres')).result).toBe('correct');
    expect(await points(org)).toEqual([100]);
    // La repetida no se guardó: no dice nada nuevo.
    const sent = ok<OwnSubmission[]>(await ana.get(org.path(`/challenges/${challenge}/submissions`)));
    expect(sent.map((row) => [row.answer, row.result])).toEqual([
      ['tres', 'correct'],
      ['uno', 'partial'],
      ['cuatro', 'incorrect'],
      ['dos', 'partial'],
    ]);
  });

  it('una respuesta parcial no gasta intentos ni cuenta como reto resuelto', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge({
      answers: exact('uno', 'dos'),
      solveRule: 'all',
      maxAttempts: 2,
    });
    const second = await org.addChallenge({ requires: [first] });
    const ana = await org.join();
    expect(ok(await answer(org, ana, first, 'uno'))).toMatchObject({ result: 'partial', attemptsLeft: 2 });
    expect(await detail(org, ana, first)).toMatchObject({ solved: false, solveCount: 0, attemptsLeft: 2 });
    expect(errorOf(await answer(org, ana, second)).code).toBe('locked');
  });

  it('con una sola respuesta escrita se comporta como cualquier otro', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ solveRule: 'all' });
    const ana = await org.join();
    expect(await detail(org, ana, challenge)).toMatchObject({ solveRule: 'any', parts: null });
    expect(ok(await answer(org, ana, challenge)).result).toBe('correct');
  });

  it('si la organización pide menos, quien ya lo tenía todo lo gana desde su última respuesta', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ answers: exact('uno', 'dos'), solveRule: 'all' });
    const ana = await org.join();
    ok(await answer(org, ana, challenge, 'uno'));
    const saved = ok<AdminChallenge>(await org.owner.get(org.path(`/admin/challenges/${challenge}`)));
    ok(
      await org.owner.put(org.path(`/admin/challenges/${challenge}`), {
        ...saved,
        siteId: null,
        answers: exact('uno'),
      }),
    );
    expect(await points(org)).toEqual([100]);
  });
});

describe('un reto que responde cada integrante', () => {
  it('dice quién falta y se resuelve con la última persona', async () => {
    const { org, ana, beto } = await withPair();
    const challenge = await org.addChallenge({ solveRule: 'members' });
    expect(ok(await answer(org, ana, challenge))).toMatchObject({
      result: 'partial',
      message: 'Es correcta. Falta por responder Beto.',
    });
    expect(ok(await answer(org, ana, challenge)).result).toBe('repeated');
    expect((await detail(org, beto, challenge)).parts).toEqual({ done: 1, total: 2, waiting: ['Beto'] });
    expect(ok(await answer(org, beto, challenge)).result).toBe('correct');
    expect(await points(org)).toEqual([100]);
  });

  it('si quien faltaba sale del equipo, basta con volver a enviar la respuesta', async () => {
    const { org, ana } = await withPair();
    const challenge = await org.addChallenge({ solveRule: 'members' });
    ok(await answer(org, ana, challenge));
    const people = ok(await org.owner.get(org.path('/admin/people'))).items;
    const beto = people.find((person: { name: string }) => person.name === 'Beto').id;
    ok(await org.owner.patch(org.path(`/admin/people/${beto}`), { teamId: null }));
    expect(ok(await answer(org, ana, challenge)).result).toBe('correct');
  });

  it('en un evento individual basta con una respuesta', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ solveRule: 'members' });
    const ana = await org.join();
    expect((await detail(org, ana, challenge)).parts).toBeNull();
    expect(ok(await answer(org, ana, challenge)).result).toBe('correct');
  });
});

describe('pistas en orden', () => {
  it('cada una espera a la anterior', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({
      hintsInOrder: true,
      hints: [
        { title: 'Dónde mirar', content: 'En la cabecera', cost: 0 },
        { content: 'En la segunda línea', cost: 0 },
      ],
    });
    const ana = await org.join();
    const [first, second] = (await detail(org, ana, challenge)).hints;
    expect([first, second]).toMatchObject([
      { title: 'Dónde mirar', unlocked: false, waits: false, content: null },
      { title: '', unlocked: false, waits: true, content: null },
    ]);
    const open = (hint: string) => ana.post(org.path(`/challenges/${challenge}/hints/${hint}`));
    expect(errorOf(await open(second!.id))).toMatchObject({ status: 403, code: 'hint_waits' });
    expect(ok(await open(first!.id))).toMatchObject({ unlocked: true, content: 'En la cabecera' });
    expect((await detail(org, ana, challenge)).hints[1]).toMatchObject({ waits: false, unlocked: false });
    expect(ok(await open(second!.id))).toMatchObject({ content: 'En la segunda línea' });
  });
});

describe('solución y reto siguiente', () => {
  it('la solución la lee solo quien corresponde', async () => {
    const org = await api.createOrganization();
    const [ana, beto] = [await org.join(), await org.join()];
    const ids: Record<string, string> = {};
    for (const solutionTime of ['never', 'solved', 'ended', 'always'] as const) {
      ids[solutionTime] = await org.addChallenge({ solution: 'Paso a paso', solutionTime });
      ok(await answer(org, ana, ids[solutionTime]));
    }
    const readers = async (who: Browser) => {
      const able: string[] = [];
      for (const [time, id] of Object.entries(ids))
        if ((await detail(org, who, id)).solution === 'Paso a paso') able.push(time);
      return able;
    };
    expect(await readers(ana)).toEqual(['solved', 'always']);
    expect(await readers(beto)).toEqual(['always']);
    expect(await readers(org.owner)).toEqual(['never', 'solved', 'ended', 'always']);
    await org.changeEvent({ endsAt: inMinutes(-1) });
    expect(await readers(ana)).toEqual(['solved', 'ended', 'always']);
    expect(await readers(beto)).toEqual(['ended', 'always']);
  });

  it('al terminar el evento se abren los retos que tenían requisitos', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge();
    const second = await org.addChallenge({ requires: [first], description: 'Para repasar' });
    const ana = await org.join();
    expect(await detail(org, ana, second)).toMatchObject({ locked: true, description: '' });
    await org.changeEvent({ endsAt: inMinutes(-1) });
    expect(await detail(org, ana, second)).toMatchObject({ locked: false, description: 'Para repasar' });
  });

  it('propone el siguiente solo si se puede ver, y lo olvida si se borra', async () => {
    const org = await api.createOrganization();
    const next = await org.addChallenge({ name: 'El siguiente' });
    const challenge = await org.addChallenge({ nextId: next });
    const ana = await org.join();
    expect((await detail(org, ana, challenge)).next).toEqual({ id: next, name: 'El siguiente' });
    ok(await org.owner.patch(org.path('/admin/challenges'), { ids: [next], state: 'hidden' }));
    expect((await detail(org, ana, challenge)).next).toBeNull();
    ok(await org.owner.delete(org.path(`/admin/challenges/${next}`)));
    expect(ok(await org.owner.get(org.path(`/admin/challenges/${challenge}`))).nextId).toBeNull();
  });
});

describe('intentos', () => {
  it('vuelven todos cuando pasa la espera', () => {
    const now = new Date('2026-03-10T15:00:00Z');
    const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
    const left = (total: number, last: Date | null, wait: number | null = 10) =>
      remainingAttempts(3, wait, { total, last }, now);
    expect(remainingAttempts(null, 10, { total: 50, last: ago(1) }, now)).toEqual({
      left: null,
      retryAt: null,
    });
    expect(left(0, null)).toEqual({ left: 3, retryAt: null });
    expect(left(2, ago(1))).toEqual({ left: 1, retryAt: null });
    expect(left(3, ago(1))).toEqual({ left: 0, retryAt: new Date('2026-03-10T15:09:00Z') });
    expect(left(3, ago(10))).toEqual({ left: 3, retryAt: null });
    expect(left(4, ago(1))).toEqual({ left: 2, retryAt: null });
    expect(left(6, ago(1)).left).toBe(0);
    // Sin espera, los intentos se acaban para siempre.
    expect(left(3, ago(600), null)).toEqual({ left: 0, retryAt: null });
  });

  it('un equipo que los gastó espera los minutos que pide el evento', async () => {
    const org = await api.createOrganization();
    await org.changeEvent({ retryMinutes: 10 });
    const challenge = await org.addChallenge({ maxAttempts: 2 });
    const ana = await org.join();
    ok(await answer(org, ana, challenge, 'flag{no}'));
    expect(ok(await answer(org, ana, challenge, 'flag{no}'))).toMatchObject({
      message: 'No es correcta. Era el último intento: podrás volver a responder en 10 minutos.',
      attemptsLeft: 0,
    });
    const blocked = errorOf(await answer(org, ana, challenge));
    expect(blocked).toMatchObject({
      status: 429,
      message: 'Usaste todos tus intentos. Espera 10 minutos y vuelve a intentarlo.',
    });
    const { retryAt, attemptsLeft } = await detail(org, ana, challenge);
    expect(attemptsLeft).toBe(0);
    expect(new Date(retryAt!).getTime() - Date.now()).toBeGreaterThan(9 * 60_000);

    const database = new pg.Client({ connectionString: inject('ownerUrl') });
    await database.connect();
    await database.query(
      "update submissions set created_at = created_at - interval '11 minutes' where challenge_id = $1",
      [challenge],
    );
    await database.end();
    expect(await detail(org, ana, challenge)).toMatchObject({ attemptsLeft: 2, retryAt: null });
    expect(ok(await answer(org, ana, challenge)).result).toBe('correct');
  });
});

describe('lo que ve y opina cada equipo', () => {
  it('sus propias respuestas, si la organización lo permite', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await answer(org, ana, challenge, 'flag{no}'));
    const own = (who: Browser) => who.get<OwnSubmission[]>(org.path(`/challenges/${challenge}/submissions`));
    expect(ok(await own(ana))).toEqual([
      {
        id: expect.any(String),
        at: expect.any(String),
        by: 'Ana',
        answer: 'flag{no}',
        result: 'incorrect',
      },
    ]);
    expect(ok(await own(beto))).toEqual([]);
    await org.changeEvent({ showSubmissions: false });
    expect(errorOf(await own(ana))).toMatchObject({ status: 403, code: 'submissions_hidden' });
  });

  it('opina cuando su equipo lo resolvió, y el total se publica solo si se pidió', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const rate = (who: Browser, positive: boolean, comment = '') =>
      who.put(org.path(`/challenges/${challenge}/rating`), { positive, comment });
    expect(errorOf(await rate(ana, true))).toMatchObject({ status: 403, code: 'not_solved' });
    for (const who of [ana, beto]) ok(await answer(org, who, challenge));
    ok(await rate(ana, true));
    ok(await rate(ana, false, 'Faltó contexto'));
    ok(await rate(beto, true));
    expect(await detail(org, ana, challenge)).toMatchObject({
      rating: { positive: false, comment: 'Faltó contexto' },
      ratings: null,
    });
    const admin = ok<AdminChallenge>(await org.owner.get(org.path(`/admin/challenges/${challenge}`)));
    expect(admin.ratings).toEqual({
      up: 1,
      down: 1,
      comments: [{ who: 'Ana', positive: false, comment: 'Faltó contexto', at: expect.any(String) }],
    });
    await org.changeEvent({ ratings: 'public' });
    expect((await detail(org, beto, challenge)).ratings).toEqual({ up: 1, down: 1 });
    await org.changeEvent({ ratings: 'off' });
    expect(errorOf(await rate(beto, true)).code).toBe('ratings_off');
  });
});

describe('notas internas', () => {
  it('las escribe quien organiza, y solo las borra su autor o quien administra', async () => {
    const org = await api.createOrganization();
    const name = unique('Secreto');
    const challenge = await org.addChallenge();
    const [one, two] = [await org.invite('author'), await org.invite('author')];
    const path = org.path(`/admin/challenges/${challenge}/notes`);
    const note = ok(await one.post(path, { body: name }));
    expect(note).toMatchObject({ who: 'Persona author', body: name, mine: true });
    expect(ok(await two.get(org.path(`/admin/challenges/${challenge}`))).notes).toMatchObject([
      { body: name, mine: false },
    ]);
    expect(ok(await org.owner.get(org.path('/admin/challenges')))[0].notes).toBe(1);
    expect(errorOf(await two.delete(`${path}/${note.id}`))).toMatchObject({ status: 403, code: 'not_yours' });
    ok(await org.owner.delete(`${path}/${note.id}`));
    expect((await one.delete(`${path}/${note.id}`)).status).toBe(404);
  });

  it('ni las notas ni los temas llegan a quien participa', async () => {
    const org = await api.createOrganization();
    const secret = unique('Secreto');
    const challenge = await org.addChallenge({ topics: [secret], solution: secret });
    ok(await org.owner.post(org.path(`/admin/challenges/${challenge}/notes`), { body: secret }));
    const ana = await org.join();
    ok(await answer(org, ana, challenge));
    const seen = [
      await detail(org, ana, challenge),
      ...(await Promise.all(
        ['', `/${challenge}/solves`].map((path) => ana.get(org.path(`/challenges${path}`))),
      )),
    ];
    expect(JSON.stringify(seen)).not.toContain(secret);
  });
});
