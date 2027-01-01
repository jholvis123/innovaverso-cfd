import type { BoardView, ChallengeDetail, Scoreboard } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Api,
  type Browser,
  errorOf,
  inMinutes,
  ok,
  startApi,
  type TestOrganization,
} from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const answer = (org: TestOrganization, person: Browser, challenge: string, text = 'flag{ok}') =>
  person.post(org.path(`/challenges/${challenge}/answer`), { answer: text });
const cardsFor = async (org: TestOrganization, who: Browser) =>
  ok<BoardView>(await who.get(org.path('/challenges'))).challenges;
const scoreboard = async (org: TestOrganization, who: Browser = org.owner, live = false) =>
  ok<Scoreboard>(await who.get(org.path(`/scoreboard${live ? '?live=1' : ''}`)));
const table = async (org: TestOrganization, who?: Browser, live?: boolean) =>
  (await scoreboard(org, who, live)).teams.map((team) => [team.name, team.points, team.position]);

describe('responder', () => {
  it('suma los puntos una sola vez, aunque lleguen muchas respuestas a la vez', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join('Ana');
    const replies = await Promise.all(Array.from({ length: 12 }, () => answer(org, ana, challenge)));
    const results = replies.map((reply) => ok(reply).result);
    expect(results.filter((result) => result === 'correct')).toHaveLength(1);
    expect(results.filter((result) => result === 'already_solved')).toHaveLength(11);
    expect(await table(org)).toEqual([['Ana', 100, 1]]);
  });

  it('dice si falta el formato, sin dar pistas de la respuesta', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join();
    expect(ok(await answer(org, ana, challenge, 'ok')).message).toBe(
      'Falta el formato: la respuesta completa tiene la forma flag{...}.',
    );
    expect(ok(await answer(org, ana, challenge, 'flag{OK}')).message).toBe(
      'No es correcta. Revisa que esté completa y vuelve a intentarlo.',
    );
  });

  it('respeta los intentos máximos, también si llegan a la vez', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ maxAttempts: 3 });
    const ana = await org.join();
    const replies = await Promise.all(
      Array.from({ length: 6 }, () => answer(org, ana, challenge, 'flag{no}')),
    );
    expect(replies.filter((reply) => reply.status === 200)).toHaveLength(3);
    expect(errorOf(await answer(org, ana, challenge))).toMatchObject({ status: 403, code: 'no_attempts' });
    const detail = ok<ChallengeDetail>(await ana.get(org.path(`/challenges/${challenge}`)));
    expect(detail).toMatchObject({ maxAttempts: 3, attemptsLeft: 0, solved: false });
  });

  it('frena a quien prueba respuestas sin parar', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join();
    for (let index = 0; index < 10; index++) ok(await answer(org, ana, challenge, `flag{${index}}`));
    const blocked = errorOf(await answer(org, ana, challenge));
    expect(blocked).toMatchObject({ status: 429, code: 'too_many' });
    expect(blocked.message).toMatch(/^Tu equipo falló 10 veces en un minuto\. Espera \d+ segundos/);
  });

  it('acepta patrones y tolerancia de tildes y mayúsculas solo donde se pidió', async () => {
    const org = await api.createOrganization();
    const [strict, tolerant, pattern] = await Promise.all([
      org.addChallenge({ answers: [{ kind: 'exact', value: 'Potosí', tolerant: false }] }),
      org.addChallenge({ answers: [{ kind: 'exact', value: 'Potosí', tolerant: true }] }),
      org.addChallenge({ answers: [{ kind: 'pattern', value: 'flag\\{\\d{4}\\}', tolerant: false }] }),
    ]);
    const ana = await org.join();
    const result = async (challenge: string, text: string) =>
      ok(await answer(org, ana, challenge, text)).result;
    expect(await result(strict, 'POTOSI')).toBe('incorrect');
    expect(await result(tolerant, 'POTOSI')).toBe('correct');
    expect(await result(pattern, 'x flag{1234} x')).toBe('incorrect');
    expect(await result(pattern, 'flag{1234}')).toBe('correct');
  });

  it('quien organiza puede probar un reto sin sumar ni aparecer en los envíos', async () => {
    const org = await api.createOrganization();
    const draft = await org.addChallenge({ state: 'draft' });
    expect(ok(await answer(org, org.owner, draft))).toMatchObject({ result: 'test_correct' });
    expect(ok(await org.owner.get(org.path('/admin/submissions'))).total).toBe(0);
  });
});

