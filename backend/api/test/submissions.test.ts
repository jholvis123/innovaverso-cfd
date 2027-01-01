import type { Page, SubmissionRow, Verdict } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, type Browser, errorOf, ok, startApi, type TestOrganization } from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const answer = (org: TestOrganization, who: Browser, challenge: string, text = 'flag{ok}') =>
  who.post(org.path(`/challenges/${challenge}/answer`), { answer: text });
const list = async (org: TestOrganization, query = '') =>
  ok<Page<SubmissionRow>>(await org.owner.get(org.path(`/admin/submissions${query}`))).items;
const review = (org: TestOrganization, rows: SubmissionRow[], verdict: Verdict | null) =>
  org.owner.patch(org.path('/admin/submissions'), { ids: rows.map((row) => row.id), verdict });
const table = async (org: TestOrganization) =>
  ok(await org.owner.get(org.path('/scoreboard'))).teams.map(
    (team: { name: string; points: number; lastGainAt: string | null }) => [team.name, team.points],
  );
const results = async (org: TestOrganization) =>
  (await list(org)).map((row) => [row.answer, row.result, row.reviewer]);

describe('corregir respuestas', () => {
  it('dar por buena una suma desde la hora en que se envió, y se puede deshacer', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join('Ana');
    ok(await answer(org, ana, challenge, 'flag{casi}'));
    const [sent] = await list(org);
    expect(sent).toMatchObject({ result: 'incorrect', reviewer: null });
    ok(await review(org, [sent!], 'accepted'));
    expect(await results(org)).toEqual([['flag{casi}', 'correct', 'Quien organiza']]);
    const [team] = ok(await org.owner.get(org.path('/scoreboard'))).teams;
    expect(team).toMatchObject({ name: 'Ana', points: 100, lastGainAt: sent!.at });
    expect(ok(await answer(org, ana, challenge)).result).toBe('already_solved');
    ok(await review(org, [sent!], null));
    expect(await table(org)).toEqual([['Ana', 0]]);
    expect(await results(org)).toEqual([['flag{casi}', 'incorrect', null]]);
  });

  it('anular quita el acierto y devuelve el intento', async () => {
    const org = await api.createOrganization();
    const [solved, tried] = [await org.addChallenge(), await org.addChallenge({ maxAttempts: 1 })];
    const ana = await org.join('Ana');
    ok(await answer(org, ana, solved));
    ok(await answer(org, ana, tried, 'flag{no}'));
    expect(errorOf(await answer(org, ana, tried)).code).toBe('no_attempts');
    ok(await review(org, await list(org), 'annulled'));
    expect(await table(org)).toEqual([['Ana', 0]]);
    expect((await list(org, '?result=annulled')).length).toBe(2);
    expect(await list(org, '?result=correct')).toEqual([]);
    expect(ok(await answer(org, ana, tried)).result).toBe('correct');
    expect(ok(await answer(org, ana, solved)).result).toBe('correct');
    expect(await table(org)).toEqual([['Ana', 200]]);
  });

  it('en un reto de varias respuestas, cada una cuenta por separado', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge({
      solveRule: 'all',
      answers: [
        { kind: 'exact', value: 'uno', tolerant: false },
        { kind: 'exact', value: 'dos', tolerant: false },
      ],
    });
    const ana = await org.join('Ana');
    for (const text of ['uno', 'DOS']) ok(await answer(org, ana, challenge, text));
    const [second, first] = await list(org);
    ok(await review(org, [second!], 'accepted'));
    expect(await results(org)).toEqual([
      ['DOS', 'correct', 'Quien organiza'],
      ['uno', 'partial', null],
    ]);
    expect(await table(org)).toEqual([['Ana', 100]]);
    ok(await review(org, [first!], 'annulled'));
    expect(await results(org)).toEqual([
      ['DOS', 'partial', 'Quien organiza'],
      ['uno', 'annulled', 'Quien organiza'],
    ]);
    expect(await table(org)).toEqual([['Ana', 0]]);
  });

  it('las anuladas no cuentan en el ritmo, y las aceptadas cuentan como aciertos', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    ok(await answer(org, ana, challenge, 'flag{casi}'));
    ok(await answer(org, beto, challenge, 'flag{no}'));
    const [no, almost] = await list(org);
    ok(await review(org, [no!], 'annulled'));
    ok(await review(org, [almost!], 'accepted'));
    const { rhythm } = ok(await org.owner.get(org.path('/admin/overview')));
    const total = (key: 'correct' | 'incorrect') =>
      rhythm.reduce((sum: number, column: Record<typeof key, number>) => sum + column[key], 0);
    expect([total('correct'), total('incorrect')]).toEqual([1, 0]);
    const csv = ok<string>(await org.owner.get(org.path('/admin/report/submissions.csv')));
    expect(csv).toContain('Anulada');
  });

  it('queda en el registro con el nombre de quien lo decidió', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join();
    for (const text of ['flag{a}', 'flag{b}']) ok(await answer(org, ana, challenge, text));
    const admin = await org.invite('admin');
    const rows = await list(org);
    const ids = rows.map((row) => row.id);
    ok(await admin.patch(org.path('/admin/submissions'), { ids, verdict: 'annulled' }));
    expect(ok(await org.owner.get(org.path('/admin/activity'))).items[0]).toMatchObject({
      who: 'Persona admin',
      what: 'anuló 2 respuestas',
    });
  });
});
