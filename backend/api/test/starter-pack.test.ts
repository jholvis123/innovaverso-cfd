import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { matches } from '../dist/challenges/answers.js';
import { buildStarterPack, type PackChallenge } from '../dist/starter-pack/pack.js';

/**
 * Resuelve cada reto del paquete como lo haría un participante: solo con el enunciado y los archivos.
 * Los retos web se resuelven en `backend/challenges/test`.
 */
const pack = buildStarterPack('flag');
const get = (key: string) => pack.find((item) => item.key === key)!;
const code = (item: PackChallenge) => /```\n([\s\S]+?)\n```/.exec(item.description)![1]!;
const file = (item: PackChallenge) => Buffer.from(item.files![0]!.content);
const solves = (item: PackChallenge, answer: string) =>
  expect(matches(item.answer!, answer), `${item.name}: ${answer}`).toBe(true);
const flagIn = (text: string) => /flag\{\w+\}/.exec(text)?.[0] ?? '';

describe('paquete de inicio', () => {
  it('tiene 15 retos en 5 categorías y respuestas distintas en cada organización', () => {
    expect(pack).toHaveLength(15);
    expect(new Set(pack.map((item) => item.category)).size).toBe(5);
    const other = buildStarterPack('flag');
    for (const [index, item] of pack.entries())
      if (item.answer?.value.startsWith('flag'))
        expect(item.answer.value).not.toBe(other[index]!.answer!.value);
  });

  it('ningún enunciado, pista ni archivo de texto muestra la respuesta a simple vista', () => {
    for (const item of pack) {
      if (!item.answer) continue;
      const visible = [item.description, ...item.hints.map((hint) => hint.content)].join('\n');
      expect(visible, item.name).not.toContain(item.answer.value);
      if (item.files?.[0]?.name.match(/\.(txt|py|pcap)$/))
        expect(file(item).toString('latin1'), item.name).not.toContain(item.answer.value);
    }
  });

  it('cada uno dice qué enseña y cómo se resuelve', () => {
    for (const item of pack) {
      expect(item.topics.length, item.name).toBeGreaterThan(0);
      expect(item.solution.length, item.name).toBeGreaterThan(40);
    }
    // Pocos temas, para que el informe los compare.
    expect(new Set(pack.flatMap((item) => item.topics)).size).toBeLessThanOrEqual(12);
  });

  it('César: probar los 25 desplazamientos', () => {
    const item = get('caesar');
    const shifted = (text: string, by: number) =>
      text.replace(/[a-z]/gi, (letter) => {
        const base = letter <= 'Z' ? 65 : 97;
        return String.fromCharCode(((letter.charCodeAt(0) - base + by) % 26) + base);
      });
    const text = Array.from({ length: 25 }, (_, by) => shifted(code(item), by + 1)).find((candidate) =>
      candidate.startsWith('Nos vemos'),
    )!;
    solves(item, flagIn(text));
  });

  it('Mensaje con capas: hexadecimal, Base64 y al revés', () => {
    const item = get('layers');
    const base64 = Buffer.from(code(item), 'hex').toString();
    solves(item, [...Buffer.from(base64, 'base64').toString()].reverse().join(''));
  });

  it('Módulo repetido: Euclides extendido', () => {
    const item = get('common-modulus');
    const text = file(item).toString();
    const numbers = (name: string) =>
      [...text.matchAll(new RegExp(`^${name} = (\\d+)$`, 'gm'))].map((match) => BigInt(match[1]!));
    const [n, sameN] = numbers('n');
    const [e1, e2] = numbers('e');
    const [c1, c2] = numbers('c');
    expect(n).toBe(sameN);
    const egcd = (a: bigint, b: bigint): [bigint, bigint, bigint] => {
      if (b === 0n) return [a, 1n, 0n];
      const [gcd, x, y] = egcd(b, a % b);
      return [gcd, y, x - (a / b) * y];
    };
    const pow = (base: bigint, exponent: bigint): bigint => {
      if (exponent < 0n) return pow(((egcd(base, n!)[1] % n!) + n!) % n!, -exponent);
      let result = 1n;
      for (let factor = base % n!, rest = exponent; rest > 0n; rest >>= 1n, factor = (factor * factor) % n!)
        if (rest & 1n) result = (result * factor) % n!;
      return result;
    };
    const [gcd, a, b] = egcd(e1!, e2!);
    expect(gcd).toBe(1n);
    solves(item, Buffer.from(((pow(c1!, a) * pow(c2!, b)) % n!).toString(16), 'hex').toString());
  });

  it('Foto con memoria: el texto está en los metadatos del PNG', () => {
    const item = get('photo');
    solves(item, flagIn(file(item).toString('latin1')));
  });

  it('Captura de red: seguir la conversación y descifrar el adjunto', () => {
    const item = get('capture');
    const data = file(item);
    expect(data.readUInt32LE(0)).toBe(0xa1b2c3d4);
    let stream = '';
    for (let position = 24; position < data.length; ) {
      const length = data.readUInt32LE(position + 8);
      const frame = data.subarray(position + 16, position + 16 + length);
      expect(frame.readUInt16BE(12)).toBe(0x0800);
      if (frame.readUInt16BE(36) === 25) stream += frame.subarray(54).toString('latin1');
      position += 16 + length;
    }
    const attachment = /filename="informe\.txt"\r\n\r\n([\s\S]+?)\r\n--/.exec(stream)![1]!;
    solves(item, flagIn(Buffer.from(attachment, 'base64').toString()));
  });

  it('Dos archivos en uno: el ZIP va después del final de la imagen', () => {
    const item = get('hidden-archive');
    const data = file(item);
    const start = data.indexOf('IEND') + 8;
    expect(data.toString('latin1', start, start + 4)).toBe('PK\x03\x04');
    solves(item, flagIn(data.toString('latin1', start)));
    expect(item.requires).toEqual(['photo']);
  });

  describe('programas en Python', () => {
    const folder = mkdtempSync(join(tmpdir(), 'paquete-'));
    afterAll(() => rmSync(folder, { recursive: true }));
    const python = ['python3', 'python'].find((name) => {
      try {
        return execFileSync(name, ['--version'], { stdio: 'pipe' }).toString().startsWith('Python 3');
      } catch {
        return false;
      }
    });
    const run = (item: PackChallenge, input: string) => {
      const path = join(folder, item.files![0]!.name);
      writeFileSync(path, item.files![0]!.content);
      return execFileSync(python!, ['-I', path], { input: `${input}\n` }).toString();
    };

    it('Contraseña a la vista: ordenar, dar la vuelta y descifrar', () => {
      const item = get('visible-password');
      const source = file(item).toString();
      const parts = [...source.matchAll(/^ {4}"(.+)",$/gm)].map((match) => match[1]!);
      const order = JSON.parse(/ORDEN = (\[.+\])/.exec(source)![1]!) as number[];
      const secret = order.map((index) => parts[index]).join('');
      solves(item, Buffer.from([...secret].reverse().join(''), 'base64').toString());
    });

    it('Saltos y banderas: calcular los estados y deshacer el XOR', () => {
      const item = get('jumps');
      const source = file(item).toString();
      const data = [.../DATOS = \[([\s\S]+?)\n\]/.exec(source)![1]!.matchAll(/\d+/g)].map(Number);
      let state = Number(/estado = (\d+)/.exec(source)![1]);
      const step = Number(/i \* (\d+)/.exec(source)![1]);
      const letters = data.map((value, index) => {
        state = (state * 31 + index * step) % 251;
        return value ^ state;
      });
      solves(item, Buffer.from(letters).toString());
    });

    it.skipIf(!python)('las soluciones escritas funcionan al copiarlas', () => {
      const snippet = (item: PackChallenge) => /```python\n([\s\S]+?)\n```/.exec(item.solution)![1]!;
      const solve = (item: PackChallenge, given: string) => {
        const path = join(folder, `solucion-${item.key}.py`);
        writeFileSync(path, `${given}\n${snippet(item)}\n`);
        return execFileSync(python!, ['-I', path]).toString().trim();
      };
      for (const key of ['visible-password', 'jumps'])
        solves(get(key), solve(get(key), file(get(key)).toString().split('\ndef ')[0]!));
      const rsa = get('common-modulus');
      const names = ['n', 'e1', 'c1', 'n', 'e2', 'c2'];
      const numbers = [
        ...file(rsa)
          .toString()
          .matchAll(/^\w = (\d+)$/gm),
      ];
      const given = numbers.map((match, index) => `${names[index]} = ${match[1]}`).join('\n');
      solves(rsa, solve(rsa, given));
    });

    it.skipIf(!python)('los programas aceptan la respuesta y rechazan otra', () => {
      expect(run(get('visible-password'), get('visible-password').answer!.value)).toContain('Se abre.');
      expect(run(get('visible-password'), 'flag{no}')).toContain('No es esa.');
      expect(run(get('jumps'), get('jumps').answer!.value)).toContain('Puedes pasar.');
      expect(run(get('jumps'), 'flag{no}')).toContain('Ese pase no sirve.');
    });
  });

  it('las preguntas de OSINT aceptan las formas razonables de escribir la respuesta', () => {
    for (const answer of ['Potosí', 'potosi', 'POTOSÍ']) solves(get('coordinates'), answer);
    for (const answer of ['2606', 'RFC 2606', 'rfc-2606', 'RFC2606']) solves(get('reserved-names'), answer);
    expect(matches(get('reserved-names').answer!, '26060')).toBe(false);
  });
});
