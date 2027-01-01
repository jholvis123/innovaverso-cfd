import { appendFile, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Scoreboard } from '@innovaverso/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCopy, readCopy, restoreCopy } from '../../scripts/lib/copies.mjs';
import { isDue } from '../../scripts/lib/daily.mjs';
import { createTemporaryDatabase, useTestServer } from '../../scripts/lib/postgres.mjs';
import { migrate } from '../dist/database/migrate.js';
import { tablePrivileges } from '../dist/database/permissions.js';
import { type Browser, ok, startApi, type TestOrganization } from './support/api.js';

const temporary = ['attempt_counters', 'sessions', 'verifications'];
/** Lo que más fácil se estropea al guardar texto: saltos raros, comillas, barras, tildes y emojis. */
const text = 'uno\u2028dos\u2029tres\u0085cuatro\r\n"comillas" \\n \\u0041 ñandú 🚩\ttab';
const attachment = Buffer.from([0, 255, 10, 13, 26, 128, 195, 40]);

/** Una plataforma con su propia base y su propia carpeta de archivos. */
async function startPlatform() {
  const database = await createTemporaryDatabase();
  await migrate(database.ownerUrl, database.appRole);
  const api = await startApi({ databaseUrl: database.appUrl });
  const owner = new pg.Client({ connectionString: database.ownerUrl });
  await owner.connect();
  return {
    api,
    owner,
    place: { ownerUrl: database.ownerUrl, filesDir: api.config.filesDir },
    async content() {
      const tables: Record<string, string[]> = {};
      for (const table of Object.keys(tablePrivileges)) {
        const { rows } = await owner.query(`select to_jsonb(t)::text as row from ${table} t`);
        tables[table] = rows.map(({ row }) => row).sort();
      }
      return tables;
    },
    async files() {
      const entries = await readdir(api.config.filesDir, { recursive: true, withFileTypes: true });
      return entries
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name)
        .sort();
    },
    async close() {
      await api.close();
      await owner.end();
      await database.drop();
    },
  };
}

const upload = async (org: TestOrganization, challenge: string) => {
  const form = new FormData();
  form.set('file', new Blob([attachment]), 'datos «ñ».bin');
  return ok(await org.owner.post(org.path(`/admin/challenges/${challenge}/files`), form)).url as string;
};
const ranking = async (org: TestOrganization, who: Browser) =>
  ok<Scoreboard>(await who.get(org.path('/scoreboard'))).teams;

