import { getPHPLoaderModule } from '@php-wasm/node-8-4';
import { loadPHPRuntime, PHP, PHPResponse, setPhpIniEntries } from '@php-wasm/universal';
import type { Change, PhpRequest } from './protocol.js';

const megabyte = 1024 * 1024;
/** Lo que una visita puede escribir, sumando lo que muestra y lo que guarda. */
const maxWritten = 16 * megabyte;
const maxFile = 20 * megabyte;
const maxMemory = 160 * megabyte;

/** Carpetas que se conservan entre visitas: la página, sus sesiones y los archivos temporales. */
const roots = ['/sitio', '/sesiones', '/tmp'];

const settings = {
  memory_limit: '64M',
  upload_max_filesize: '2M',
  post_max_size: '3M',
  'session.save_path': '/sesiones',
  expose_php: '0',
  log_errors: '0',
  allow_url_fopen: '0',
  // Con ella, un archivo que cambia podría seguir mostrando su versión anterior.
  'opcache.enable': '0',
  disable_functions: [
    ...['exec', 'shell_exec', 'system', 'passthru', 'proc_open', 'popen', 'dl', 'mail'],
    ...['fsockopen', 'pfsockopen', 'stream_socket_client', 'stream_socket_server', 'stream_socket_pair'],
    ...['curl_exec', 'curl_multi_exec', 'mysqli_connect', 'mysqli_real_connect'],
    ...['gethostbyname', 'gethostbynamel', 'gethostbyaddr', 'dns_get_record', 'checkdnsrr', 'getmxrr'],
    // El puente del motor con JavaScript.
    'post_message_to_js',
  ].join(),
};

// Ningún motor crece más de la cuenta, tampoco desde extensiones que no respetan `memory_limit`.
const grow = WebAssembly.Memory.prototype.grow;
WebAssembly.Memory.prototype.grow = function (pages) {
  if (this.buffer.byteLength + Number(pages) * 65_536 > maxMemory) throw new RangeError('Sin memoria');
  return grow.call(this, pages);
};

type Resize = (node: unknown, size: number) => void;
/** Lo que se usa del disco en memoria del motor. */
interface Disk {
  ErrnoError: new (code: number) => Error;
  write(stream: unknown, buffer: unknown, offset: number, length: number, ...rest: unknown[]): number;
  readdir(path: string): string[];
  lstat(path: string): { mode: number; size: number; mtime: Date };
  isDir(mode: number): boolean;
  isFile(mode: number): boolean;
  readFile(path: string): Uint8Array;
  filesystems: { MEMFS: { expandFileStorage: Resize; resizeFileStorage: Resize } };
}

/** Lo que se sabía de cada archivo al terminar la visita anterior. */
type Known = Map<string, { content: Uint8Array; changedAt: number }>;

const module = await getPHPLoaderModule();

/** Un PHP recién estrenado, con su propio disco en memoria. Nunca pasa de una copia a otra. */
export class Engine {
  private known: Known = new Map();
  /** Bytes que todavía puede escribir la visita en curso. */
  private free = Number.POSITIVE_INFINITY;

  private constructor(
    private readonly php: PHP,
    private readonly disk: Disk,
  ) {}

  static async start(files: Change[]): Promise<Engine> {
    const php = new PHP(await loadPHPRuntime(module));
    await setPhpIniEntries(php, settings);
    let disk: Disk | undefined;
    await php.mount('/sitio', (_, fs) => {
      disk = fs as unknown as Disk;
      return () => {};
    });
    const engine = new Engine(php, disk!);
    engine.limitDisk();
    // Un servidor de verdad no define HTTPS cuando la conexión no lo es, y muchas páginas lo miran así.
    php.mkdir('/internal/shared/preload');
    php.writeFile(
      '/internal/shared/preload/https.php',
      "<?php if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);",
    );
    for (const root of roots) php.mkdir(root);
    for (const [path, content] of files) {
      if (!content) continue;
      php.mkdir(path.slice(0, path.lastIndexOf('/')));
      if (!path.endsWith('/')) php.writeFile(path, content);
    }
    engine.changes(0);
    return engine;
  }

