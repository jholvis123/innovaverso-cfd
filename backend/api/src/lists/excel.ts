import { SiteProblem, unzip } from '@innovaverso/sites';
import { SaxesParser } from 'saxes';
import { ListProblem, maxColumns, maxRows, tooManyRows } from './list-problem.js';

type Attributes = Record<string, string>;
interface Visitor {
  open?: (name: string, attributes: Attributes) => void;
  text?: (text: string) => void;
  close?: (name: string) => void;
}

/** Recorre un XML. Los nombres llegan sin prefijo: cada programa usa el suyo. */
function visit(xml: string, { open, text, close }: Visitor): void {
  const plain = (name: string) => name.slice(name.indexOf(':') + 1);
  const parser = new SaxesParser();
  parser.on('opentag', ({ name, attributes }) =>
    open?.(
      plain(name),
      Object.fromEntries(Object.entries(attributes).map(([key, value]) => [plain(key), value])),
    ),
  );
  parser.on('text', (value) => text?.(value));
  parser.on('cdata', (value) => text?.(value));
  parser.on('closetag', ({ name }) => close?.(plain(name)));
  parser.on('error', () => {
    throw damaged();
  });
  parser.write(xml).close();
}

const damaged = () =>
  new ListProblem('Ese archivo de Excel está dañado. Ábrelo, guárdalo otra vez y vuelve a subirlo.');

/** Texto de la primera hoja visible de un archivo `.xlsx`, fila por fila. */
export function readExcel(data: Uint8Array): string[][] {
  let files: Map<string, Uint8Array>;
  try {
    // Los tamaños tienen tope: un archivo pequeño puede crecer mucho al abrirlo.
    files = unzip(data, { files: 2000, bytes: 30 * 1024 * 1024 });
  } catch (error) {
    throw error instanceof SiteProblem ? damaged() : error;
  }
  const decoder = new TextDecoder();
  const read = (path: string) => {
    const content = files.get(path);
    return content && decoder.decode(content);
  };
  if (read('mimetype')?.includes('opendocument'))
    throw new ListProblem('Ese archivo es de LibreOffice. Guárdalo como Excel (.xlsx) o CSV y súbelo.');
  const workbook = read('xl/workbook.xml');
  if (!workbook) throw new ListProblem('Ese archivo no es una hoja de Excel. Usa un .xlsx o un CSV.');

  let sheetId = '';
  let daysBefore = 0;
  visit(workbook, {
    open(name, { state = 'visible', id, date1904 }) {
      if (name === 'sheet' && state === 'visible') sheetId ||= id ?? '';
      if (name === 'workbookPr' && ['1', 'true'].includes(date1904 ?? '')) daysBefore = 1462;
    },
  });
  let path = '';
  visit(read('xl/_rels/workbook.xml.rels') ?? '<x/>', {
    open(name, { Id, Target = '' }) {
      if (name === 'Relationship' && Id === sheetId)
        path = Target.startsWith('/') ? Target.slice(1) : `xl/${Target}`;
    },
  });
  const sheet = read(path);
  if (!sheet) throw damaged();
  const texts = sharedTexts(read('xl/sharedStrings.xml'));
  const formats = cellFormats(read('xl/styles.xml'));

  const rows: string[][] = [];
  let row = -1;
  let column = -1;
  let cell: Attributes = {};
  let value = '';
  let reading = false;
  visit(sheet, {
    open(name, attributes) {
      if (name === 'row') {
        row = attributes.r ? Number(attributes.r) - 1 : row + 1;
        column = -1;
      } else if (name === 'c') {
        cell = attributes;
        column = attributes.r ? columnIndex(attributes.r) : column + 1;
        value = '';
      } else if (name === 'v' || name === 't') reading = true;
    },
    text(text) {
      if (reading) value += text;
    },
    close(name) {
      if (name === 'v' || name === 't') reading = false;
      if (name !== 'c' || value === '' || column >= maxColumns) return;
      const text = cellText(cell.t, value);
      if (text === '') return;
      if (row >= maxRows) throw tooManyRows();
      const cells = rows[row] ?? [];
      cells[column] = text;
      rows[row] = cells;
    },
  });
  return Array.from(rows, (cells = []) => Array.from(cells, (text = '') => text));

  function cellText(type: string | undefined, raw: string): string {
    if (type === 's') return texts[Number(raw)] ?? '';
    if (type === 'b') return raw === '1' ? 'VERDADERO' : 'FALSO';
    if (type === 'e') return '';
    if (type) return type === 'n' ? numberText(raw) : raw;
    return numberText(raw);
  }

  function numberText(raw: string): string {
    const number = Number(raw);
    if (!Number.isFinite(number)) return raw;
    const format = formats[Number(cell.s ?? 0)] ?? '';
    // Las fechas se guardan como días desde el 30 de diciembre de 1899.
    if (format === 'date')
      return new Date(Date.UTC(1899, 11, 30 + daysBefore + Math.floor(number)))
        .toISOString()
        .slice(0, 10)
        .split('-')
        .reverse()
        .join('/');
    // Un formato como «00000» conserva los ceros de la izquierda de un código.
    return /^0+$/.test(format) ? String(number).padStart(format.length, '0') : String(number);
  }
}

/** Textos que las celdas citan por su número. Cada uno puede venir partido en trozos con formato. */
function sharedTexts(xml = '<x/>'): string[] {
  const texts: string[] = [];
  let reading = false;
  let phonetic = false;
  visit(xml, {
    open(name) {
      if (name === 'si') texts.push('');
      if (name === 'rPh') phonetic = true;
      reading = name === 't' && !phonetic;
    },
    text(text) {
      if (reading) texts[texts.length - 1] += text;
    },
    close(name) {
      reading = false;
      if (name === 'rPh') phonetic = false;
    },
  });
  return texts;
}

/** Formato de cada estilo de celda: `date` si muestra una fecha; si no, su código. */
function cellFormats(xml = '<x/>'): string[] {
  const codes = new Map<string, string>();
  const formats: string[] = [];
  let inCells = false;
  visit(xml, {
    open(name, { numFmtId = '0', formatCode = '' }) {
      if (name === 'numFmt') codes.set(numFmtId, formatCode);
      if (name === 'cellXfs') inCells = true;
      if (name !== 'xf' || !inCells) return;
      const id = Number(numFmtId);
      const code = codes.get(numFmtId) ?? '';
      // Sin los textos entre comillas ni los colores entre corchetes, una fecha lleva día y año.
      const shape = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
      const isDate = (id >= 14 && id <= 17) || id === 22 || (shape.includes('d') && shape.includes('y'));
      formats.push(isDate ? 'date' : code);
    },
    close(name) {
      if (name === 'cellXfs') inCells = false;
    },
  });
  return formats;
}

/** `C7` → 2. */
function columnIndex(reference: string): number {
  let index = 0;
  for (const letter of reference.replace(/\d+$/, '')) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}