describe('qué se ve y cuándo', () => {
  it('antes de empezar no se ven los retos ni se aceptan respuestas', async () => {
    const org = await api.createOrganization({
      event: { startsAt: inMinutes(30), endsAt: inMinutes(90) } as never,
    });
    const challenge = await org.addChallenge();
    const ana = await org.join();
    for (const reply of [
      await ana.get(org.path('/challenges')),
      await ana.get(org.path(`/challenges/${challenge}`)),
      await answer(org, ana, challenge),
    ])
      expect(errorOf(reply)).toMatchObject({ status: 403, code: 'event_not_started' });
    expect(await cardsFor(org, org.owner)).toHaveLength(1);
  });

  it('en pausa y al terminar se ven los retos, pero no se responde', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join();
    ok(await org.owner.post(org.path('/admin/event/pause'), { paused: true }));
    expect(errorOf(await answer(org, ana, challenge)).code).toBe('event_paused');
    ok(await org.owner.post(org.path('/admin/event/pause'), { paused: false }));
    expect(ok(await answer(org, ana, challenge)).result).toBe('correct');
    await org.changeEvent({ endsAt: inMinutes(-1) });
    expect((await cardsFor(org, ana))[0]).toMatchObject({ solved: true });
    expect(errorOf(await answer(org, ana, challenge)).code).toBe('event_ended');
  });

  it('un reto oculto, en borrador o bloqueado no filtra nada', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge({ name: 'Primero' });
    const locked = await org.addChallenge({
      name: 'Segundo',
      description: 'Texto reservado',
      kind: 'server',
      connectionInfo: 'servidor.test',
      hints: [{ content: 'Pista', cost: 0 }],
      requires: [first],
    });
    const hidden = await org.addChallenge({ state: 'hidden' });
    const ana = await org.join();

    const cards = await cardsFor(org, ana);
    expect(cards.map((card) => [card.name, card.locked])).toEqual([
      ['Primero', false],
      ['Segundo', true],
    ]);
    expect(ok(await ana.get(org.path(`/challenges/${locked}`)))).toMatchObject({
      locked: true,
      description: '',
      connectionInfo: '',
      hints: [],
      files: [],
      requires: [{ name: 'Primero', solved: false }],
    });
    expect(errorOf(await answer(org, ana, locked))).toMatchObject({
      code: 'locked',
      message: 'Para abrirlo, resuelve antes «Primero».',
    });
    expect((await ana.get(org.path(`/challenges/${hidden}`))).status).toBe(404);
    expect((await answer(org, ana, hidden)).status).toBe(404);

    ok(await answer(org, ana, first));
    expect(ok(await ana.get(org.path(`/challenges/${locked}`)))).toMatchObject({
      locked: false,
      description: 'Texto reservado',
    });
  });

  it('los archivos solo se descargan cuando el reto está abierto', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge();
    const second = await org.addChallenge({ requires: [first] });
    const form = new FormData();
    form.set('file', new Blob(['<script>alert(1)</script>']), 'página «rara».html');
    const file = ok(await org.owner.post(org.path(`/admin/challenges/${second}/files`), form));
    expect(file).toMatchObject({ name: 'página «rara».html', size: 25 });
    const url = file.url.replace('/api/v1', '');
    const ana = await org.join();
    expect(errorOf(await ana.get(url)).code).toBe('locked');
    ok(await answer(org, ana, first));
    const download = await ana.fetch('GET', url);
    expect(await download.text()).toBe('<script>alert(1)</script>');
    expect(download.headers.get('content-type')).toBe('application/octet-stream');
    expect(download.headers.get('content-disposition')).toBe(
      `attachment; filename*=UTF-8''p%C3%A1gina%20%C2%ABrara%C2%BB.html`,
    );
  });
});

