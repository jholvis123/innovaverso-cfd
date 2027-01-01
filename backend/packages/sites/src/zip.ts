import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/** Ruta y contenido. Una ruta que termina en `/` es una carpeta vacía. */
export type Files = Map<string, Uint8Array>;

/** Algo que quien subió el archivo puede corregir leyendo el mensaje. */
export class SiteProblem extends Error {}

export interface ZipLimits {
  files: number;
  /** Bytes en total, ya descomprimidos. */
  bytes: number;
}

const marks = { local: 0x04034b50, central: 0x02014b50, end: 0x06054b50 };
const notZip = () =>
  new SiteProblem('Ese archivo no es un ZIP. Comprime la carpeta de tu página y sube el archivo .zip.');
const damaged = () => new SiteProblem('El ZIP está dañado o incompleto. Vuelve a comprimir la carpeta.');

/**
 * Abre un ZIP en memoria. El tamaño que declara el propio archivo no cuenta: se corta al descomprimir,
 * para que uno pequeño no pueda ocupar toda la memoria.
 */
export function unzip(data: Uint8Array, limits: ZipLimits): Files {
  const zip = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const end = findEnd(zip);
  const total = zip.readUInt16LE(end + 10);
  let position = zip.readUInt32LE(end + 16);
  if (total > limits.files)
    throw new SiteProblem(`El ZIP trae ${total} archivos. El máximo es ${limits.files}.`);

  const files: Files = new Map();
  let free = limits.bytes;
  for (let index = 0; index < total; index++) {
    if (position + 46 > zip.length || zip.readUInt32LE(position) !== marks.central) throw damaged();
    const entry = {
      flags: zip.readUInt16LE(position + 8),
      method: zip.readUInt16LE(position + 10),
      checksum: zip.readUInt32LE(position + 16),
      packed: zip.readUInt32LE(position + 20),
      attributes: zip.readUInt32LE(position + 38),
      local: zip.readUInt32LE(position + 42),
    };
    const nameEnd = position + 46 + zip.readUInt16LE(position + 28);
    const name = decodeName(zip.subarray(position + 46, nameEnd)).replaceAll('\\', '/');
    position = nameEnd + zip.readUInt16LE(position + 30) + zip.readUInt16LE(position + 32);
    // Un enlace simbólico podría apuntar fuera de la página.
    if (((entry.attributes >>> 16) & 0o170000) === 0o120000) continue;
    if (name.endsWith('/')) {
      files.set(name, new Uint8Array());
      continue;
    }
    if (entry.flags & 1)
      throw new SiteProblem('El ZIP tiene contraseña. Comprímelo otra vez sin contraseña.');
    const content = extract(zip, entry, free, limits.bytes);
    if (crc32(content) !== entry.checksum) throw damaged();
    free -= content.byteLength;
    files.set(name, content);
  }
  return files;
}

function extract(
  zip: Buffer,
  entry: { method: number; packed: number; local: number },
  free: number,
  limit: number,
): Uint8Array {
  const { method, packed, local } = entry;
  if (local + 30 > zip.length || zip.readUInt32LE(local) !== marks.local) throw damaged();
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const body = zip.subarray(start, start + packed);
  if (body.length !== packed) throw damaged();
  const tooBig = () =>
    new SiteProblem(`La página pesa más de ${Math.round(limit / 1024 / 1024)} MB sin comprimir.`);
  if (method === 0) {
    if (body.length > free) throw tooBig();
    return new Uint8Array(body);
  }
  if (method !== 8)
    throw new SiteProblem('El ZIP usa una compresión poco común. Comprímelo con la opción normal.');
  try {
    return new Uint8Array(inflateRawSync(body, { maxOutputLength: Math.max(1, free) }));
  } catch (error) {
    throw (error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' ? tooBig() : damaged();
  }
}

/** El índice va al final; detrás solo puede haber un comentario de hasta 65.535 bytes. */
function findEnd(zip: Buffer): number {
  for (let position = zip.length - 22; position >= Math.max(0, zip.length - 65_557); position--)
    if (zip.readUInt32LE(position) === marks.end) return position;
  throw notZip();
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
const windows = new TextDecoder('windows-1252');
function decodeName(bytes: Uint8Array): string {
  try {
    return utf8.decode(bytes);
  } catch {
    return windows.decode(bytes);
  }
}

/** ZIP con fecha fija: el mismo contenido da siempre el mismo archivo. */
export function zip(files: Iterable<[name: string, content: string | Uint8Array]>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, data] of files) {
    const name = Buffer.from(path, 'utf8');
    const content = Buffer.from(data as Uint8Array);
    const packed = deflateRawSync(content);
    // Lo muy corto ocupa menos sin comprimir.
    const body = packed.length < content.length ? packed : content;
    const common = Buffer.alloc(26);
    // Versión 2.0, nombres en UTF-8 y fecha 1-1-2026.
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(body === packed ? 8 : 0, 4);
    common.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 8);
    common.writeUInt32LE(crc32(content), 10);
    common.writeUInt32LE(body.length, 14);
    common.writeUInt32LE(content.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common, name, body]);
    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), common, position, name]));
    parts.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.set(Buffer.from('504b0506', 'hex'));
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}
