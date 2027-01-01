import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readSite, zip } from '@innovaverso/sites';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  type Api,
  type Browser,
  errorOf,
  newChallenge,
  ok,
  startApi,
  type TestOrganization,
} from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

const upload = (who: Browser, org: TestOrganization, name: string, content: string | Buffer) => {
  const form = new FormData();
  form.set('file', new Blob([content as string]), name);
  return who.post(org.path('/admin/sites'), form);
};
const personal = zip([
  ['mi reto/index.php', '<?php echo "{{respuesta}}";'],
  ['mi reto/.DS_Store', 'x'],
]);
const fixed = zip([['index.html', '<p>flag{fija}</p>']]);

describe('páginas propias', () => {
  it('se revisan al subirlas y se pueden volver a descargar', async () => {
    const org = await api.createOrganization();
    const site = ok(await upload(org.owner, org, 'mi reto «ñ».zip', personal));
    expect(site).toMatchObject({
      name: 'mi reto «ñ».zip',
      files: 1,
      start: 'index.php',
      php: true,
      personal: true,
      warnings: [],
    });
    const download = await org.owner.fetch('GET', site.url.replace('/api/v1', ''));
    expect(download.headers.get('content-disposition')).toMatch(/^attachment/);
    const { files } = readSite(new Uint8Array(await download.arrayBuffer()));
    expect([...files.keys()]).toEqual(['index.php']);
    expect(ok(await upload(org.owner, org, 'sola.html', '<p>hola</p>'))).toMatchObject({
      start: 'index.html',
      personal: false,
      url: expect.stringMatching(/sola\.zip$/),
    });
    const problem = errorOf(await upload(org.owner, org, 'x.zip', zip([['app.py', 'x']])));
    expect(problem).toMatchObject({ status: 400, fields: { file: expect.stringContaining('Python') } });
  });

  it('solo las sube y las descarga quien crea retos', async () => {
    const org = await api.createOrganization();
    const site = ok(await upload(await org.invite('author'), org, 'a.zip', fixed));
    const player = await org.join();
    expect((await upload(player, org, 'a.zip', fixed)).status).toBe(403);
    expect((await player.get(site.url.replace('/api/v1', ''))).status).toBe(403);
    expect((await player.get(org.path('/admin/sites/example'))).status).toBe(403);
  });

  it('la de ejemplo funciona tal como se descarga', async () => {
    const org = await api.createOrganization();
    const file = await org.owner.fetch('GET', org.path('/admin/sites/example'));
    const site = ok(await upload(org.owner, org, 'ejemplo.zip', Buffer.from(await file.arrayBuffer())));
    expect(site).toMatchObject({ start: 'public/index.php', php: true, personal: true, warnings: [] });
  });
});

