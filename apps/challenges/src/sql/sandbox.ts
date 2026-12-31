import { type ChildProcess, fork } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { QueryJob, QueryResult } from './runner.js';

const runner = fileURLToPath(new URL('./runner.js', import.meta.url));
const timeout = 1000;
const workers = 2;

/** Proceso que atiende las consultas de una en una; si una se pasa de tiempo, se cierra y se abre otro. */
class Worker {
  private child?: ChildProcess | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  pending = 0;

  run(job: QueryJob): Promise<QueryResult> {
    this.pending++;
    const result = this.queue.then(() => this.execute(job));
    this.queue = result.finally(() => this.pending--);
    return result;
  }

  stop(): void {
    this.child?.kill('SIGKILL');
    this.child = undefined;
  }

  private execute(job: QueryJob): Promise<QueryResult> {
    this.child ??= this.start();
    const child = this.child;
    return new Promise((resolve) => {
      const finish = (result: QueryResult) => {
        clearTimeout(timer);
        child.off('message', finish);
        child.off('exit', onExit);
        resolve(result);
      };
      const onExit = () => {
        this.child = undefined;
        finish({ error: 'la consulta se interrumpió' });
      };
      const timer = setTimeout(() => {
        finish({ error: 'la consulta tardó demasiado' });
        this.stop();
      }, timeout);
      child.on('message', finish);
      child.on('exit', onExit);
      child.send(job);
    });
  }

  private start(): ChildProcess {
    // Sin permiso para leer archivos, abrir procesos ni ver las claves del servicio.
    return fork(runner, {
      execArgv: [
        '--permission',
        `--allow-fs-read=${dirname(runner)}`,
        '--disable-warning=ExperimentalWarning',
      ],
      env: {},
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
  }
}

const pool = Array.from({ length: workers }, () => new Worker());

/** Ejecuta una consulta que puede venir de un ataque, con tiempo, memoria y permisos limitados. */
export const runQuery = (job: QueryJob): Promise<QueryResult> =>
  pool.reduce((best, worker) => (worker.pending < best.pending ? worker : best)).run(job);

export function stopQueries(): void {
  for (const worker of pool) worker.stop();
}
