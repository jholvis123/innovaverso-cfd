import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, newChallenge, ok, startApi, type TestOrganization } from './support/api.js';

let api: Api;
let mine: TestOrganization;
let theirs: TestOrganization;
afterAll(() => api.close());

/** Identificadores reales de la otra organización: la base no debe encontrarlos desde esta. */
const foreign: Record<string, string> = {};

beforeAll(async () => {
  api = await startApi();
  [mine, theirs] = await Promise.all([api.createOrganization(), api.createOrganization()]);
  foreign.challenge = await theirs.addChallenge({
    name: 'Reto ajeno',
    hints: [{ content: 'Pista ajena', cost: 0 }],
  });
  const form = new FormData();
  form.set('file', new Blob(['secreto ajeno']), 'ajeno.txt');
  foreign.file = ok(
    await theirs.owner.post(theirs.path(`/admin/challenges/${foreign.challenge}/files`), form),
  ).id;
  const page = new FormData();
  page.set('file', new Blob(['<p>ajena</p>']), 'ajena.html');
  foreign.site = ok(await theirs.owner.post(theirs.path('/admin/sites'), page)).id;
  foreign.hint = ok(await theirs.owner.get(theirs.path(`/challenges/${foreign.challenge}`))).hints[0].id;
  ok(
    await theirs.owner.put(theirs.path('/admin/modules'), {
      modules: [{ name: 'Módulo ajeno', description: '', divisionIds: null }],
    }),
  );
  foreign.module = ok(await theirs.owner.get(theirs.path('/admin/modules')))[0].id;
  foreign.note = ok(
    await theirs.owner.post(theirs.path(`/admin/challenges/${foreign.challenge}/notes`), {
      body: 'Nota ajena',
    }),
  ).id;
  const person = await theirs.join('Persona ajena');
  ok(await person.post(theirs.path(`/challenges/${foreign.challenge}/answer`), { answer: 'flag{ajena}' }));
  foreign.submission = ok(await theirs.owner.get(theirs.path('/admin/submissions'))).items[0].id;
  foreign.team = ok(await theirs.owner.get(theirs.path('/admin/teams')))[0].id;
  const people = ok(await theirs.owner.get(theirs.path('/admin/people'))).items;
  foreign.person = people.find((person: { name: string }) => person.name === 'Persona ajena').id;
  ok(await theirs.owner.post(theirs.path('/admin/announcements'), { title: 'Aviso ajeno', body: '' }));
  foreign.announcement = ok(await theirs.owner.get(theirs.path('/announcements')))[0].id;
  foreign.event = ok(await theirs.owner.get(theirs.path('/admin/events')))[0].id;
});

