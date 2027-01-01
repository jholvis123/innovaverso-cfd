/** Lo que se dicen el servicio de retos y este programa. Solo son tipos: no llevan código. */

/** Ruta desde la raíz del disco virtual y contenido; `null` si se borró. Las carpetas terminan en `/`. */
export type Change = [path: string, content: Uint8Array | null];

export interface PhpRequest {
  method: string;
  /** Dirección pedida, con sus parámetros: `/noticias.php?id=1`. */
  url: string;
  host: string;
  https: boolean;
  headers: Record<string, string>;
  body: Uint8Array | null;
  /** Archivo que se ejecuta. */
  script: string;
  /** Carpeta que se ve desde el navegador. */
  root: string;
  /** Lo que sigue al archivo en la dirección: en `/index.php/a/b`, `/a/b`. */
  pathInfo: string;
}

export interface Visit {
  copy: string;
  /** En qué punto está la copia. Si el motor encendido se quedó en otro, no sirve. */
  version: number;
  /** Punto en el que queda después de esta visita. */
  next: number;
  /** El disco completo, para estrenar un motor. Sin él, se usa el que ya esté encendido. */
  files: Change[] | null;
  request: PhpRequest;
}

export type VisitResult =
  | { type: 'page'; status: number; headers: [string, string][]; body: Uint8Array; changes: Change[] }
  /** No hay un motor encendido con esa copia: hay que mandar sus archivos. */
  | { type: 'cold' }
  | { type: 'failed' };