describe('retos con una página propia', () => {
  it('cada equipo abre la suya, con su respuesta; la página se envía una sola vez', async () => {
    const org = await api.createOrganization();
    const site = ok(await upload(org.owner, org, 'a.zip', personal));
    const challenge = await org.addChallenge({ kind: 'site', siteId: site.id, answers: [] });
    expect(ok(await org.owner.get(org.path(`/admin/challenges/${challenge}`)))).toMatchObject({
      kind: 'site',
      site: { id: site.id, personal: true },
    });
    const [ana, beto] = [await org.join('Ana'), await org.join('Beto')];
    const since = api.copyRequests.length;
    const open = (who: Browser, action = 'copy') => who.post(org.path(`/challenges/${challenge}/${action}`));
    const { url } = ok(await open(ana));
    ok(await open(beto));
    const requests = api.copyRequests.slice(since);
    expect(requests.map(({ method, path }) => `${method} ${path.split('/')[2]}`)).toEqual([
      'PUT copies', // No conoce la página…
      'PUT sites', // … se le envía…
      'PUT copies', // … y abre la copia.
      'PUT copies',
    ]);
    const [, sent, forAna, forBeto] = requests;
    expect(readSite(sent!.body).start).toBe('index.php');
    expect(forAna!.body).toEqual({ site: sent!.id, answer: expect.stringMatching(/^flag\{[a-z2-7]{20}\}$/) });
    expect(forBeto!.body.answer).not.toBe(forAna!.body.answer);
    expect(url).toContain(forAna!.id);

    const answer = (who: Browser, text: string) =>
      who.post(org.path(`/challenges/${challenge}/answer`), { answer: text });
    expect(ok(await answer(beto, forAna!.body.answer)).result).toBe('incorrect');
    expect(ok(await answer(beto, forBeto!.body.answer)).result).toBe('correct');

    expect(ok(await ana.get(org.path(`/challenges/${challenge}`)))).toMatchObject({
      hasWebCopy: true,
      canReset: true,
    });
    expect(ok(await open(ana, 'copy/reset')).url).toBe(url);
    expect(api.copyRequests.slice(-2).map(({ method, id }) => [method, id])).toEqual([
      ['DELETE', forAna!.id],
      ['PUT', forAna!.id],
    ]);
    // Si el servicio de retos se reinicia, recibe la página otra vez.
    api.forgetSites();
    expect(ok(await open(ana)).url).toBe(url);
  });

  it('para publicarla hace falta la página y, si no la lleva dentro, la respuesta', async () => {
    const org = await api.createOrganization();
    const create = (changes: object) =>
      org.owner.post(org.path('/admin/challenges'), newChallenge({ kind: 'site', answers: [], ...changes }));
    expect(errorOf(await create({})).fields).toEqual({ siteId: 'Sube tu página para poder publicarlo' });
    const { id } = ok(await create({ state: 'draft' }));
    const publish = () =>
      org.owner.post(org.path('/admin/challenges/state'), { ids: [id], state: 'visible' });
    expect(errorOf(await publish()).message).toMatch(/falta subir la página\.$/);
    expect((await org.owner.post(org.path(`/challenges/${id}/copy`))).status).toBe(404);

    const site = ok(await upload(org.owner, org, 'a.zip', fixed));
    expect(errorOf(await create({ siteId: site.id })).fields).toEqual({
      answers: 'Escribe la respuesta correcta para poder publicarlo',
    });
    const answers = [{ kind: 'exact', value: 'flag{fija}', tolerant: true }];
    const challenge = ok(await create({ siteId: site.id, answers })).id;
    const ana = await org.join();
    ok(await ana.post(org.path(`/challenges/${challenge}/copy`)));
    expect(api.copyRequests.at(-1)!.body.answer).toBe('');
    const reply = await ana.post(org.path(`/challenges/${challenge}/answer`), { answer: 'FLAG{fija}' });
    expect(ok(reply).result).toBe('correct');

    const server = await create({ kind: 'server', answers });
    expect(errorOf(server).fields).toEqual({ connectionInfo: 'Escribe la dirección para poder publicarlo' });
  });

  it('se prueba antes de guardar el reto, siempre desde el principio', async () => {
    const org = await api.createOrganization();
    const author = await org.invite('author');
    const site = ok(await upload(author, org, 'a.zip', personal));
    const open = async (who: Browser, body: object) => {
      const { url } = ok(await who.post(org.path('/admin/challenges/test/copy'), body));
      const last = api.copyRequests.at(-1)!;
      expect(url).toContain(last.id);
      return last;
    };
    const test = (who: Browser, text: string, inCopy = true) =>
      who.post(org.path('/admin/challenges/test'), { answers: [], answer: text, inCopy });

    const copy = await open(author, { kind: 'site', siteId: site.id });
    expect(copy.body).toMatchObject({ site: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(ok(await test(author, copy.body.answer)).correct).toBe(true);
    expect(ok(await test(author, copy.body.answer, false)).correct).toBe(false);
    expect(ok(await test(org.owner, copy.body.answer)).correct).toBe(false);

    const templateConfig = { siteName: 'Museo del Sur', intro: '' };
    const template = { kind: 'template', template: 'cookies', templateConfig };
    const next = await open(author, template);
    expect(next).toMatchObject({ id: copy.id, body: { template: 'cookies', config: templateConfig } });
    expect(api.copyRequests.at(-2)).toMatchObject({ method: 'DELETE', id: copy.id });
    expect((await open(org.owner, template)).id).not.toBe(copy.id);

    const other = await api.createOrganization();
    const foreign = await other.owner.post(other.path('/admin/challenges/test/copy'), {
      kind: 'site',
      siteId: site.id,
    });
    expect(foreign.status).toBe(404);
  });

  it('un evento copiado comparte la página, y las que nadie usa se borran al día siguiente', async () => {
    const org = await api.createOrganization();
    const used = ok(await upload(org.owner, org, 'usada.zip', fixed));
    const answers = [{ kind: 'exact', value: 'flag{fija}', tolerant: true }] as const;
    await org.addChallenge({ kind: 'site', siteId: used.id, answers: [...answers] });
    ok(await upload(org.owner, org, 'olvidada.zip', fixed));
    const { startsAt, endsAt } = ok(await org.owner.get(org.path('/admin/event')));
    const event = { name: 'Otro año', startsAt, endsAt, copyChallenges: true };
    ok(await org.owner.post(org.path('/admin/events'), event));

    const database = new pg.Client({ connectionString: inject('ownerUrl') });
    await database.connect();
    try {
      const names = async () => {
        const { rows } = await database.query(
          'select s.name, s.org_id from sites s join organizations o on o.id = s.org_id where o.slug = $1 order by s.name',
          [org.slug],
        );
        const stored = await readdir(join(api.config.filesDir, rows[0].org_id));
        expect(stored).toHaveLength(rows.length);
        return rows.map(({ name }) => name);
      };
      expect(await names()).toEqual(['olvidada.zip', 'usada.zip']);
      await database.query("update sites set created_at = now() - interval '25 hours'");
      ok(await upload(org.owner, org, 'nueva.zip', fixed));
      expect(await names()).toEqual(['nueva.zip', 'usada.zip']);
    } finally {
      await database.end();
    }
  });
});