describe('una organización con identificadores de otra', () => {
  it('no lee, cambia ni borra nada ajeno', async () => {
    const { owner, path } = mine;
    const player = await mine.join();
    const attempts = [
      player.get(path(`/challenges/${foreign.challenge}/submissions`)),
      player.put(path(`/challenges/${foreign.challenge}/rating`), { positive: true }),
      owner.patch(path('/admin/challenges'), { ids: [foreign.challenge], state: 'hidden' }),
      owner.post(path('/admin/challenges/delete'), { ids: [foreign.challenge] }),
      owner.post(path(`/admin/challenges/${foreign.challenge}/notes`), { body: 'Intento' }),
      owner.delete(path(`/admin/challenges/${foreign.challenge}/notes/${foreign.note}`)),
      owner.patch(path('/admin/submissions'), { ids: [foreign.submission], verdict: 'accepted' }),
      owner.get(path(`/challenges/${foreign.challenge}`)),
      owner.get(path(`/challenges/${foreign.challenge}/solves`)),
      owner.post(path(`/challenges/${foreign.challenge}/answer`), { answer: 'flag{ok}' }),
      owner.get(path(`/files/${foreign.file}/ajeno.txt`)),
      owner.post(path(`/challenges/${foreign.challenge}/copy`)),
      owner.post(path(`/challenges/${foreign.challenge}/copy/reset`)),
      owner.get(path(`/admin/sites/${foreign.site}/ajena.zip`)),
      owner.get(path(`/admin/challenges/${foreign.challenge}`)),
      owner.put(path(`/admin/challenges/${foreign.challenge}`), newChallenge()),
      owner.delete(path(`/admin/challenges/${foreign.challenge}`)),
      owner.delete(path(`/admin/challenges/${foreign.challenge}/files/${foreign.file}`)),
      owner.get(path(`/teams/${foreign.team}`)),
      owner.patch(path(`/admin/teams/${foreign.team}`), { banned: true }),
      owner.post(path(`/admin/teams/${foreign.team}/awards`), { points: 50, reason: 'Intento' }),
      owner.patch(path(`/admin/people/${foreign.person}`), { blocked: true }),
      owner.post(path(`/admin/people/${foreign.person}/password-link`)),
      owner.delete(path(`/admin/announcements/${foreign.announcement}`)),
      owner.post(path(`/admin/events/${foreign.event}/activate`)),
      owner.post(path(`/admin/alerts/${foreign.challenge}/accept-near-misses`)),
    ];
    for (const [index, reply] of (await Promise.all(attempts)).entries())
      expect(reply.status, `intento ${index}`).toBe(404);
  });

  it('no aparece nada ajeno en sus listas, informes ni buscadores', async () => {
    const routes = [
      '/challenges',
      '/teams',
      '/people',
      '/announcements',
      '/scoreboard',
      '/admin/challenges',
      '/admin/modules',
      '/admin/teams',
      '/admin/people',
      '/admin/people?search=ajena',
      '/admin/events',
      '/admin/submissions',
      '/admin/activity',
      '/admin/overview',
      '/admin/report',
      '/admin/report/matrix',
      '/admin/report/matrix.csv',
      '/admin/report/results.csv',
      '/admin/report/submissions.csv',
      '/admin/invitations',
    ];
    for (const route of routes) {
      const { status, body } = await mine.owner.get(mine.path(route));
      expect(status, route).toBe(200);
      expect(JSON.stringify(body).toLowerCase(), route).not.toContain('ajen');
    }
  });

  it('no puede exigir un reto ajeno ni usar una página o un módulo ajenos', async () => {
    const own = await mine.addChallenge();
    for (const changes of [
      { requires: [foreign.challenge] },
      { nextId: foreign.challenge },
      { moduleId: foreign.module },
      { kind: 'site', siteId: foreign.site },
      { kind: 'site', siteId: foreign.site, state: 'draft' },
    ] as const) {
      const reply = await mine.owner.post(
        mine.path('/admin/challenges'),
        newChallenge({ ...changes, requires: [...('requires' in changes ? changes.requires : [])] } as never),
      );
      expect(reply.status).toBe(400);
    }
    const { owner, path } = mine;
    const replies = [
      await owner.patch(path('/admin/challenges'), { ids: [own], moduleId: foreign.module }),
      await owner.put(path('/admin/modules'), {
        modules: [{ id: foreign.module, name: 'Robado', description: '', divisionIds: null }],
      }),
    ];
    expect(replies.map((reply) => reply.status)).toEqual([400, 409]);
    // El orden solo toca los propios, aunque la lista traiga otros.
    ok(await owner.put(path('/admin/challenges/order'), { ids: [foreign.challenge, own] }));
  });

  it('lo ajeno sigue intacto', async () => {
    const challenge = ok(await theirs.owner.get(theirs.path(`/admin/challenges/${foreign.challenge}`)));
    expect(challenge).toMatchObject({
      name: 'Reto ajeno',
      state: 'visible',
      files: [{ name: 'ajeno.txt' }],
      notes: [{ body: 'Nota ajena' }],
    });
    expect(ok(await theirs.owner.get(theirs.path('/challenges'))).ordered).toBe(false);
    const [team] = ok(await theirs.owner.get(theirs.path('/admin/teams')));
    expect(team).toMatchObject({ banned: false, points: 0, awards: [] });
  });
});
