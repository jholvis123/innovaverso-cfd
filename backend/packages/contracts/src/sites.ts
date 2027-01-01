/** Una página que subió la organización para un reto, ya revisada. */
export interface UploadedSite {
  id: string;
  /** Nombre del archivo que se subió. */
  name: string;
  size: number;
  files: number;
  /** Página de inicio. */
  start: string;
  php: boolean;
  /** Trae la marca {{respuesta}}: cada equipo recibe una respuesta distinta. */
  personal: boolean;
  /** Lo que conviene saber, aunque no impida usarla. */
  warnings: string[];
  /** Dirección para descargarla. */
  url: string;
}

/** Marca que se cambia por la respuesta de cada equipo. */
export const ANSWER_MARK = '{{respuesta}}';