describe('copias de seguridad', () => {
  let source: Awaited<ReturnType<typeof startPlatform>>;
  let target: typeof source;
  let folder: string;
  let org: TestOrganization;
  let fileUrl: string;
  let person: Awaited<ReturnType<TestOrganization['join']>>;

  beforeAll(async () => {
    useTestServer();
    [source, target] = await Promise.all([startPlatform(), startPlatform()]);
    folder = join(await mkdtemp(join(tmpdir(), 'innovaverso-copia-')), 'copia');

    org = await source.api.createOrganization({ pack: 'starter' });
    const challenge = await org.addChallenge({ name: 'Con archivo', description: text });
    fileUrl = await upload(org, challenge);
    const page = new FormData();
    page.set('file', new Blob(['<p>{{respuesta}}</p>']), 'pagina.html');
    const site = ok(await org.owner.post(org.path('/admin/sites'), page));
    await org.addChallenge({ name: 'Con página', kind: 'site', siteId: site.id, answers: [] });
    person = await org.join('Ana');
    ok(await person.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{no}' }));
    ok(await person.post(org.path(`/challenges/${challenge}/answer`), { answer: 'flag{ok}' }));
    // Más filas de las que caben en una tanda.
    await source.owner.query(
      `insert into audit_log (org_id, actor_name, summary)
       select id, 'Prueba', n || $1 from organizations, generate_series(1, 2500) n`,
      [text],
    );
    await createCopy({ ...source.place, folder });
  });
  afterAll(async () => {
    await Promise.all([source.close(), target.close()]);
    await rm(join(folder, '..'), { recursive: true, force: true });
  });

  it('restaurar en otro equipo deja lo mismo, y cada persona entra con su contraseña', async () => {
    await restoreCopy({ ...target.place, folder });
    const [before, after] = [await source.content(), await target.content()];
    expect(before.audit_log!.length).toBeGreaterThan(2500);
    for (const table of Object.keys(before))
      expect(after[table], table).toEqual(temporary.includes(table) ? [] : before[table]);
    expect(await target.files()).toEqual(await source.files());

    const again = target.api.browser(org.owner.host);
    ok(await again.post(org.path('/session'), { identifier: person.username, password: 'clave123' }));
    const download = await again.fetch('GET', fileUrl.replace('/api/v1', ''));
    expect(Buffer.from(await download.arrayBuffer()).equals(attachment)).toBe(true);
    const teams = await ranking(org, again);
    expect(teams).toEqual(await ranking(org, person));
    expect(teams[0]).toMatchObject({ name: 'Ana', points: 100, position: 1 });
  });

  it('la copia no guarda sesiones abiertas', async () => {
    expect((await source.content()).sessions!.length).toBeGreaterThan(0);
    expect(await readdir(join(folder, 'datos'))).not.toContain('sessions.jsonl.gz');
  });

  it('los archivos que no cambiaron se comparten con la copia anterior', async () => {
    const [first, second, third] = ['1', '2', '3'].map((name) => join(folder, '..', name));
    const { manifest } = await createCopy({ ...source.place, folder: first });
    const { key } = manifest.files[0];
    const inode = async (copy: string) => (await stat(join(copy, 'archivos', key))).ino;
    await createCopy({ ...source.place, folder: second, previous: first });
    expect(await inode(second)).toBe(await inode(first));

    // Borrar la antigua no estropea la nueva, y si un archivo se daña la siguiente lo toma de la plataforma.
    await rm(first, { recursive: true });
    await readCopy(second);
    await writeFile(join(second, 'archivos', key), 'dañado');
    await createCopy({ ...source.place, folder: third, previous: second });
    await readCopy(third);
    await Promise.all([second, third].map((copy) => rm(copy, { recursive: true })));
  });

  it('toca una copia al día, desde las tres de la madrugada', () => {
    const at = (time: string) => new Date(`2026-12-31T${time}`);
    const names = ['2026-12-29_03-10-00', '2026-12-30_03-10-00'];
    expect(isDue(names, at('02:59:59'))).toBe(false);
    expect(isDue(names, at('03:00:00'))).toBe(true);
    expect(isDue([], at('10:00:00'))).toBe(true);
    expect(isDue([...names, '2026-12-31_03-00-05'], at('23:59:59'))).toBe(false);
  });

  it('sustituye por completo lo que hubiera y borra los archivos que ya nadie usa', async () => {
    const other = await target.api.createOrganization();
    await upload(other, await other.addChallenge());
    expect((await target.files()).length).toBeGreaterThan((await source.files()).length);
    await restoreCopy({ ...target.place, folder });
    expect((await target.content()).organizations).toHaveLength(1);
    expect(await target.files()).toEqual(await source.files());
  });

  it('si la copia no sirve, no cambia nada', async () => {
    await target.api.createOrganization();
    const [content, files] = [await target.content(), await target.files()];
    const manifestFile = join(folder, 'copia.json');
    const original = await readFile(manifestFile, 'utf8');
    const attempt = async (change: (manifest: any) => void) => {
      const manifest = JSON.parse(original);
      change(manifest);
      await writeFile(manifestFile, JSON.stringify(manifest));
      const error = await restoreCopy({ ...target.place, folder }).then(
        () => 'restaurada',
        ({ message }) => message,
      );
      await writeFile(manifestFile, original);
      return error;
    };
    expect(await attempt((manifest) => manifest.migrations.push('otra'))).toMatch('es de otra versión');
    // Falla al final, con casi todas las tablas ya cargadas.
    expect(await attempt((manifest) => manifest.tables.solves.rows++)).toMatch('No se cambió nada');
    expect(await attempt((manifest) => (manifest.files[0].key = '../../fuera'))).toMatch('no válido');
    await appendFile(join(folder, 'datos/users.jsonl.gz'), 'x');
    expect(await attempt(() => {})).toMatch(/La copia está dañada: .*users/);
    await rm(manifestFile);
    await expect(restoreCopy({ ...target.place, folder })).rejects.toThrow('No hay una copia completa');
    expect(await target.content()).toEqual(content);
    expect(await target.files()).toEqual(files);
  });

  it('no escribe encima de otra copia ni deja una a medias', async () => {
    const before = await readdir(folder);
    await expect(createCopy({ ...source.place, folder })).rejects.toThrow('EEXIST');
    expect(await readdir(folder)).toEqual(before);
    const next = join(folder, '../otra');
    await expect(createCopy({ ...source.place, filesDir: '\0', folder: next })).rejects.toThrow();
    expect(await readdir(join(folder, '..'))).toEqual(['copia']);
  });
});
