// Programa que ejecuta las páginas PHP de los retos. Lo abre el servicio de retos web con los permisos
// de Node cerrados y se comunican solo con mensajes. Atiende las visitas de una en una.
import './prepare.js';
import './no-network.js';
import { Engine } from './engine.js';
import type { Visit, VisitResult } from './protocol.js';

/** Motores encendidos a la vez. Cada uno ocupa unos 35 MB; estrenarlo cuesta una décima de segundo. */
const maxEngines = 6;
/** Por copia. `Map` conserva el orden: el que lleva más tiempo sin usarse queda el primero. */
const engines = new Map<string, { engine: Engine; version: number }>();

async function attend({ copy, version, next, files, request }: Visit): Promise<VisitResult> {
  let current = engines.get(copy);
  engines.delete(copy);
  if (files || current?.version !== version) {
    current?.engine.close();
    if (!files) return { type: 'cold' };
    for (const [id, { engine }] of engines) {
      if (engines.size < maxEngines) break;
      engine.close();
      engines.delete(id);
    }
    current = { engine: await Engine.start(files), version };
  }
  try {
    const { page, changes } = await current!.engine.visit(request);
    engines.set(copy, { engine: current!.engine, version: next });
    return {
      type: 'page',
      status: page.httpStatusCode,
      headers: Object.entries(page.headers).flatMap(([name, values]) =>
        values.map((value): [string, string] => [name, value]),
      ),
      body: page.bytes,
      changes,
    };
  } catch {
    current!.engine.close();
    return { type: 'failed' };
  }
}

let turn: Promise<unknown> = Promise.resolve();
process.on('message', (visit: Visit) => {
  turn = turn.then(async () => process.send!(await attend(visit)));
});
process.on('disconnect', () => process.exit());
