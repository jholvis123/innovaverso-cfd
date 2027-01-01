import type { CustomField, MyAccount, OrgProfile, PersonProfile, TeamDetail } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, errorOf, newOrganization, ok, startApi, type TestOrganization } from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const field = (label: string, changes: Partial<CustomField> = {}) => ({
  label,
  hint: '',
  kind: 'text',
  options: [],
  required: false,
  editable: true,
  public: false,
  ...changes,
});
const profileOf = async (org: TestOrganization, who = org.owner) => ok<OrgProfile>(await who.get(org.path()));
const save = async (org: TestOrganization, person: object[], team: object[] = []) => {
  ok(await org.owner.put(org.path('/admin/fields'), { person, team }));
  const { fields } = await profileOf(org);
  return { person: fields.person.map(({ id }) => id), team: fields.team.map(({ id }) => id) };
};

describe('datos que pide cada organización', () => {
  it('se piden al inscribirse y cada error va en su dato', async () => {
    const org = await api.createOrganization();
    const ids = await save(org, [
      field('Código', { required: true }),
      field('Turno', { kind: 'choice', options: ['Mañana', 'Tarde'] }),
    ]);
    const [code, shift] = ids.person as [string, string];
    await expect(org.join('Ana', { details: { [shift]: 'Noche' } })).rejects.toThrow(
      'Hay 2 datos por corregir.',
    );
    const ana = await org.join('Ana', { details: { [code]: 'A-17', [shift]: 'Tarde' } });
    expect(ok<MyAccount>(await ana.get(org.path('/me')))).toEqual({
      displayName: 'Ana',
      login: ana.username,
      hasUsername: true,
      details: { [code]: 'A-17', [shift]: 'Tarde' },
    });
    expect((await profileOf(org, ana)).viewer).toMatchObject({ incomplete: false });
  });

  it('si se pide algo nuevo, hay que completarlo antes de responder', async () => {
    const org = await api.createOrganization();
    const challenge = await org.addChallenge();
    const ana = await org.join('Ana');
    const answer = () => ana.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{ok}' });
    const ids = await save(org, [field('Código', { required: true, editable: false })]);
    const [code] = ids.person as [string];
    expect((await profileOf(org, ana)).viewer).toMatchObject({ incomplete: true });
    expect(errorOf(await answer()).code).toBe('incomplete');
    const update = (details: object, displayName = 'Ana') =>
      ana.put(org.path('/me'), { displayName, details });
    expect(errorOf(await update({})).fields).toEqual({ [`details.${code}`]: 'Este dato es obligatorio' });
    ok(await update({ [code]: 'A-17' }));
    expect(ok(await answer()).result).toBe('correct');
    // No es editable: una vez escrito, solo la organización lo cambia.
    ok(await update({ [code]: 'B-20' }));
    expect(ok<MyAccount>(await ana.get(org.path('/me'))).details).toEqual({ [code]: 'A-17' });
    const { id } = ok(await org.owner.get(org.path('/admin/people?search=Ana'))).items[0];
    ok(await org.owner.patch(org.path(`/admin/people/${id}`), { details: { [code]: 'B-20' } }));
    expect(ok<MyAccount>(await ana.get(org.path('/me'))).details).toEqual({ [code]: 'B-20' });
  });

  it('los demás solo ven los datos públicos', async () => {
    const org = await api.createOrganization({ event: { ...newOrganization().event, mode: 'teams' } });
    const ids = await save(
      org,
      [field('Carrera', { public: true }), field('Código'), field('País', { kind: 'country', public: true })],
      [field('Aula', { public: true }), field('Tutora')],
    );
    const [career, code, country] = ids.person as [string, string, string];
    const [room, tutor] = ids.team as [string, string];
    const ana = await org.join('Ana', {
      details: { [career]: 'Sistemas', [code]: 'secreto', [country]: 'BO' },
    });
    ok(await ana.post(org.path('/team'), { name: 'Uno', details: { [room]: '204', [tutor]: 'Eva' } }));
    const beto = await org.join('Beto');
    const [card] = ok(await beto.get(org.path('/people')));
    const person = ok<PersonProfile>(await beto.get(org.path(`/people/${card.id}`)));
    expect(person).toMatchObject({
      name: 'Ana',
      team: { name: 'Uno' },
      facts: [
        { label: 'Carrera', value: 'Sistemas' },
        { label: 'País', value: 'Bolivia' },
      ],
    });
    const team = ok<TeamDetail>(await beto.get(org.path(`/teams/${person.team!.id}`)));
    expect(team.facts).toEqual([{ label: 'Aula', value: '204' }]);
    expect(JSON.stringify([person, team])).not.toMatch(/secreto|Eva/);
  });

  it('en un evento individual, la ficha del marcador muestra los datos de la persona', async () => {
    const org = await api.createOrganization();
    const ids = await save(org, [field('Carrera', { public: true })], [field('Aula', { public: true })]);
    const ana = await org.join('Ana', { details: { [ids.person[0]!]: 'Sistemas' } });
    const { team } = (await profileOf(org, ana)).viewer!;
    expect(ok<TeamDetail>(await org.owner.get(org.path(`/teams/${team!.id}`))).facts).toEqual([
      { label: 'Carrera', value: 'Sistemas' },
    ]);
  });

  it('quitar un dato borra lo que se contestó; cambiar su tipo no se puede', async () => {
    const org = await api.createOrganization();
    const ids = await save(org, [field('Código'), field('Turno')]);
    const [code, shift] = ids.person as [string, string];
    const ana = await org.join('Ana', { details: { [code]: 'A-17', [shift]: 'Tarde' } });
    const before = (await profileOf(org)).fields.person;
    expect(
      errorOf(
        await org.owner.put(org.path('/admin/fields'), {
          person: [{ ...before[0], kind: 'country' }, before[1]],
          team: [],
        }),
      ).code,
    ).toBe('kind_locked');
    ok(await org.owner.put(org.path('/admin/fields'), { person: [before[1], field('Nuevo')], team: [] }));
    expect((await profileOf(org)).fields.person.map(({ label }) => label)).toEqual(['Turno', 'Nuevo']);
    expect(ok<MyAccount>(await ana.get(org.path('/me'))).details).toEqual({ [shift]: 'Tarde' });
    expect(
      errorOf(await org.owner.put(org.path('/admin/fields'), { person: [before[0]], team: [] })).code,
    ).toBe('field_gone');
  });

  it('quien organiza no tiene que contestarlos', async () => {
    const org = await api.createOrganization();
    await save(org, [field('Código', { required: true })]);
    const author = await org.invite('author');
    expect((await profileOf(org, author)).viewer).toMatchObject({ role: 'author', incomplete: false });
    ok(await author.put(org.path('/me'), { displayName: 'Autora', details: {} }));
    expect((await profileOf(org, author)).viewer).toMatchObject({ name: 'Autora' });
  });
});
