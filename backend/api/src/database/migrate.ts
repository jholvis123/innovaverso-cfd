import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as runMigrations } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { tablePrivileges } from './permissions.js';

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');

/** Aplica los cambios pendientes de la base y vuelve a fijar los permisos del usuario de la API. */
export async function migrate(ownerUrl: string, appRole: string): Promise<void> {
  if (!/^[a-z_][a-z0-9_]*$/.test(appRole))
    throw new Error(`Nombre de usuario de base de datos no válido: ${appRole}`);
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    // Dos servidores que arrancan a la vez no aplican los cambios dos veces.
    await client.query("select pg_advisory_lock(hashtext('innovaverso.migrations'))");
    await runMigrations(drizzle(client), { migrationsFolder });
    const statements = Object.entries(tablePrivileges).flatMap(([table, privileges]) => [
      `revoke all on table public.${table} from ${appRole}`,
      `grant ${privileges.join(', ')} on table public.${table} to ${appRole}`,
    ]);
    await client.query(
      ['begin', `grant usage on schema public to ${appRole}`, ...statements, 'commit'].join(';\n'),
    );
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { DATABASE_OWNER_URL, DATABASE_URL } = process.env;
  if (!DATABASE_OWNER_URL || !DATABASE_URL) throw new Error('Faltan DATABASE_OWNER_URL y DATABASE_URL');
  await migrate(DATABASE_OWNER_URL, decodeURIComponent(new URL(DATABASE_URL).username));
  console.log('Base de datos al día.');
}
