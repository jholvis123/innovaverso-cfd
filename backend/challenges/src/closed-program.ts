import { type ChildProcess, fork } from 'node:child_process';

interface Options {
  program: string;
  /** Lo único del disco que puede leer. */
  folders: string[];
  /** Milisegundos que puede durar un encargo. */
  timeout: number;
  /** Se cierra si pasa este rato sin encargos, para devolver la memoria. */
  idle?: number;
  flags?: string[];
}

/** El encargo no terminó: se pasó de tiempo o el programa se cerró solo. */
export class Interrupted extends Error {
  constructor(readonly reason: 'time' | 'crash') {
    super(`Encargo interrumpido: ${reason}`);
  }
}

/**
 * Programa aparte que atiende encargos de uno en uno. No puede leer otros archivos, escribir, abrir
 * procesos ni ver las claves del servicio. Si un encargo se pasa de tiempo, se cierra y se abre otro.
 */
export class ClosedProgram<Job extends object, Result> {
  private child?: ChildProcess | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private rest?: NodeJS.Timeout;
  pending = 0;

  constructor(private readonly options: Options) {}

  run(job: Job): Promise<Result> {
    clearTimeout(this.rest);
    this.pending++;
    const result = this.queue.then(() => this.execute(job));
    this.queue = result.catch(() => {}).finally(() => this.finished());
    return result;
  }

  stop(): void {
    clearTimeout(this.rest);
    this.child?.kill('SIGKILL');
    this.child = undefined;
  }

  private finished(): void {
    this.pending--;
    if (this.pending === 0 && this.options.idle)
      this.rest = setTimeout(() => this.stop(), this.options.idle).unref();
  }

  private execute(job: Job): Promise<Result> {
    this.child ??= this.start();
    const child = this.child;
    return new Promise((resolve, reject) => {
      const finish = (settle: () => void) => {
        clearTimeout(timer);
        child.off('message', onMessage);
        child.off('exit', onExit);
        settle();
      };
      const onMessage = (result: unknown) => finish(() => resolve(result as Result));
      const onExit = () => {
        this.child = undefined;
        finish(() => reject(new Interrupted('crash')));
      };
      const timer = setTimeout(() => {
        this.stop();
        finish(() => reject(new Interrupted('time')));
      }, this.options.timeout);
      child.on('message', onMessage);
      child.on('exit', onExit);
      child.send(job);
    });
  }

  private start(): ChildProcess {
    const { program, folders, flags = [] } = this.options;
    const child = fork(program, {
      execArgv: [
        '--permission',
        ...folders.map((folder) => `--allow-fs-read=${folder}`),
        ...flags,
        '--disable-warning=ExperimentalWarning',
      ],
      env: {},
      serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    // Si se cierra sin ningún encargo a medias, el siguiente abre otro.
    child.once('exit', () => {
      if (this.child === child) this.child = undefined;
    });
    return child;
  }
}
