import { zip } from '@innovaverso/sites';
import { describe, expect, it } from 'vitest';
import { readList } from '../dist/lists/read-list.js';

const text = (content: string, encoding: BufferEncoding = 'utf8') => readList(Buffer.from(content, encoding));

describe('leer una lista', () => {
  it('reconoce el separador y las celdas entre comillas', () => {
    const expected = [
      ['Nombre', 'Equipo'],
      ['Quispe, Ana', 'Los "buenos"'],
      ['Luis', 'dos\nlíneas'],
    ];
    expect(text('Nombre;Equipo\r\nQuispe, Ana;"Los ""buenos"""\r\nLuis;"dos\nlíneas"\r\n')).toEqual(expected);
    expect(text('Nombre,Equipo\n"Quispe, Ana","Los ""buenos"""\nLuis,"dos\nlíneas"')).toEqual(expected);
    expect(text('Nombre\tEquipo\nQuispe, Ana\tLos "buenos"')).toEqual(expected.slice(0, 2));
  });

  it('lee las tildes que guarda Excel en Windows y las demás codificaciones', () => {
    expect(text('Muñoz;Ángel', 'latin1')).toEqual([['Muñoz', 'Ángel']]);
    expect(text('\uFEFFMuñoz;Ángel')).toEqual([['Muñoz', 'Ángel']]);
    expect(text('\uFEFFMuñoz\tÁngel', 'utf16le')).toEqual([['Muñoz', 'Ángel']]);
  });

  it('explica qué hacer con un archivo que no sirve', () => {
    expect(() => text('\n\n  \n')).toThrow('La lista está vacía.');
    expect(() => readList(Buffer.from('d0cf11e0a1b11ae100000000', 'hex'))).toThrow('un Excel antiguo (.xls)');
    expect(() => readList(Buffer.from('89504e470d0a1a0a0000000d', 'hex'))).toThrow('no es una lista');
    expect(() => readList(zip([['index.html', '<h1>Hola</h1>']]))).toThrow('no es una hoja de Excel');
    expect(() => readList(zip([['mimetype', 'application/vnd.oasis.opendocument.spreadsheet']]))).toThrow(
      'de LibreOffice',
    );
    expect(() => text('a\n'.repeat(5001))).toThrow('más de 5.000 filas');
  });
});

/** Un libro como los que guarda Excel: textos compartidos, estilos y una hoja oculta delante. */
const workbook = (sheet: string, { styles = '', strings = '' } = {}) =>
  zip([
    [
      'xl/workbook.xml',
      `<?xml version="1.0"?><workbook xmlns:r="r"><sheets>
        <sheet name="Oculta" sheetId="1" state="hidden" r:id="rId1"/>
        <sheet name="Lista" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
    ],
    ['xl/sharedStrings.xml', `<sst>${strings}</sst>`],
    ['xl/styles.xml', `<styleSheet>${styles}</styleSheet>`],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData/></worksheet>'],
    ['xl/worksheets/sheet2.xml', `<worksheet><sheetData>${sheet}</sheetData></worksheet>`],
  ]);

describe('leer un archivo de Excel', () => {
  it('toma la primera hoja visible y respeta la posición de cada celda', () => {
    const file = workbook(
      `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
       <row r="3"><c r="A3" t="inlineStr"><is><t>Luis &amp; Cía.</t></is></c>
         <c r="B3" t="str"><f>A1&amp;"x"</f><v>fórmula</v></c><c r="C3" t="b"><v>1</v></c>
         <c r="D3" t="e"><v>#N/A</v></c></row>
       <row r="90000"><c r="A90000" s="1"/></row>`,
      {
        strings: `<si><t>Nombre</t></si>
          <si><r><rPr><b/></rPr><t xml:space="preserve">Equi</t></r><r><t>po</t></r><rPh sb="0" eb="1"><t>no</t></rPh></si>`,
      },
    );
    expect(readList(file)).toEqual([['Nombre', '', 'Equipo'], [], ['Luis & Cía.', 'fórmula', 'VERDADERO']]);
  });

  it('muestra los números y las fechas como se ven en la hoja', () => {
    const file = workbook(
      `<row><c><v>20231234567</v></c><c s="1"><v>39814</v></c><c s="2"><v>45</v></c><c s="3"><v>46023.5</v></c></row>`,
      {
        styles: `<numFmts><numFmt numFmtId="164" formatCode="00000"/>
            <numFmt numFmtId="165" formatCode="[$-400A]d&quot; de &quot;mmmm&quot; de &quot;yyyy"/></numFmts>
          <cellStyleXfs><xf numFmtId="0"/></cellStyleXfs>
          <cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs>`,
      },
    );
    expect(readList(file)).toEqual([['20231234567', '01/01/2009', '00045', '01/01/2026']]);
  });

  it('un archivo dañado o pensado para llenar la memoria no pasa', () => {
    const good = workbook('<row><c><v>1</v></c></row>');
    expect(() => readList(good.subarray(0, good.length - 40))).toThrow('está dañado');
    expect(() => readList(workbook('<row><c>'))).toThrow('está dañado');
    const bomb = zip([['xl/workbook.xml', 'x'.repeat(40 * 1024 * 1024)]]);
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => readList(bomb)).toThrow('está dañado');
  });
});
