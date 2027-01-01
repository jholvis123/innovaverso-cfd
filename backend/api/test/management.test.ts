import type { LiveNotice, Overview } from '@innovaverso/contracts';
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

/** Abre los avisos en vivo y los va guardando. */
async function listen(org: TestOrganization, who: Browser) {
  const response = await who.fetch('GET', org.path('/live'));
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const messages: LiveNotice[] = [];
  const reader = response.body!.getReader();
  const reading = (async () => {
    const decoder = new TextDecoder();
    let pending = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const events = (pending + decoder.decode(value, { stream: true })).split('\n\n');
      pending = events.pop()!;
      for (const event of events) {
        const data = /^data: (.+)$/m.exec(event)?.[1];
        if (data) messages.push(JSON.parse(data));
      }
    }
  })().catch(() => {});
  return {
    messages,
    types: () => messages.map((message) => message.type),
    async close() {
      await reader.cancel();
      await reading;
    },
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

describe('avisos en vivo', () => {
  it('llegan a la organización que corresponde, y solo si el cambio se guardó', async () => {
    const [org, other] = await Promise.all([api.createOrganization(), api.createOrganization()]);
    const challenge = await org.addChallenge({ name: 'Faro' });
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const [mine, theirs] = [await listen(org, beto), await listen(other, other.owner)];
    ok(await answer(org, ana, challenge));
    ok(await org.owner.post(org.path('/admin/announcements'), { title: 'Pausa de 10 minutos', body: '' }));
    await settle();
    expect(mine.messages).toEqual([
      { type: 'solve', challenge: 'Faro', team: 'Ana', first: true, within: 1000 },
      { type: 'announcement', id: expect.any(String), title: 'Pausa de 10 minutos', within: 1000 },
    ]);
    expect(theirs.messages).toEqual([]);
    await Promise.all([mine.close(), theirs.close()]);
  });

  it('con el marcador congelado no adelantan los aciertos ajenos', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    await org.changeEvent({ freezeAt: new Date().toISOString() });
    const streams = [await listen(org, ana), await listen(org, beto), await listen(org, org.owner)];
    ok(await answer(org, ana, challenge));
    await settle();
    expect(streams.map((stream) => stream.types())).toEqual([['solve'], [], ['solve']]);
    await Promise.all(streams.map((stream) => stream.close()));
  });

  it('de un reto que no es para su división solo avisan de que cambiaron los puntos', async () => {
    const org = await api.createOrganization({
      event: { ...newOrganization().event, divisions: ['A', 'B'] },
    });
    const [a, b] = ok(await org.owner.get(org.path())).event.divisions;
    const modules = [{ name: 'Solo A', description: '', divisionIds: [a.id] }];
    ok(await org.owner.put(org.path('/admin/modules'), { modules }));
    const [module] = ok(await org.owner.get(org.path('/admin/modules')));
    const challenge = await org.addChallenge({ name: 'Reservado', moduleId: module.id });
    const [ana, caro, beto] = [
      await org.join('Ana', { divisionId: a.id }),
      await org.join('Caro', { divisionId: a.id }),
      await org.join('Beto', { divisionId: b.id }),
    ];
    const streams = [await listen(org, caro), await listen(org, beto)];
    ok(await answer(org, ana, challenge));
    await settle();
    expect(streams.map((stream) => stream.types())).toEqual([['solve'], ['scoreboard']]);
    expect(JSON.stringify(streams[1]!.messages)).not.toContain('Reservado');
    await Promise.all(streams.map((stream) => stream.close()));
  });

  it('una respuesta parcial solo se le cuenta al propio equipo', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({
      solveRule: 'all',
      answers: ['uno', 'dos'].map((value) => ({ kind: 'exact', value, tolerant: false })),
    });
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const streams = [await listen(org, ana), await listen(org, beto)];
    ok(await answer(org, ana, challenge, 'uno'));
    await settle();
    expect(streams.map((stream) => stream.types())).toEqual([['scoreboard'], []]);
    await Promise.all(streams.map((stream) => stream.close()));
  });

  it('con mucha gente conectada, el plazo para volver a preguntar crece; para el propio equipo no', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const [own, other, staff] = [
      await listen(org, ana),
      await listen(org, beto),
      await listen(org, org.owner),
    ];
    const crowd = await Promise.all(Array.from({ length: 97 }, () => listen(org, beto)));
    ok(await answer(org, ana, challenge));
    await settle();
    const waits = () => [own, other, staff].map(({ messages }) => messages.at(-1)!.within);
    expect(waits()).toEqual([1000, 2000, 1000]);
    // Quien se va deja de contar.
    await Promise.all(crowd.map((stream) => stream.close()));
    await settle();
    ok(await org.owner.post(org.path('/admin/announcements'), { title: 'Queda poco', body: '' }));
    await settle();
    expect(waits()).toEqual([1000, 1000, 1000]);
    await Promise.all([own, other, staff].map((stream) => stream.close()));
  });
});

