import { readExcel } from './excel.js';
import { ListProblem, maxColumns, maxRows, tooManyRows } from './list-problem.js';

/** Filas de texto de una lista: un archivo de Excel, un CSV o celdas copiadas de una hoja. */
export function readList(data: Buffer): string[][] {
  const starts = (hex: string) => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  if (starts('d0cf11e0'))
    throw new ListProblem('Ese archivo es de un Excel antiguo (.xls). Guárdalo como .xlsx o CSV y súbelo.');
  const rows = starts('504b0304') ? readExcel(data) : readCsv(decode(data));
  if (rows.every((row) => row.every((cell) => cell.trim() === '')))
    throw new ListProblem('La lista está vacía.');
  return rows;
}

/** Excel guarda los CSV con la codificación de Windows; los demás programas, en UTF-8. */
function decode(data: Buffer): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder('windows-1252').decode(data);
  }
  if (text.includes('\0')) throw new ListProblem('Ese archivo no es una lista. Usa un .xlsx o un CSV.');
  return text;
}

export function readCsv(text: string): string[][] {
  // El separador depende del idioma de quien lo guardó. Es el que más columnas da en las primeras filas.
  const sample = text.slice(0, 20_000);
  const width = (separator: string) => {
    const counts = split(sample, separator, 20)
      .map((row) => row.length)
      .sort((a, b) => a - b);
    return counts[Math.floor(counts.length / 2)] ?? 0;
  };
  const [best] = [';', '\t', ','].toSorted((a, b) => width(b) - width(a));
  const rows = split(text, best!, maxRows + 1);
  if (rows.length > maxRows) throw tooManyRows();
  return rows.map((row) => row.slice(0, maxColumns));
}

/** Una celda entre comillas puede llevar el separador, saltos de línea y comillas dobles. */
function split(text: string, separator: string, limit: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    rows.push([...row, cell]);
    row = [];
    cell = '';
  };
  for (let index = 0; index < text.length && rows.length < limit; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') cell += text[++index];
      else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      endRow();
    } else cell += char;
  }
  if (rows.length < limit && (cell !== '' || row.length > 0)) endRow();
  return rows;
}
