import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable } from '@nestjs/common';
import { Config } from '../core/config.js';

export interface StoredFile {
  key: string;
  size: number;
  sha256: string;
}

/**
 * Guarda los archivos en el disco, fuera de la base. Las claves las genera este servicio y nunca usan
 * el nombre original, así un nombre malicioso no puede salir de la carpeta.
 */
@Injectable()
export class FileStorage {
  readonly uploadsDir: string;

  constructor(private readonly config: Config) {
    this.uploadsDir = join(config.filesDir, 'subidas');
  }

  /** Mueve a su lugar definitivo un archivo que acaba de subirse. */
  async adopt(orgId: string, path: string): Promise<StoredFile> {
    const hash = createHash('sha256');
    await pipeline(createReadStream(path), hash);
    const { size } = await stat(path);
    const key = this.newKey(orgId);
    await mkdir(dirname(this.path(key)), { recursive: true });
    await rename(path, this.path(key));
    return { key, size, sha256: hash.digest('hex') };
  }

  async write(orgId: string, content: Uint8Array): Promise<StoredFile> {
    const key = this.newKey(orgId);
    await mkdir(dirname(this.path(key)), { recursive: true });
    await writeFile(this.path(key), content, { flag: 'wx' });
    return { key, size: content.byteLength, sha256: createHash('sha256').update(content).digest('hex') };
  }

  read(key: string): Readable {
    return createReadStream(this.path(key));
  }

  /** El archivo entero, para los que son pequeños. */
  content(key: string): Promise<Buffer<ArrayBuffer>> {
    return readFile(this.path(key));
  }

  async remove(...keys: string[]): Promise<void> {
    await Promise.all(keys.map((key) => rm(this.path(key), { force: true })));
  }

  private newKey(orgId: string): string {
    return `${orgId}/${randomUUID()}`;
  }

  private path(key: string): string {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(key)) throw new Error('Clave de archivo no válida');
    return join(this.config.filesDir, key);
  }
}
