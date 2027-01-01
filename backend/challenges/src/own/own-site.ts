import type { Change, PhpRequest } from '@innovaverso/php-runner';
import { type Files, indexNames, isPhp, personalFiles, type Site } from '@innovaverso/sites';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getMimeType } from 'hono/utils/mime';
import { Interrupted } from '../closed-program.js';
import type { WebSite } from '../copies.js';
import { notice } from '../notice.js';
import { type PhpProgram, runPhp } from './php.js';

const megabyte = 1024 * 1024;
const limits = {
  /** Lo que una copia puede guardar además de la página original. */
  bytes: 8 * megabyte,
  files: 500,
  /** Visitas de un mismo equipo en espera. */
  waiting: 20,
  /** Milisegundos de descanso tras una página que no terminó. */
  rest: 3000,
};

/** Se admite lo que suele traer una página: código y estilos dentro del HTML y recursos de otros sitios. */
const policy = [
  "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'",
  // Lo que alguien escriba en ella se queda en su copia.
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export interface Network {
  https: boolean;
  /** Servidores de delante que anotan la dirección del visitante. */
  proxyHops: number;
}

interface Options {
  id: string;
  site: Site;
  /** Respuesta de este equipo. Vacía si la página trae la suya. */
  answer: string;
  network: Network;
}

type Target =
  | { type: 'file'; path: string }
  | { type: 'script'; path: string; pathInfo: string }
  | { type: 'folder' }
  | { type: 'closed' }
  | { type: 'missing' };

/** Distinta para cada visita de cada copia: así un motor encendido nunca se toma por el de otra. */
let versions = 0;

/**
 * Copia de una página que subió una organización. Las imágenes, estilos y demás archivos se entregan
 * desde aquí; el código PHP va a un programa aparte. Lo que la página guarda solo lo ve su equipo.
 */
export class OwnSite implements WebSite {
  readonly fetch: WebSite['fetch'];
  weight = 0;
  private readonly personal: Files;
  /** Lo que cambió, con su ruta en el disco virtual. `null`: se borró. */
  private readonly changed = new Map<string, Uint8Array | null>();
  private readonly root: string;
  private version = ++versions;
  private program?: PhpProgram;
  private turn: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private restUntil = 0;

  constructor(private readonly options: Options) {
    this.personal = personalFiles(options.site.files, options.answer);
    this.root = `/sitio/${options.site.root}`.replace(/\/$/, '');
    const app = new Hono().use(bodyLimit({ maxSize: 3 * megabyte })).all('*', (c) => this.attend(c.req.raw));
    this.fetch = (request) => app.fetch(request);
  }

  private async attend(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const target = this.find(decode(url.pathname));
    if (target.type === 'folder')
      return new Response(null, { status: 301, headers: { Location: `${url.pathname}/${url.search}` } });
    if (target.type === 'closed')
      return notice(403, 'No se puede ver esta carpeta', 'Existe, pero no tiene una página de inicio.');
    if (target.type === 'missing')
      return notice(404, 'No encontramos esa página', 'Revisa la dirección: no hay nada con ese nombre.');
    const response =
      target.type === 'file'
        ? this.file(target.path, request.method)
        : await this.queue(() => this.run(target, url, request));
    response.headers.append('Content-Security-Policy', policy);
    if (!response.headers.has('Referrer-Policy')) response.headers.set('Referrer-Policy', 'same-origin');
    return response;
  }

  // Archivos

  private read(path: string): Uint8Array | undefined {
    const changed = this.changed.get(path);
    if (changed !== undefined) return changed ?? undefined;
    const original = path.slice('/sitio/'.length);
    return this.personal.get(original) ?? this.options.site.files.get(original);
  }

  /** Todo el disco, tal como está ahora. */
  private *disk(): Iterable<[path: string, content: Uint8Array]> {
    for (const [name, content] of this.options.site.files)
      if (!this.changed.has(`/sitio/${name}`)) yield [`/sitio/${name}`, this.personal.get(name) ?? content];
    for (const [path, content] of this.changed) if (content) yield [path, content];
  }

  private isFolder(path: string): boolean {
    for (const [file] of this.disk()) if (file.startsWith(`${path}/`)) return true;
    return false;
  }

  /** Qué hay en una dirección, como lo decide un servidor Apache. */
  private find(address: string): Target {
    const parts = address.split('/').filter(Boolean);
    if (parts.some((part) => /^\.ht/i.test(part))) return { type: 'closed' };
    let path = this.root;
    for (const [index, part] of parts.entries()) {
      path += `/${part}`;
      if (!this.read(path)) continue;
      const rest = parts.slice(index + 1);
      // En `/index.php/a/b`, lo que sigue al archivo se lo queda la página.
      if (isPhp(path)) return { type: 'script', path, pathInfo: rest.map((name) => `/${name}`).join('') };
      return rest.length > 0 ? { type: 'missing' } : { type: 'file', path };
    }
    if (!this.isFolder(path)) return { type: 'missing' };
    if (!address.endsWith('/')) return { type: 'folder' };
    const start = indexNames.map((name) => `${path}/${name}`).find((file) => this.read(file));
    if (!start) return { type: 'closed' };
    return isPhp(start) ? { type: 'script', path: start, pathInfo: '' } : { type: 'file', path: start };
  }

  private file(path: string, method: string): Response {
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 });
    const content = this.read(path)!;
    const unknown = content.includes(0) ? 'application/octet-stream' : 'text/plain; charset=utf-8';
    return new Response(content as Uint8Array<ArrayBuffer>, {
      headers: { 'Content-Type': getMimeType(path) ?? unknown },
    });
  }

  // PHP

  /** Las visitas de una copia van de una en una: cada una encuentra lo que dejó la anterior. */
  private async queue(work: () => Promise<Response>): Promise<Response> {
    if (this.waiting >= limits.waiting) return busy();
    this.waiting++;
    const result = this.turn.then(work);
    this.turn = result.catch(() => {}).finally(() => this.waiting--);
    return result;
  }

  private async run(
    { path, pathInfo }: { path: string; pathInfo: string },
    url: URL,
    request: Request,
  ): Promise<Response> {
    if (Date.now() < this.restUntil) return busy();
    const body = new Uint8Array(await request.arrayBuffer());
    const next = ++versions;
    const visit = {
      copy: this.options.id,
      version: this.version,
      next,
      files: () => [...this.disk()],
      request: {
        method: request.method,
        url: url.pathname + url.search,
        host: url.host,
        https: this.options.network.https,
        headers: this.headersFor(request.headers),
        body: body.byteLength > 0 ? body : null,
        script: path,
        root: this.root,
        pathInfo,
      } satisfies PhpRequest,
    };
    try {
      const { result, by } = await runPhp(visit, this.program);
      this.program = by;
      if (result.type !== 'page') return stopped();
      if (!this.keep(result.changes)) return full();
      this.version = next;
      return toResponse(result.status, result.headers, result.body, request.method);
    } catch (error) {
      if (!(error instanceof Interrupted)) throw error;
      this.restUntil = Date.now() + limits.rest;
      return error.reason === 'time' ? slow() : stopped();
    }
  }

  /** Guarda lo que cambió la visita, entero o nada. */
  private keep(changes: Change[]): boolean {
    const after = new Map([...this.changed, ...changes]);
    let bytes = 0;
    for (const content of after.values()) bytes += content?.byteLength ?? 0;
    if (bytes > limits.bytes || after.size > limits.files) return false;
    for (const [path, content] of changes) this.changed.set(path, content);
    this.weight = bytes;
    return true;
  }

  private headersFor(headers: Headers): Record<string, string> {
    const { proxyHops } = this.options.network;
    const given = new Map<string, string>();
    // Llegan byte por byte: una tilde en UTF-8 son dos.
    for (const [name, value] of headers) given.set(name, Buffer.from(value, 'latin1').toString('utf8'));
    if (proxyHops > 0) {
      // La dirección de quien visita la anotan los servidores de delante, y la página no debe verla.
      // Lo que esa persona haya escrito en la cabecera sí le llega: hay retos que tratan de eso.
      const written = (given.get('x-forwarded-for') ?? '').split(',').slice(0, -proxyHops).join(',').trim();
      for (const name of proxyHeaders) given.delete(name);
      if (written) given.set('x-forwarded-for', written);
    }
    return Object.fromEntries(given);
  }
}