describe('puntos y marcador', () => {
  it('un reto que baja vale lo mismo para todos los que lo resolvieron', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({
      scoring: 'decreasing',
      points: 500,
      minPoints: 100,
      decay: 3,
    });
    const people = [await org.join('Ana'), await org.join('Beto'), await org.join('Caro')];
    ok(await answer(org, people[0]!, challenge));
    expect(await table(org)).toEqual([
      ['Ana', 500, 1],
      ['Beto', 0, null],
      ['Caro', 0, null],
    ]);
    ok(await answer(org, people[1]!, challenge));
    expect(await table(org)).toEqual([
      ['Ana', 400, 1],
      ['Beto', 400, 2],
      ['Caro', 0, null],
    ]);
    ok(await answer(org, people[2]!, challenge));
    expect(await table(org)).toEqual([
      ['Ana', 100, 1],
      ['Beto', 100, 2],
      ['Caro', 100, 3],
    ]);
  });

  it('en un empate va delante quien llegó antes', async () => {
    const org = await api.createOrganization();
    const [easy, hard] = [await org.addChallenge({ points: 100 }), await org.addChallenge({ points: 300 })];
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await answer(org, beto, hard));
    ok(await answer(org, ana, easy));
    expect((await table(org))[0]).toEqual(['Beto', 300, 1]);
    ok(
      await org.owner.post(org.path(`/admin/teams/${await teamId(org, 'Ana')}/awards`), {
        points: 200,
        reason: 'Mejor explicación',
      }),
    );
    expect(await table(org)).toEqual([
      ['Beto', 300, 1],
      ['Ana', 300, 2],
    ]);
  });

  it('las pistas se pagan una vez y nunca dejan al equipo en negativo', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge({ points: 100 });
    const second = await org.addChallenge({ hints: [{ content: 'Mira los metadatos', cost: 30 }] });
    const ana = await org.join('Ana');
    const [hint] = ok<ChallengeDetail>(await ana.get(org.path(`/challenges/${second}`))).hints;
    expect(hint).toMatchObject({ cost: 30, unlocked: false, content: null });
    const open = () => ana.post(org.path(`/challenges/${second}/hints/${hint!.id}`));
    expect(errorOf(await open())).toMatchObject({
      code: 'not_enough_points',
      message: 'Esta pista cuesta 30 puntos y tu equipo tiene 0.',
    });
    ok(await answer(org, ana, first));
    const opened = await Promise.all([open(), open(), open()]);
    for (const reply of opened)
      expect(ok(reply)).toMatchObject({ unlocked: true, content: 'Mira los metadatos' });
    expect(await table(org)).toEqual([['Ana', 70, 1]]);
  });

  it('al ocultar un reto sus puntos dejan de contar, y vuelven al mostrarlo', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join('Ana');
    ok(await answer(org, ana, challenge));
    const setState = (state: string) =>
      org.owner.post(org.path('/admin/challenges/state'), { ids: [challenge], state });
    ok(await setState('hidden'));
    expect(await table(org)).toEqual([['Ana', 0, null]]);
    ok(await setState('visible'));
    expect(await table(org)).toEqual([['Ana', 100, 1]]);
  });

  it('un equipo sancionado no responde ni aparece, y deja de bajar el valor de los retos', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({
      scoring: 'decreasing',
      points: 500,
      minPoints: 100,
      decay: 2,
    });
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await answer(org, ana, challenge));
    ok(await answer(org, beto, challenge));
    expect(await table(org)).toEqual([
      ['Ana', 100, 1],
      ['Beto', 100, 2],
    ]);
    ok(await org.owner.patch(org.path(`/admin/teams/${await teamId(org, 'Beto')}`), { banned: true }));
    expect(await table(org)).toEqual([['Ana', 500, 1]]);
    expect(errorOf(await answer(org, beto, await org.addChallenge())).code).toBe('banned');
  });

  it('congelado: el público ve los puntos de esa hora, cada equipo los suyos y quien organiza todo', async () => {
    const org = await api.createOrganization();
    const [first, second] = [await org.addChallenge(), await org.addChallenge()];
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await answer(org, ana, first));
    await org.changeEvent({ freezeAt: new Date().toISOString() });
    ok(await answer(org, beto, first));
    ok(await answer(org, beto, second));

    for (const viewer of [ana, beto, org.owner])
      expect(await table(org, viewer)).toEqual([
        ['Ana', 100, 1],
        ['Beto', 0, null],
      ]);
    expect(await table(org, org.owner, true)).toEqual([
      ['Beto', 200, 1],
      ['Ana', 100, 2],
    ]);
    // Pedir el marcador en vivo no sirve a quien compite.
    expect(await table(org, ana, true)).toEqual([
      ['Ana', 100, 1],
      ['Beto', 0, null],
    ]);

    const betoTeam = await teamId(org, 'Beto');
    expect(ok(await beto.get(org.path('/team')))).toMatchObject({ points: 200, position: null });
    expect(ok(await ana.get(org.path(`/teams/${betoTeam}`)))).toMatchObject({ points: 0, solves: [] });
    expect(ok(await ana.get(org.path(`/challenges/${second}/solves`)))).toEqual([]);
    // En la página de retos, cada equipo ve lo suyo al día y lo ajeno como quedó al congelarse.
    const board = async (who: Browser) => {
      const view = ok<BoardView>(await who.get(org.path('/challenges')));
      const card = view.challenges.find((item) => item.id === second)!;
      return { solved: card.solved, solveCount: card.solveCount, team: view.team };
    };
    expect(await board(ana)).toEqual({
      solved: false,
      solveCount: 0,
      team: { points: 100, position: 1, totalTeams: 2 },
    });
    expect(await board(beto)).toEqual({
      solved: true,
      solveCount: 0,
      team: { points: 200, position: null, totalTeams: 2 },
    });
    expect(await board(org.owner)).toEqual({ solved: false, solveCount: 1, team: null });

    ok(await org.owner.post(org.path('/admin/event/unfreeze')));
    expect(await table(org, ana)).toEqual([
      ['Beto', 200, 1],
      ['Ana', 100, 2],
    ]);
  });
});