describe('eventos', () => {
  it('un evento nuevo copia los retos con sus archivos y empieza sin puntos; el anterior se conserva', async () => {
    const org = await api.createOrganization({
      event: { ...newOrganization().event, divisions: ['A', 'B'] },
    });
    const [first] = ok(await org.owner.get(org.path())).event.divisions;
    const base = await org.addChallenge({ name: 'Base' });
    const locked = await org.addChallenge({
      name: 'Con requisito',
      requires: [base],
      hints: [{ content: 'Pista', cost: 5 }],
    });
    const form = new FormData();
    form.set('file', new Blob(['contenido']), 'datos.txt');
    ok(await org.owner.post(org.path(`/admin/challenges/${locked}/files`), form));
    const ana = await org.join('Ana', { divisionId: first.id });
    ok(await answer(org, ana, base));
    const [previous] = ok(await org.owner.get(org.path('/admin/events')));

    ok(
      await org.owner.post(org.path('/admin/events'), {
        name: 'Segundo reto',
        startsAt: inMinutes(-1),
        endsAt: inMinutes(60),
        copyChallenges: true,
      }),
    );
    const profile = ok(await ana.get(org.path()));
    expect(profile).toMatchObject({
      event: { name: 'Segundo reto' },
      viewer: { role: 'player', enrolled: false },
    });
    expect(profile.event.divisions.map((division: { name: string }) => division.name)).toEqual(['A', 'B']);
    expect(ok(await org.owner.get(org.path('/teams')))).toEqual([]);

    const copies = ok(await org.owner.get(org.path('/admin/challenges')));
    const copy = ok(
      await org.owner.get(
        org.path(
          `/admin/challenges/${copies.find((item: { name: string }) => item.name === 'Con requisito').id}`,
        ),
      ),
    );
    const copiedBase = copies.find((item: { name: string }) => item.name === 'Base').id;
    expect(copy).toMatchObject({
      requires: [copiedBase],
      hints: [{ content: 'Pista', cost: 5 }],
      files: [{ name: 'datos.txt' }],
    });
    expect([base, locked]).not.toContain(copy.id);

    // Borrar la copia no se lleva el archivo del evento anterior.
    ok(await org.owner.delete(org.path(`/admin/challenges/${copy.id}`)));
    ok(await org.owner.post(org.path(`/admin/events/${previous.id}/activate`)));
    expect(ok(await org.owner.get(org.path('/scoreboard'))).teams).toMatchObject([
      { name: 'Ana', points: 100 },
    ]);
    const original = ok(await org.owner.get(org.path(`/challenges/${locked}`)));
    expect(await (await org.owner.fetch('GET', original.files[0].url.replace('/api/v1', ''))).text()).toBe(
      'contenido',
    );
  });

  it('un evento nuevo copia también los módulos, el orden, las notas y las horas programadas', async () => {
    const org = await api.createOrganization({
      event: { ...newOrganization().event, divisions: ['A', 'B'] },
    });
    const [division] = ok(await org.owner.get(org.path())).event.divisions;
    const modules = [{ name: 'Unidad 1', description: 'Lo básico', divisionIds: [division.id] }];
    ok(await org.owner.put(org.path('/admin/modules'), { modules }));
    const [module] = ok(await org.owner.get(org.path('/admin/modules')));
    const [second, first] = [await org.addChallenge({ name: 'Segundo' }), await org.addChallenge()];
    const startsAt = new Date(ok(await org.owner.get(org.path('/admin/event'))).startsAt).getTime();
    ok(
      await org.owner.put(
        org.path(`/admin/challenges/${first}`),
        newChallenge({
          name: 'Primero',
          moduleId: module.id,
          nextId: second,
          publishAt: new Date(startsAt + 30 * 60_000).toISOString(),
        }),
      ),
    );
    ok(await org.owner.put(org.path('/admin/challenges/order'), { ids: [first, second] }));
    ok(await org.owner.post(org.path(`/admin/challenges/${first}/notes`), { body: 'Revisar' }));
    const newStart = Date.now() + 24 * 60 * 60_000;
    ok(
      await org.owner.post(org.path('/admin/events'), {
        name: 'Segunda edición',
        startsAt: new Date(newStart).toISOString(),
        endsAt: inMinutes(48 * 60),
        copyChallenges: true,
      }),
    );
    const divisions = ok(await org.owner.get(org.path())).event.divisions;
    const copiedModules = ok(await org.owner.get(org.path('/admin/modules')));
    expect(copiedModules).toEqual([
      { id: expect.any(String), name: 'Unidad 1', description: 'Lo básico', divisionIds: [divisions[0].id] },
    ]);
    const rows = ok(await org.owner.get(org.path('/admin/challenges')));
    expect(rows.map((row: { name: string }) => row.name)).toEqual(['Primero', 'Segundo']);
    const copy = ok(await org.owner.get(org.path(`/admin/challenges/${rows[0].id}`)));
    expect(copy).toMatchObject({
      moduleId: copiedModules[0].id,
      nextId: rows[1].id,
      publishAt: new Date(newStart + 30 * 60_000).toISOString(),
      notes: [{ body: 'Revisar' }],
    });
  });

  it('cambia las divisiones sin perder los equipos', async () => {
    const org = await api.createOrganization({
      event: { ...newOrganization().event, divisions: ['A', 'B'] },
    });
    const [a, b] = ok(await org.owner.get(org.path())).event.divisions;
    await org.join('Ana', { divisionId: a.id });
    await org.changeEvent({ divisions: [{ id: b.id, name: 'Tarde' }, { name: 'Noche' }] });
    expect(
      ok(await org.owner.get(org.path())).event.divisions.map((item: { name: string }) => item.name),
    ).toEqual(['Tarde', 'Noche']);
    expect(ok(await org.owner.get(org.path('/admin/teams')))).toMatchObject([
      { name: 'Ana', division: null },
    ]);
  });

  it('no cambia entre individual y equipos cuando ya hay inscritos', async () => {
    const org = await api.createOrganization();
    await org.join('Ana');
    const { joinCode: _, paused: __, ...settings } = ok(await org.owner.get(org.path('/admin/event')));
    expect(errorOf(await org.owner.put(org.path('/admin/event'), { ...settings, mode: 'teams' })).code).toBe(
      'mode_locked',
    );
  });
});

