import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as runMigrations } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createTemporaryDatabase, useTestServer } from '../../scripts/lib/postgres.mjs';
import { migrate } from '../dist/database/migrate.js';
import { tablePrivileges } from '../dist/database/permissions.js';

/**
 * Estas pruebas se saltan la API y hablan con la base usando el mismo usuario que ella. Así se
 * comprueba que la separación entre organizaciones se mantiene aunque el programa tenga un error.
 */
describe('separación entre organizaciones en la base de datos', () => {
  const app = new pg.Client({ connectionString: inject('databaseUrl') });
  const owner = new pg.Client({ connectionString: inject('ownerUrl') });
  const ids = { a: { org: '', event: '', challenge: '' }, b: { org: '', event: '', challenge: '' } };

  const asOrg = async <T>(org: string, work: () => Promise<T>): Promise<T> => {
    await app.query('begin');
    try {
      await app.query("select set_config('app.org_id', $1, true)", [org]);
      return await work();
    } finally {
      await app.query('rollback');
    }
  };

  beforeAll(async () => {
    await Promise.all([app.connect(), owner.connect()]);
    for (const key of ['a', 'b'] as const) {
      const org = await owner.query(
        `insert into organizations (slug, name, kind, accent, theme, time_zone)
         values ($1, $1, 'school', 'violet', 'dark', 'America/La_Paz') returning id`,
        [`base-${key}-${Date.now()}`],
      );
      ids[key].org = org.rows[0].id;
      const event = await owner.query(
        `insert into events (org_id, name, mode, registration, join_code, starts_at, ends_at, is_current)
         values ($1, 'Evento', 'teams', 'code', 'ABCD', now(), now() + interval '1 day', true) returning id`,
        [ids[key].org],
      );
      ids[key].event = event.rows[0].id;
      const challenge = await owner.query(
        `insert into challenges (org_id, event_id, name, category, difficulty, points, min_points, kind)
         values ($1, $2, $3, 'Web', 'easy', 100, 50, 'question') returning id`,
        [ids[key].org, ids[key].event, `Reto de ${key}`],
      );
      ids[key].challenge = challenge.rows[0].id;
    }
  });
  afterAll(() => Promise.all([app.end(), owner.end()]));

  it('sin organización activa no se ve ninguna fila', async () => {
    for (const table of ['events', 'challenges', 'memberships', 'submissions', 'audit_log']) {
      const { rows } = await app.query(`select count(*)::int as total from ${table}`);
      expect(rows[0].total, table).toBe(0);
    }
  });

  it('cada organización ve solo sus filas, aunque la consulta pida las de otra', async () => {
    await asOrg(ids.a.org, async () => {
      const own = await app.query('select name from challenges');
      expect(own.rows).toEqual([{ name: 'Reto de a' }]);
      const other = await app.query('select name from challenges where org_id = $1', [ids.b.org]);
      expect(other.rows).toEqual([]);
    });
  });

  it('no puede crear, cambiar ni borrar filas de otra organización', async () => {
    await asOrg(ids.a.org, async () => {
      const update = await app.query("update challenges set name = 'robado' where id = $1", [
        ids.b.challenge,
      ]);
      expect(update.rowCount).toBe(0);
      const remove = await app.query('delete from events where id = $1', [ids.b.event]);
      expect(remove.rowCount).toBe(0);
    });
    await expect(
      asOrg(ids.a.org, () =>
        app.query("insert into announcements (org_id, event_id, title, body) values ($1, $2, 'x', 'x')", [
          ids.b.org,
          ids.b.event,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asOrg(ids.a.org, () => app.query('update challenges set org_id = $1', [ids.b.org])),
    ).rejects.toThrow(/row-level security/);
  });

  it('una fila propia no puede apuntar a otra organización', async () => {
    await expect(
      asOrg(ids.a.org, () =>
        app.query("insert into challenge_hints (org_id, challenge_id, content) values ($1, $2, 'x')", [
          ids.a.org,
          ids.b.challenge,
        ]),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it('las respuestas enviadas y el registro de cambios no se pueden modificar', async () => {
    for (const statement of [
      "update submissions set answer = ''",
      'delete from submissions',
      "update audit_log set summary = ''",
      'delete from audit_log',
    ])
      await expect(
        asOrg(ids.a.org, () => app.query(statement)),
        statement,
      ).rejects.toThrow(/permission denied/);
  });

  it('el usuario de la API no puede quitar las reglas ni crear tablas', async () => {
    await expect(app.query('alter table challenges disable row level security')).rejects.toThrow(
      /must be owner/,
    );
    await expect(app.query('create table trampa (id int)')).rejects.toThrow(/permission denied/);
    const { rows } = await app.query(
      'select rolsuper, rolbypassrls from pg_roles where rolname = current_user',
    );
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('toda tabla con organización tiene la regla activa y permisos declarados', async () => {
    const { rows } = await owner.query(`
      select c.relname as name, c.relrowsecurity as protected,
        exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped) as owned,
        exists (select 1 from pg_policies p where p.tablename = c.relname and p.policyname = 'own_organization') as rule
      from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace`);
    expect(rows.map((row) => row.name).sort()).toEqual(Object.keys(tablePrivileges).sort());
    for (const row of rows.filter((row) => row.owned))
      expect(row, row.name).toMatchObject({ protected: true, rule: true });
  });
});

describe('actualizar una plataforma que ya tenía datos', () => {
  const folder = mkdtempSync(join(tmpdir(), 'innovaverso-cambios-'));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  /** Comienzo de una consulta que crea una organización con un evento. */
  const withEvent = `
    with org as (
      insert into organizations (slug, name, kind, accent, theme, time_zone)
      values ('antes', 'Antes', 'school', 'violet', 'dark', 'America/La_Paz') returning id
    ), event as (
      insert into events (org_id, name, mode, registration, join_code, starts_at, ends_at, is_current)
      select id, 'Evento', 'teams', 'code', 'ABCD', now(), now() + interval '1 day', true from org
      returning id, org_id
    )`;

  /** Una base con las primeras migraciones, para llenarla y ponerla al día. */
  async function upgrade<T>(
    versions: number,
    fill: string,
    check: (client: pg.Client) => Promise<T>,
  ): Promise<T> {
    useTestServer();
    const database = await createTemporaryDatabase();
    const client = new pg.Client({ connectionString: database.ownerUrl });
    await client.connect();
    try {
      cpSync(fileURLToPath(new URL('../migrations', import.meta.url)), folder, { recursive: true });
      const journal = join(folder, 'meta/_journal.json');
      const { entries, ...rest } = JSON.parse(readFileSync(journal, 'utf8'));
      writeFileSync(journal, JSON.stringify({ ...rest, entries: entries.slice(0, versions) }));
      await runMigrations(drizzle(client), { migrationsFolder: folder });
      await client.query(fill);
      await migrate(database.ownerUrl, database.appRole);
      return await check(client);
    } finally {
      await client.end();
      await database.drop();
    }
  }

  it('cada reto conserva lo suyo y recibe su tipo', async () => {
    const rows = await upgrade(
      1,
      `${withEvent}
        insert into challenges (org_id, event_id, name, category, difficulty, points, min_points, template, connection_info)
        select org_id, event.id, reto.name, 'Web', 'easy', 100, 50, reto.template, reto.info
        from event, (values ('uno', null, ''), ('dos', 'cookies', ''), ('tres', null, 'nc servidor 1234')) reto (name, template, info)`,
      async (client) =>
        (await client.query('select name, kind, template, connection_info from challenges order by name'))
          .rows,
    );
    expect(rows).toEqual([
      { name: 'dos', kind: 'template', template: 'cookies', connection_info: '' },
      { name: 'tres', kind: 'server', template: null, connection_info: 'nc servidor 1234' },
      { name: 'uno', kind: 'question', template: null, connection_info: '' },
    ]);
  });

  it('una respuesta que se dio por buena antes queda anotada como corregida a mano', async () => {
    const rows = await upgrade(
      3,
      `${withEvent}, person as (
        insert into users (name, email) values ('Ana', 'ana@antes.test') returning id
      ), member as (
        insert into memberships (org_id, user_id, role, display_name)
        select org.id, person.id, 'player', 'Ana' from org, person returning id, org_id
      ), team as (
        insert into teams (org_id, event_id, name, join_code)
        select org_id, id, 'Ana', 'ABCD' from event returning id, org_id, event_id
      ), reto as (
        insert into challenges (org_id, event_id, name, category, difficulty, points, min_points, kind)
        select org_id, id, nombre, 'Web', 'easy', 100, 50, 'question'
        from event, unnest(array['uno', 'dos']) nombre returning id, name
      ), sent as (
        insert into submissions (org_id, event_id, challenge_id, team_id, membership_id, answer, correct)
        select team.org_id, team.event_id, reto.id, team.id, member.id, reto.name, reto.name = 'dos'
        from team, member, reto returning *
      )
      insert into solves (org_id, event_id, challenge_id, team_id, membership_id, submission_id)
      select org_id, event_id, challenge_id, team_id, membership_id, id from sent`,
      async (client) =>
        (
          await client.query(
            `select answer, verdict, reviewer from submission_reviews
             join submissions on submissions.id = submission_id`,
          )
        ).rows,
    );
    expect(rows).toEqual([{ answer: 'uno', verdict: 'accepted', reviewer: 'La organización' }]);
  });
});
