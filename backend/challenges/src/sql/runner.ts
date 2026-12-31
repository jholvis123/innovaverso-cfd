import { DatabaseSync } from 'node:sqlite';

export interface QueryJob {
  table: { name: string; columns: string[]; rows: string[][] };
  query: string;
}
export type QueryResult = { row: string[] | null } | { error: string };

/**
 * Proceso aparte que ejecuta las consultas del reto de inyección SQL, cada una en una base nueva y en
 * memoria. Una consulta puede tardar para siempre o pedir muchísima memoria: aquí solo se afecta a sí misma.
 */
function run({ table, query }: QueryJob): QueryResult {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(
      `pragma hard_heap_limit = ${32 * 1024 * 1024}; create table ${table.name} (${table.columns.join(', ')})`,
    );
    const insert = db.prepare(
      `insert into ${table.name} values (${table.columns.map(() => '?').join(', ')})`,
    );
    for (const row of table.rows) insert.run(...row);
    const row = db.prepare(query).get();
    return { row: row ? Object.values(row).map((value) => String(value).slice(0, 500)) : null };
  } catch (error) {
    return { error: (error as Error).message.slice(0, 200) };
  } finally {
    db.close();
  }
}

process.on('message', (job: QueryJob) => process.send!(run(job)));
process.on('disconnect', () => process.exit());