describe('retos', () => {
  it('guarda, cambia y borra un reto con todo lo suyo', async () => {
    const org = await api.createOrganization();
    const id = await org.addChallenge({
      name: 'Uno',
      hints: [
        { content: 'A', cost: 0 },
        { content: 'B', cost: 10 },
      ],
    });
    const saved = ok(await org.owner.get(org.path(`/admin/challenges/${id}`)));
    const { files: _, solves: __, id: ___, site: ____, ...input } = saved;
    ok(
      await org.owner.put(org.path(`/admin/challenges/${id}`), {
        ...input,
        siteId: null,
        name: 'Dos',
        hints: [saved.hints[1]],
      }),
    );
    expect(ok(await org.owner.get(org.path(`/admin/challenges/${id}`)))).toMatchObject({
      name: 'Dos',
      hints: [saved.hints[1]],
    });
    ok(await org.owner.delete(org.path(`/admin/challenges/${id}`)));
    expect((await org.owner.get(org.path(`/admin/challenges/${id}`))).status).toBe(404);
  });

  it('no publica un reto sin respuesta ni acepta un patrón que no se puede evaluar', async () => {
    const org = await api.createOrganization();
    const create = (changes: object) =>
      org.owner.post(org.path('/admin/challenges'), { ...newChallenge(), ...changes });
    expect(errorOf(await create({ answers: [] })).fields).toEqual({
      answers: 'Escribe la respuesta correcta para poder publicarlo',
    });
    ok(await create({ answers: [], state: 'draft' }));
    const pattern = errorOf(
      await create({ answers: [{ kind: 'pattern', value: 'flag{(', tolerant: false }] }),
    );
    expect(pattern).toMatchObject({ status: 400, fields: { 'answers.0.value': expect.any(String) } });
  });

  it('no permite requisitos en círculo', async () => {
    const org = await api.createOrganization();
    const first = await org.addChallenge();
    const second = await org.addChallenge({ requires: [first] });
    const reply = await org.owner.put(
      org.path(`/admin/challenges/${first}`),
      newChallenge({ requires: [second] }),
    );
    expect(errorOf(reply)).toMatchObject({ status: 400, fields: { requires: expect.any(String) } });
  });

  it('un patrón pensado para bloquear el servidor se resuelve al momento', async () => {
    const org = await api.createOrganization();
    const start = performance.now();
    const reply = await org.owner.post(org.path('/admin/challenges/test'), {
      answers: [{ kind: 'pattern', value: '(a+)+b', tolerant: false }],
      answer: 'a'.repeat(900),
      inCopy: false,
    });
    expect(ok(reply)).toMatchObject({ correct: false });
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('resumen e informes', () => {
  it('avisa de las respuestas casi correctas y las acepta desde la hora en que se enviaron', async () => {
    const org = await api.createOrganization();
    const strict = await org.addChallenge({
      name: 'Ciudad',
      answers: [{ kind: 'exact', value: 'Potosí', tolerant: false }],
    });
    const other = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    expect(ok(await answer(org, ana, strict, 'potosi')).result).toBe('incorrect');
    ok(await answer(org, beto, other));
    const { alerts } = ok<Overview>(await org.owner.get(org.path('/admin/overview')));
    expect(alerts).toMatchObject([
      {
        kind: 'near_misses',
        title: 'Ciudad',
        detail: '1 equipo falló solo por una tilde o una mayúscula.',
        fix: 'accept_near_misses',
      },
    ]);
    ok(await org.owner.post(org.path(`/admin/alerts/${strict}/accept-near-misses`)));
    const { teams } = ok(await org.owner.get(org.path('/scoreboard')));
    // Ana respondió antes que Beto: con los mismos puntos, va delante.
    expect(teams.map((team: { name: string }) => team.name)).toEqual(['Ana', 'Beto']);
    expect(ok<Overview>(await org.owner.get(org.path('/admin/overview'))).alerts).toEqual([]);
    expect(ok(await org.owner.get(org.path('/admin/submissions?result=correct'))).total).toBe(2);
  });

  it('avisa de un reto sin aciertos y de otro que casi nadie puede abrir, y quita sus requisitos', async () => {
    const org = await api.createOrganization();
    const hard = await org.addChallenge({ name: 'Muralla' });
    await org.addChallenge({ name: 'Torre', requires: [hard] });
    const people = await Promise.all(Array.from({ length: 4 }, () => org.join()));
    for (let round = 0; round < 3; round++)
      await Promise.all(people.map((person) => answer(org, person, hard, `flag{${round}}`)));
    const alerts = async () => ok<Overview>(await org.owner.get(org.path('/admin/overview'))).alerts;
    expect(await alerts()).toMatchObject([
      {
        kind: 'no_solves',
        title: 'Muralla',
        detail: '12 intentos y ningún acierto. Revisa la respuesta o añade una pista.',
      },
      {
        kind: 'locked_for_most',
        title: 'Torre',
        detail: 'Solo 0 de 4 equipos pueden abrirlo: exige resolver antes «Muralla».',
        fix: 'remove_requirements',
      },
    ]);
    const { challengeId } = (await alerts())[1]!;
    ok(await org.owner.post(org.path(`/admin/alerts/${challengeId}/remove-requirements`)));
    expect((await alerts()).map((alert) => alert.kind)).toEqual(['no_solves']);
  });

  it('avisa si el evento no tiene ningún reto publicado', async () => {
    const org = await api.createOrganization();
    await org.addChallenge({ state: 'draft' });
    const { alerts } = ok<Overview>(await org.owner.get(org.path('/admin/overview')));
    expect(alerts).toMatchObject([
      { kind: 'no_visible_challenges', detail: 'Los participantes no ven ningún reto.' },
    ]);
  });

  it('cuenta lo que pasa y agrupa los envíos en el tiempo', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({ category: 'Web' });
    const ana = await org.join('Ana');
    ok(await answer(org, ana, challenge, 'flag{no}'));
    ok(await answer(org, ana, challenge));
    const overview = ok<Overview>(await org.owner.get(org.path('/admin/overview')));
    expect(overview).toMatchObject({
      phase: 'running',
      teams: 1,
      people: 1,
      solves: 1,
      submissions: 2,
      visibleChallenges: 1,
    });
    expect(overview.rhythm.length).toBeLessThanOrEqual(14);
    expect(overview.rhythm.at(-1)).toMatchObject({ correct: 1, incorrect: 1 });
    expect(overview.latest.map((row) => row.result)).toEqual(['correct', 'incorrect']);
    expect(overview.changes[0]!.what).toContain('publicó el reto');
    expect(ok(await org.owner.get(org.path('/admin/report')))).toMatchObject({
      teams: 1,
      challenges: [{ solves: 1, tried: 1, attempts: 2, firstSolveMinutes: 60 }],
      categories: [{ name: 'Web', challenges: 1, solvedShare: 100 }],
    });
  });

  it('dice cuántas personas ayudan a organizar, con las que tienen una invitación por usar', async () => {
    const org = await api.createOrganization();
    const helpers = async () => ok<Overview>(await org.owner.get(org.path('/admin/overview'))).helpers;
    const invitation = (role: string) => ({ role, note: '', maxUses: 1, days: 1 });
    ok(await org.owner.post(org.path('/admin/invitations'), invitation('player')));
    await org.join('Ana');
    expect(await helpers()).toBe(0);
    ok(await org.owner.post(org.path('/admin/invitations'), invitation('author')));
    expect(await helpers()).toBe(1);
    await org.invite('admin');
    expect(await helpers()).toBe(2);
  });

  it('las descargas no dejan que un nombre se ejecute como fórmula en Excel', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join('=HYPERLINK("http://x.test")');
    ok(await answer(org, ana, challenge, '+1;"2"'));
    const results = await org.owner.get<string>(org.path('/admin/report/results.csv'));
    expect(results.headers.get('content-disposition')).toBe('attachment; filename="resultados.csv"');
    expect(results.body).toContain(`"'=HYPERLINK(""http://x.test"")"`);
    expect((await org.owner.get<string>(org.path('/admin/report/submissions.csv'))).body).toContain(
      `"'+1;""2"""`,
    );
  });
});