  async visit(request: PhpRequest): Promise<{ page: PHPResponse; changes: Change[] }> {
    this.free = maxWritten;
    const startedAt = Date.now();
    const { script, root, pathInfo, url, headers, host, https } = request;
    const name = script.slice(root.length);
    const [serverName, port] = host.split(':');
    this.php.chdir(script.slice(0, script.lastIndexOf('/')));
    const reply = await this.php.runStream({
      scriptPath: script,
      relativeUri: url,
      method: request.method as 'GET',
      protocol: https ? 'https' : 'http',
      headers: { ...headers, host },
      ...(request.body && { body: request.body }),
      $_SERVER: {
        DOCUMENT_ROOT: root,
        SCRIPT_FILENAME: script,
        SCRIPT_NAME: name,
        PHP_SELF: name + pathInfo,
        REQUEST_URI: url,
        SERVER_NAME: serverName!,
        SERVER_PORT: port ?? (https ? '443' : '80'),
        // La dirección de cada participante es suya: la página recibe siempre una inventada.
        REMOTE_ADDR: '203.0.113.7',
        SERVER_SOFTWARE: 'Servidor de retos',
        ...(pathInfo && { PATH_INFO: pathInfo }),
        ...basicLogin(headers.authorization),
      },
    });
    const page = await PHPResponse.fromStreamedResponse(reply);
    return { page, changes: this.changes(startedAt) };
  }

  close(): void {
    try {
      this.php.exit();
    } catch {
      // Un motor que se rompió a mitad de una visita ya no responde: basta con soltarlo.
    }
  }

  /** Compara el disco con lo que se sabía. `since`: antes de esa hora no pudo cambiar nada. */
  private changes(since: number): Change[] {
    const changes: Change[] = [];
    const now: Known = new Map();
    const check = (path: string, content: () => Uint8Array, size: number, changedAt: number) => {
      const before = this.known.get(path);
      const same = before && before.content.byteLength === size;
      if (same && changedAt < since) return now.set(path, before);
      const data = content();
      if (!same || Buffer.compare(before.content, data) !== 0) changes.push([path, data]);
      return now.set(path, { content: data, changedAt });
    };
    const walk = (folder: string) => {
      const names = this.disk.readdir(folder).filter((name) => name !== '.' && name !== '..');
      for (const name of names) {
        const path = `${folder}/${name}`;
        // `lstat`: un enlace que apunta a su propia carpeta se recorrería para siempre.
        const { mode, size, mtime } = this.disk.lstat(path);
        if (this.disk.isDir(mode)) {
          if (!walk(path)) check(`${path}/`, () => new Uint8Array(), 0, 0);
        } else if (this.disk.isFile(mode)) check(path, () => this.disk.readFile(path), size, Number(mtime));
      }
      return names.length > 0;
    };
    for (const root of roots) walk(root);
    for (const path of this.known.keys()) if (!now.has(path)) changes.push([path, null]);
    this.known = now;
    return changes;
  }

  /**
   * El disco vive en la memoria de este programa: sin un tope, una página que escribe sin parar la
   * llenaría. Por aquí pasa también lo que la página muestra.
   */
  private limitDisk(): void {
    const { disk } = this;
    const full = (): never => {
      throw new disk.ErrnoError(51);
    };
    const { write } = disk;
    disk.write = (stream, buffer, offset, length, ...rest) => {
      this.free -= length;
      return this.free < 0 ? full() : write.call(disk, stream, buffer, offset, length, ...rest);
    };
    const memory = disk.filesystems.MEMFS;
    for (const name of ['expandFileStorage', 'resizeFileStorage'] as const) {
      const resize = memory[name];
      memory[name] = (node, size) => (size > maxFile ? full() : resize.call(memory, node, size));
    }
  }
}

/** El usuario y la contraseña que pide el propio navegador. */
function basicLogin(authorization = ''): Record<string, string> {
  const encoded = /^basic (.+)$/i.exec(authorization)?.[1];
  if (!encoded) return {};
  const [user, password = ''] = Buffer.from(encoded, 'base64').toString().split(/:(.*)/s);
  return { PHP_AUTH_USER: user!, PHP_AUTH_PW: password };
}
