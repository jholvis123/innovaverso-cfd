import { describe, expect, it } from 'vitest';
import { personalFiles, readSite, readUpload, reviewSite, SiteProblem, unzip, zip } from '../dist/index.js';

const text = (content: Uint8Array | undefined) => Buffer.from(content ?? []).toString();
const site = (files: Record<string, string | Uint8Array>) => readSite(zip(Object.entries(files)));
const problem = (work: () => unknown): string => {
  try {
    work();
  } catch (error) {
    if (error instanceof SiteProblem) return error.message;
    throw error;
  }
  return 'ninguno';
};

/** Cambia dos bytes del índice de un ZIP de un solo archivo. */
function altered(name: string, content: Buffer, change: (central: Buffer) => void): Buffer {
  const file = zip([[name, content]]);
  change(file.subarray(file.length - 22 - 46 - name.length));
  return file;
}

describe('ZIP', () => {
  it('guarda y abre los mismos archivos, también los comprimidos y las carpetas vacías', () => {
    const files = unzip(
      zip([
        ['index.html', '<h1>Ñandú</h1>'],
        ['subidas/', ''],
      ]),
      { files: 5, bytes: 100 },
    );
    expect([...files.keys()]).toEqual(['index.html', 'subidas/']);
    expect(text(files.get('index.html'))).toBe('<h1>Ñandú</h1>');
    const content = 'hola '.repeat(500);
    const small = zip([['a.txt', content]]);
    expect(small.length).toBeLessThan(200);
    expect(text(unzip(small, { files: 1, bytes: 5000 }).get('a.txt'))).toBe(content);
  });

  it('se niega a llenar la memoria, aunque el archivo mienta sobre su tamaño', () => {
    const bomb = altered('index.html', Buffer.alloc(3_000_000), (central) => central.writeUInt32LE(10, 24));
    expect(bomb.length).toBeLessThan(10_000);
    expect(problem(() => unzip(bomb, { files: 5, bytes: 2 * 1024 * 1024 }))).toContain('más de 2 MB');
    const many = zip(Array.from({ length: 30 }, (_, index) => [`${index}.txt`, 'a']));
    expect(problem(() => unzip(many, { files: 20, bytes: 1000 }))).toContain('El máximo es 20');
  });

  it('explica qué pasa con un archivo que no sirve', () => {
    expect(problem(() => readUpload('pagina.zip', Buffer.from('hola')))).toContain('no es un ZIP');
    const broken = zip([['index.html', 'hola']]);
    broken[broken.indexOf('hola')] = 0;
    expect(problem(() => readSite(broken))).toContain('dañado');
    const locked = altered('index.html', Buffer.from('hola'), (central) => central.writeUInt16LE(1, 8));
    expect(problem(() => readSite(locked))).toContain('contraseña');
  });
});

describe('páginas', () => {
  it('encuentra la página dentro de la carpeta comprimida y quita lo que sobra', () => {
    const { files, root, start } = site({
      'mi reto/index.php': '<?php',
      'mi reto/img/logo.svg': '<svg/>',
      '__MACOSX/mi reto/._index.php': 'x',
      'mi reto/.DS_Store': 'x',
    });
    expect([...files.keys()]).toEqual(['index.php', 'img/logo.svg']);
    expect([root, start]).toEqual(['', 'index.php']);
  });

  it('si hay una carpeta public, solo eso se ve desde el navegador', () => {
    const { files, root, start } = site({
      'reto/public/index.html': 'hola',
      'reto/privado/clave.txt': '{{respuesta}}',
    });
    expect([root, start]).toEqual(['public/', 'public/index.html']);
    expect(files.has('privado/clave.txt')).toBe(true);
    expect(site({ 'public/index.html': 'hola' }).root).toBe('public/');
  });

  it('acepta una sola página suelta', () => {
    expect(readUpload('Mi Página.HTML', Buffer.from('hola')).start).toBe('index.html');
    expect(readUpload('reto.php', Buffer.from('<?php')).start).toBe('index.php');
  });

  it('dice qué falta cuando no hay página de inicio', () => {
    expect(problem(() => site({ 'contacto.html': 'a' }))).toContain('index.html o index.php');
    expect(problem(() => site({ 'app.py': 'a', 'requirements.txt': 'flask' }))).toContain('Python');
    expect(problem(() => site({ 'package.json': '{}', 'server.js': 'a' }))).toContain('Node.js');
  });

  it('rechaza rutas que salen de la carpeta', () => {
    for (const path of ['../fuera.php', '/etc/passwd', 'C:/x.php', 'a//b.php', 'a/./b.php', 'a\nb.php'])
      expect(
        problem(() => site({ 'index.html': 'a', [path]: 'a' })),
        path,
      ).toContain('no se puede usar');
  });

  it('pone la respuesta de cada equipo en los archivos de texto, y solo en esos', () => {
    const { files } = site({
      'index.php': '<?php $a = "{{respuesta}}"; // ñ {{ Respuesta }}',
      'notas.txt': 'nada',
      'datos.db': Buffer.from('a\0{{respuesta}}'),
    });
    const personal = personalFiles(files, 'flag{uno}');
    expect([...personal.keys()]).toEqual(['index.php']);
    expect(text(personal.get('index.php'))).toBe('<?php $a = "flag{uno}"; // ñ flag{uno}');
  });

  it('avisa de lo que no va a funcionar', () => {
    const review = (files: Record<string, string | Uint8Array>) => reviewSite(site(files));
    expect(
      review({ 'index.php': '<?php $n = $db->exec("x"); curl_init();', 'b.html': '{{respuesta}}' }),
    ).toEqual({
      files: 2,
      start: 'index.php',
      php: true,
      personal: true,
      warnings: [],
    });
    const { warnings, personal, php } = review({
      'index.html': 'hola',
      '.htaccess': 'x',
      'a.php': '<?php new mysqli("x"); system($_GET["c"]); file_get_contents("http://otro");',
      'datos.db': Buffer.from('\0{{respuesta}}'),
    });
    expect([personal, php]).toEqual([false, true]);
    for (const word of ['MySQL', 'órdenes', 'internet', '.htaccess', 'datos.db'])
      expect(warnings.join('\n')).toContain(word);
  });
});
