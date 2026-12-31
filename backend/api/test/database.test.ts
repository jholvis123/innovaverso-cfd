import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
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
        `insert into challenges (org_id, event_id, name, category, difficulty, points, min_points)
         values ($1, $2, $3, 'Web', 'easy', 100, 50) returning id`,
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
