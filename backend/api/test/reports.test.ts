import type { Report, SolveMatrix } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Api,
  type Browser,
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

const answer = async (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  ok(await who.post(org.path(`/challenges/${challenge}/answer`), { answer: text }));

/** Dos divisiones, un reto para cada una y otro para todos. */
async function played() {
  const org = await api.createOrganization({
    event: { ...newOrganization().event, divisions: ['A', 'B'] },
  });
  const [a, b] = ok(await org.owner.get(org.path())).event.divisions;
  const modules = [
    { name: 'De A', description: '', divisionIds: [a.id] },
    { name: 'De B', description: '', divisionIds: [b.id] },
  ];
  ok(await org.owner.put(org.path('/admin/modules'), { modules }));
  const [ofA, ofB] = ok(await org.owner.get(org.path('/admin/modules')));
  const common = await org.addChallenge({ name: 'Común', points: 100, topics: ['Redes', 'Lógica'] });
  const onlyA = await org.addChallenge({
    name: 'Para A',
    points: 200,
    moduleId: ofA.id,
    topics: ['redes'],
  });
  const onlyB = await org.addChallenge({ name: 'Para B', points: 300, moduleId: ofB.id });
  const [ana, beto, caro] = [
    await org.join('Ana', { divisionId: a.id }),
    await org.join('Beto', { divisionId: b.id }),
    await org.join('Caro', { divisionId: a.id }),
  ];
  await answer(org, ana, common);
  await answer(org, ana, onlyA, 'flag{no}');
  await answer(org, caro, common, 'flag{no}');
  await answer(org, caro, common);
  await answer(org, caro, onlyA);
  return { org, a, b, common, onlyA, onlyB, ana, beto, caro };
}

describe('informe', () => {
  it('compara cada reto con los equipos que pueden verlo', async () => {
    const { org } = await played();
    const report = ok<Report>(await org.owner.get(org.path('/admin/report')));
    expect(report).toMatchObject({
      teams: 3,
      points: [300, 100, 0],
      challenges: [
        { name: 'Común', points: 100, audience: 3, solves: 2, tried: 2, attempts: 3, wrong: 1 },
        { name: 'Para A', points: 200, audience: 2, solves: 1, tried: 2, attempts: 2, wrong: 1 },
        { name: 'Para B', points: 300, audience: 1, solves: 0, tried: 0, attempts: 0, wrong: 0 },
      ],
      categories: [{ name: 'Varios', challenges: 3, solvedShare: 50 }],
      // «Redes» y «redes» son el mismo tema.
      topics: [
        { name: 'Redes', challenges: 2, solvedShare: 60 },
        { name: 'Lógica', challenges: 1, solvedShare: 67 },
      ],
    });
  });

  it('no cuenta lo anulado ni a quien no aparece en el marcador', async () => {
    const { org, common, caro } = await played();
    const { items } = ok(await org.owner.get(org.path('/admin/submissions?result=incorrect')));
    const miss = items.find((row: { challenge: { id: string } }) => row.challenge.id === common);
    ok(await org.owner.patch(org.path('/admin/submissions'), { ids: [miss.id], verdict: 'annulled' }));
    const read = async () =>
      ok<Report>(await org.owner.get(org.path('/admin/report'))).challenges.find(({ id }) => id === common);
    expect(await read()).toMatchObject({ solves: 2, attempts: 2, wrong: 0 });
    const team = ok(await caro.get(org.path('/team'))).id;
    ok(await org.owner.patch(org.path('/admin/teams'), { ids: [team], hidden: true }));
    expect(await read()).toMatchObject({ audience: 2, solves: 1, tried: 1, attempts: 1 });
  });

  it('dice quién resolvió qué', async () => {
    const { org, a } = await played();
    const matrix = ok<SolveMatrix>(await org.owner.get(org.path('/admin/report/matrix')));
    expect(matrix.challenges.map(({ name }) => name)).toEqual(['Común', 'Para A', 'Para B']);
    expect(matrix.total).toBe(3);
    expect(Object.fromEntries(matrix.teams.map(({ name, results }) => [name, results]))).toEqual({
      Caro: ['solved', 'solved', 'closed'],
      Ana: ['solved', 'tried', 'closed'],
      Beto: ['none', 'closed', 'none'],
    });
    const part = ok<SolveMatrix>(await org.owner.get(org.path(`/admin/report/matrix?division=${a.id}`)));
    expect(part.teams.map(({ name }) => name)).toEqual(['Caro', 'Ana']);
    expect(ok<string>(await org.owner.get(org.path('/admin/report/matrix.csv')))).toBe(
      'Participante;División;Puntos;Común;Para A;Para B\r\n' +
        'Caro;A;300;100;200;\r\nAna;A;100;100;0;\r\nBeto;B;0;;;\r\n',
    );
  });
});