const proxyHeaders = [
  ...['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-forwarded-server'],
  ...['forwarded', 'x-real-ip', 'via', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'true-client-ip'],
];

/** Cabeceras que pone el servicio, diga lo que diga la página. */
const ownHeaders = ['content-length', 'transfer-encoding', 'connection', 'keep-alive', 'date', 'server'];

function toResponse(status: number, given: [string, string][], body: Uint8Array, method: string): Response {
  const headers = new Headers();
  for (const [name, value] of given) {
    if (ownHeaders.includes(name.toLowerCase())) continue;
    // Una cookie con `Domain` llegaría también a las copias de los demás equipos.
    const text = name.toLowerCase() === 'set-cookie' ? value.replace(/;\s*domain=[^;]*/gi, '') : value;
    headers.append(name, Buffer.from(text, 'utf8').toString('latin1'));
  }
  const valid = status >= 200 && status <= 599 ? status : 500;
  const empty = method === 'HEAD' || [204, 205, 304].includes(valid);
  return new Response(empty ? null : (body as Uint8Array<ArrayBuffer>), { status: valid, headers });
}

function decode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

const busy = () =>
  notice(503, 'Espera unos segundos', 'Tu copia está ocupada con otra visita. Vuelve a cargar la página.');
const slow = () =>
  notice(
    504,
    'La página tardó demasiado',
    'Se detuvo a los 5 segundos. Lo que hizo en esta visita no se guardó.',
  );
const stopped = () =>
  notice(
    500,
    'La página se detuvo',
    'Pidió demasiada memoria o se rompió. Lo que hizo en esta visita no se guardó.',
  );
const full = () =>
  notice(
    507,
    'Tu copia se quedó sin espacio',
    'Lo que hizo la página en esta visita no se guardó. Desde la página de retos puedes reiniciar tu copia.',
  );
