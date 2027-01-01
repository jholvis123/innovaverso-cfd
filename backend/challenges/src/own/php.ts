import { createRequire } from 'node:module';
import { availableParallelism, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Change, PhpRequest, Visit, VisitResult } from '@innovaverso/php-runner';
import { ClosedProgram } from '../closed-program.js';

const program = fileURLToPath(import.meta.resolve('@innovaverso/php-runner'));
const packages = join(dirname(createRequire(program).resolve('@php-wasm/universal')), '../..');
const folders = [
  join(dirname(program), '..'),
  ...['@php-wasm', 'wasm-feature-detect', 'ini'].map((name) => join(packages, name)),
];

const gigabyte = 1024 ** 3;
/** Cada programa llega a ocupar unos 350 MB: en un equipo pequeño hay menos. */
const count = Math.max(1, Math.min(4, availableParallelism() - 1, Math.floor(totalmem() / (2 * gigabyte))));
const minute = 60_000;

export type PhpProgram = ClosedProgram<Visit, VisitResult>;
const pool: PhpProgram[] = Array.from(
  { length: count },
  () =>
    new ClosedProgram({
      program,
      folders,
      timeout: 5000,
      idle: 10 * minute,
      flags: ['--max-old-space-size=256'],
    }),
);

export interface PhpVisit {
  copy: string;
  version: number;
  next: number;
  request: PhpRequest;
  /** El disco completo de la copia. Solo se pide si hay que estrenar un motor. */
  files: () => Change[];
}

/**
 * Ejecuta una página PHP. `last` es el programa de la visita anterior, donde el motor de esa copia puede
 * seguir encendido: se prefiere, salvo que otro esté mucho más libre.
 */
export async function runPhp(
  { files, ...visit }: PhpVisit,
  last: PhpProgram | undefined,
): Promise<{ result: VisitResult; by: PhpProgram }> {
  const free = pool.reduce((best, item) => (item.pending < best.pending ? item : best));
  const by = last && last.pending <= free.pending + 2 ? last : free;
  const result = await by.run({ ...visit, files: null });
  return { by, result: result.type === 'cold' ? await by.run({ ...visit, files: files() }) : result };
}

export function stopPhp(): void {
  for (const item of pool) item.stop();
}
