export type Cell = string | number;

/**
 * Tabla para abrir en Excel o LibreOffice. Los nombres los escriben los participantes, así que una celda
 * que empiece como una fórmula lleva un apóstrofo delante: la hoja la muestra como texto y no la ejecuta.
 */
export function toCsv(header: string[], rows: Cell[][]): string {
  const cell = (value: Cell) => {
    const text = typeof value === 'number' ? String(value) : value.replace(/^(?=[=+\-@\t\r])/, "'");
    return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  // La marca inicial indica UTF-8: sin ella, Excel estropea las tildes.
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
