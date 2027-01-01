import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClosedProgram, Interrupted } from '../closed-program.js';
import type { QueryJob, QueryResult } from './runner.js';

const program = fileURLToPath(new URL('./runner.js', import.meta.url));
const pool = Array.from(
  { length: 2 },
  () => new ClosedProgram<QueryJob, QueryResult>({ program, folders: [dirname(program)], timeout: 1000 }),
);
const problems = { time: 'la consulta tardó demasiado', crash: 'la consulta se interrumpió' };

/** Ejecuta una consulta que puede venir de un ataque, con tiempo, memoria y permisos limitados. */
export async function runQuery(job: QueryJob): Promise<QueryResult> {
  try {
    return await pool.reduce((best, item) => (item.pending < best.pending ? item : best)).run(job);
  } catch (error) {
    if (error instanceof Interrupted) return { error: problems[error.reason] };
    throw error;
  }
}

export function stopQueries(): void {
  for (const item of pool) item.stop();
}
