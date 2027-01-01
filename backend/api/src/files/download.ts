import type { Readable } from 'node:stream';
import { StreamableFile } from '@nestjs/common';

/** Siempre se descarga, nunca se abre en el navegador: un archivo HTML no puede actuar como parte de la página. */
export const download = (content: Readable | Uint8Array, name: string, length: number): StreamableFile =>
  new StreamableFile(content as Readable, {
    type: 'application/octet-stream',
    length,
    disposition: `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, escape)}`,
  });