describe('retos web', () => {
  const web = {
    kind: 'template',
    template: 'cookies',
    templateConfig: { siteName: 'Club', intro: 'Hola' },
    answers: [],
  } as const;

  it('cada equipo recibe su copia y su respuesta, que nunca llega al navegador', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ ...web, answers: [] });
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const open = async (who: Browser) => ok(await who.post(org.path(`/challenges/${challenge}/copy`)));
    const [forAna, forBeto] = [await open(ana), await open(beto)];
    expect(forAna.url).toMatch(/^http:\/\/[a-z2-7]{26}\.retos\.test\/$/);
    expect(forAna.url).not.toBe(forBeto.url);
    expect(await open(ana)).toEqual(forAna);

    const requests = api.copyRequests.slice(-3);
    expect(requests.map((request) => request.method)).toEqual(['PUT', 'PUT', 'PUT']);
    expect(requests[0]!.authorization).toMatch(/^Bearer .{32}/);
    const [answerAna, answerBeto] = [requests[0]!.body.answer, requests[1]!.body.answer];
    expect(answerAna).toMatch(/^flag\{[a-z2-7]{20}\}$/);
    expect(JSON.stringify([forAna, ok(await ana.get(org.path(`/challenges/${challenge}`)))])).not.toContain(
      answerAna,
    );

    // La respuesta de otro equipo no vale, y queda señalada para quien organiza.
    expect(ok(await answer(org, beto, challenge, answerAna)).result).toBe('incorrect');
    expect(ok(await answer(org, beto, challenge, answerBeto)).result).toBe('correct');
    const { items } = ok(await org.owner.get(org.path('/admin/submissions?result=incorrect')));
    expect(items[0]).toMatchObject({ team: { name: 'Beto' }, sharedFrom: 'Ana' });
    const { alerts } = ok(await org.owner.get(org.path('/admin/overview')));
    expect(alerts).toMatchObject([
      { kind: 'shared_answer', detail: '1 equipo envió la respuesta de otro equipo. Míralo en los envíos.' },
    ]);
  });
});

async function teamId(org: TestOrganization, name: string): Promise<string> {
  const teams = ok(await org.owner.get(org.path('/admin/teams')));
  return teams.find((team: { name: string }) => team.name === name).id;
}
