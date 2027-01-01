import { generatePrimeSync, randomBytes, randomInt } from 'node:crypto';
import {
  type AnswerRule,
  type Difficulty,
  findWebTemplate,
  type PackItem,
  type WebTemplateId,
  webTemplateSolution,
} from '@innovaverso/contracts';
import { zip } from '@innovaverso/sites';
import { starryPng, tcpCapture } from './formats.js';

export interface PackChallenge {
  /** Identificador dentro del paquete, para los requisitos. */
  key: string;
  name: string;
  category: string;
  difficulty: Difficulty;
  points: number;
  description: string;
  hints: { content: string; cost: number }[];
  /** Qué se aprende con él: solo lo ve la organización. */
  topics: string[];
  /** Cómo se resuelve. También es solo para la organización, hasta que decida mostrarla. */
  solution: string;
  /** Los retos web no la llevan: cada equipo tiene la suya. */
  answer?: AnswerRule;
  template?: WebTemplateId;
  files?: { name: string; content: Uint8Array }[];
  requires?: string[];
}

/**
 * Paquete de inicio: 15 retos de fácil a difícil. Este código es público, así que las respuestas no
 * están aquí: se generan al azar para cada organización, junto con los textos y archivos que las esconden.
 */
export function buildStarterPack(prefix: string, now = new Date()): PackChallenge[] {
  const flag = (words: string) => `${prefix}{${words}_${randomBytes(5).toString('hex')}}`;
  return [
    web('visible-code', 'Lo que no se ve', 'Lectura de código'),
    web('cookies', 'Galletas olvidadas', 'Sesiones'),
    web('sql-injection', 'Inicio sin llave', 'Inyección SQL'),
    web('other-accounts', 'El recibo de al lado', 'Control de acceso'),
    web('weak-token', 'Pase de visita', 'Sesiones', 'Contraseñas débiles'),
    caesar(flag('las_letras_dan_la_vuelta')),
    layers(flag('capa_tras_capa')),
    commonModulus(flag('un_modulo_para_dos')),
    photo(flag('la_foto_tenia_memoria')),
    capture(flag('nadie_cifro_el_correo'), now),
    hiddenArchive(flag('dos_archivos_en_uno')),
    visiblePassword(flag('estaba_escrita_dentro')),
    jumps(flag('paso_a_paso_se_abre')),
    coordinates(),
    reservedNames(),
  ];
}

let list: PackItem[] | undefined;
export const starterPackList = (): PackItem[] => {
  list ??= buildStarterPack('flag').map(({ name, category, difficulty, points }) => ({
    name,
    category,
    difficulty,
    points,
  }));
  return list;
};

const exact = (value: string): AnswerRule => ({ kind: 'exact', value, tolerant: false });
const text = (content: string) => Buffer.from(content, 'utf8');

function web(id: WebTemplateId, name: string, ...topics: string[]): PackChallenge {
  const template = findWebTemplate(id);
  return {
    key: id,
    name,
    category: 'Web',
    difficulty: template.difficulty,
    points: template.points,
    description: template.description,
    hints: template.hints.map((content, index) => ({
      content,
      cost: index === 0 ? 0 : Math.round(template.points / 100) * 10,
    })),
    topics,
    solution: webTemplateSolution(id),
    template: id,
  };
}

function caesar(answer: string): PackChallenge {
  const shift = randomInt(3, 23);
  const move = (letter: string) => {
    const base = letter <= 'Z' ? 65 : 97;
    return String.fromCharCode(((letter.charCodeAt(0) - base + shift) % 26) + base);
  };
  const message = `Nos vemos en la biblioteca despues del recreo. La clave de hoy es ${answer}`.replace(
    /[a-z]/gi,
    move,
  );
  return {
    key: 'caesar',
    name: 'César en el recreo',
    category: 'Criptografía',
    difficulty: 'easy',
    points: 100,
    description: `Un papel pasó de mano en mano por el patio. Alguien cambió cada letra por otra, siempre con la misma regla.\n\n\`\`\`\n${message}\n\`\`\``,
    hints: [
      {
        content:
          'Todas las letras avanzan la misma cantidad de lugares en el alfabeto. Solo hay 25 posibilidades.',
        cost: 0,
      },
    ],
    topics: ['Cifrado'],
    solution: `Cada letra avanzó ${shift} lugares en el alfabeto: retrocede ${shift} en todas y se lee el mensaje.\n\nSin saber el número, basta con probar las 25 posibilidades hasta que una se entienda. CyberChef las muestra juntas con «ROT13 Brute Force».`,
    answer: exact(answer),
  };
}

function layers(answer: string): PackChallenge {
  const reversed = [...answer].reverse().join('');
  const message = Buffer.from(Buffer.from(reversed).toString('base64')).toString('hex');
  return {
    key: 'layers',
    name: 'Mensaje con capas',
    category: 'Criptografía',
    difficulty: 'easy',
    points: 150,
    description: `Este texto pasó por tres transformaciones sencillas, una encima de otra. Deshazlas en el orden contrario.\n\n\`\`\`\n${message}\n\`\`\``,
    hints: [
      { content: 'Solo aparecen números y letras de la `a` a la `f`. ¿Qué sistema los usa?', cost: 0 },
      { content: 'La segunda capa es Base64. La última es la más simple: prueba a leer al revés.', cost: 20 },
    ],
    topics: ['Codificación'],
    solution:
      '1. Pasa el texto de hexadecimal a letras.\n2. Lo que sale es Base64: descífralo.\n3. Lee el resultado de atrás hacia adelante.',
    answer: exact(answer),
  };
}

function commonModulus(answer: string): PackChallenge {
  const [p, q] = [generatePrimeSync(512, { bigint: true }), generatePrimeSync(512, { bigint: true })];
  const n = p * q;
  const message = BigInt(`0x${Buffer.from(answer).toString('hex')}`);
  const [first, second] = [257n, 65_537n];
  const content = [
    'Mensaje para Ana',
    `n = ${n}`,
    `e = ${first}`,
    `c = ${power(message, first, n)}`,
    '',
    'Mensaje para Luis',
    `n = ${n}`,
    `e = ${second}`,
    `c = ${power(message, second, n)}`,
    '',
  ].join('\n');
  return {
    key: 'common-modulus',
    name: 'Módulo repetido',
    category: 'Criptografía',
    difficulty: 'medium',
    points: 300,
    description:
      'Enviaron el mismo mensaje cifrado con RSA a dos personas y, para ahorrar, usaron el mismo módulo con dos exponentes distintos. No hace falta factorizar nada para leerlo.',
    hints: [
      {
        content:
          'Los dos exponentes no tienen divisores comunes. El algoritmo extendido de Euclides da dos números `a` y `b` con `a·e₁ + b·e₂ = 1`.',
        cost: 30,
      },
      {
        content: 'Entonces `c₁ᵃ · c₂ᵇ mod n` es el mensaje. Conviértelo de número a bytes para leerlo.',
        cost: 60,
      },
    ],
    topics: ['Cifrado', 'Programación'],
    solution: `Los dos exponentes no tienen divisores comunes, así que los dos cifrados bastan para despejar el mensaje sin la clave privada. En Python, con los números del archivo:

\`\`\`python
def euclides(a, b):
    if b == 0:
        return a, 1, 0
    d, x, y = euclides(b, a % b)
    return d, y, x - a // b * y

_, a, b = euclides(e1, e2)
mensaje = pow(c1, a, n) * pow(c2, b, n) % n
print(mensaje.to_bytes(128, "big").lstrip(b"\\0").decode())
\`\`\`

Uno de los dos exponentes sale negativo: \`pow\` calcula solo el inverso desde Python 3.8.`,
    answer: exact(answer),
    files: [{ name: 'mensajes.txt', content: text(content) }],
  };
}

function photo(answer: string): PackChallenge {
  return {
    key: 'photo',
    name: 'Foto con memoria',
    category: 'Forense',
    difficulty: 'easy',
    points: 100,
    description: 'La imagen parece normal, pero un archivo guarda más que lo que se ve en pantalla.',
    hints: [
      {
        content:
          'Las fotos llevan metadatos: autor, fecha, comentarios… Hay visores en línea y programas como `exiftool`.',
        cost: 0,
      },
    ],
    topics: ['Archivos'],
    solution:
      'La respuesta está en el comentario de la imagen. Se lee con `exiftool cielo.png`, con un visor de metadatos en línea o al abrir el archivo con un editor de texto.',
    answer: exact(answer),
    files: [{ name: 'cielo.png', content: starryPng(480, 320, Math.random, answer) }],
  };
}

function capture(answer: string, now: Date): PackChallenge {
  const attachment = Buffer.from(
    `Informe del turno de noche\n\nLa clave del armario es ${answer}\n`,
  ).toString('base64');
  const mail = [
    'From: turno.noche@laboratorio.example',
    'To: turno.dia@laboratorio.example',
    'Subject: Informe de la noche',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="limite"',
    '',
    '--limite',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Te dejo el informe adjunto.',
    '--limite',
    'Content-Type: text/plain; name="informe.txt"',
    'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="informe.txt"',
    '',
    ...(attachment.match(/.{1,76}/g) ?? []),
    '--limite--',
    '.',
    '',
  ].join('\r\n');
  const messages = [
    { from: 'server', text: '220 correo.laboratorio.example ESMTP\r\n' },
    { from: 'client', text: 'EHLO estacion-3\r\n' },
    { from: 'server', text: '250-correo.laboratorio.example\r\n250 8BITMIME\r\n' },
    { from: 'client', text: 'MAIL FROM:<turno.noche@laboratorio.example>\r\n' },
    { from: 'server', text: '250 OK\r\n' },
    { from: 'client', text: 'RCPT TO:<turno.dia@laboratorio.example>\r\n' },
    { from: 'server', text: '250 OK\r\n' },
    { from: 'client', text: 'DATA\r\n' },
    { from: 'server', text: '354 Termina con un punto en una linea sola\r\n' },
    { from: 'client', text: mail },
    { from: 'server', text: '250 Mensaje aceptado\r\n' },
    { from: 'client', text: 'QUIT\r\n' },
    { from: 'server', text: '221 Hasta luego\r\n' },
  ] as const;
  const client = { mac: '02:00:00:00:00:03', ip: '192.0.2.23', port: 49_712 };
  const server = { mac: '02:00:00:00:00:01', ip: '192.0.2.10', port: 25 };
  return {
    key: 'capture',
    name: 'Captura de red',
    category: 'Forense',
    difficulty: 'medium',
    points: 200,
    description:
      'Alguien envió un archivo por la red del laboratorio sin protegerlo. Esta es la captura de esa conversación: recupera el archivo.',
    hints: [
      {
        content: 'Abre la captura con Wireshark y usa «Seguir flujo TCP» para leer la conversación completa.',
        cost: 0,
      },
      { content: 'El adjunto del correo está en Base64.', cost: 20 },
    ],
    topics: ['Redes', 'Codificación'],
    solution:
      '1. Abre la captura con Wireshark y usa «Seguir flujo TCP»: es un correo enviado sin cifrar.\n2. Copia el bloque en Base64 del adjunto `informe.txt`.\n3. Descífralo: el informe trae la clave del armario, que es la respuesta.',
    answer: exact(answer),
    files: [{ name: 'laboratorio.pcap', content: tcpCapture(client, server, [...messages], now) }],
  };
}

function hiddenArchive(answer: string): PackChallenge {
  const archive = zip([
    ['leeme.txt', 'No todo lo que brilla es una estrella.\n'],
    ['nota.txt', `${answer}\n`],
  ]);
  return {
    key: 'hidden-archive',
    name: 'Dos archivos en uno',
    category: 'Forense',
    difficulty: 'medium',
    points: 250,
    description:
      'La imagen se abre sin problemas, pero pesa más de lo que debería. Algo viaja pegado al final.',
    hints: [
      {
        content: 'Un visor de imágenes deja de leer cuando el PNG termina. Mira qué hay después de `IEND`.',
        cost: 0,
      },
      {
        content:
          'Lo que sigue empieza con `PK`: es un ZIP. Muchos programas lo abren si cambias la extensión.',
        cost: 25,
      },
    ],
    topics: ['Archivos'],
    solution:
      'Al terminar la imagen, después de `IEND`, empieza un archivo ZIP. Ábrelo con `unzip noche.png` o cambia la extensión a `.zip`. La respuesta está en `nota.txt`.',
    answer: exact(answer),
    files: [{ name: 'noche.png', content: Buffer.concat([starryPng(360, 240, Math.random), archive]) }],
    requires: ['photo'],
  };
}

function visiblePassword(answer: string): PackChallenge {
  const secret = [...Buffer.from(answer).toString('base64')].reverse().join('');
  const size = Math.ceil(secret.length / 3);
  const parts = [secret.slice(size, 2 * size), secret.slice(2 * size), secret.slice(0, size)];
  const program = `# Cerradura del armario. Uso: python cerradura.py
import base64

PIEZAS = [
${parts.map((part) => `    "${part}",`).join('\n')}
]
ORDEN = [2, 0, 1]


def abre(texto):
    esperado = "".join(PIEZAS[i] for i in ORDEN)
    return base64.b64encode(texto.encode()).decode()[::-1] == esperado


if __name__ == "__main__":
    print("Se abre." if abre(input("Clave: ")) else "No es esa.")
`;
  return {
    key: 'visible-password',
    name: 'Contraseña a la vista',
    category: 'Ingeniería inversa',
    difficulty: 'easy',
    points: 150,
    description:
      'El programa pide una clave que lleva escrita dentro, solo que un poco desordenada. La clave que lo abre es la respuesta.',
    hints: [
      {
        content:
          'Lee `abre()` de abajo hacia arriba y deshaz cada paso: ordenar las piezas, darles la vuelta y descifrar Base64.',
        cost: 15,
      },
    ],
    topics: ['Lectura de código', 'Codificación'],
    solution: `El programa pasa la clave a Base64, le da la vuelta y la compara con las piezas ya ordenadas. Para leerla se hace lo contrario. Basta con añadir estas líneas después de \`ORDEN\`:

\`\`\`python
junto = "".join(PIEZAS[i] for i in ORDEN)
print(base64.b64decode(junto[::-1]).decode())
\`\`\``,
    answer: exact(answer),
    files: [{ name: 'cerradura.py', content: text(program) }],
  };
}

function jumps(answer: string): PackChallenge {
  const [start, step] = [randomInt(20, 250), randomInt(7, 60)];
  let state = start;
  const data = [...Buffer.from(answer)].map((byte, index) => {
    state = (state * 31 + index * step) % 251;
    return byte ^ state;
  });
  const program = `# Registro de entrada. Uso: python saltos.py
DATOS = [
${(data.join(', ').match(/(?:\d+, ){1,14}\d*,?|\d+/g) ?? []).map((line) => `    ${line.trim().replace(/,?$/, ',')}`).join('\n')}
]


def revisar(texto):
    if len(texto) != len(DATOS):
        return False
    estado = ${start}
    for i, letra in enumerate(texto):
        estado = (estado * 31 + i * ${step}) % 251
        if ord(letra) ^ estado != DATOS[i]:
            return False
    return True


if __name__ == "__main__":
    print("Puedes pasar." if revisar(input("Pase: ")) else "Ese pase no sirve.")
`;
  return {
    key: 'jumps',
    name: 'Saltos y banderas',
    category: 'Ingeniería inversa',
    difficulty: 'medium',
    points: 350,
    description:
      'El programa revisa el pase letra por letra y se detiene en el primer fallo. Sigue sus cuentas hasta dar con el pase completo: es la respuesta.',
    hints: [
      {
        content:
          '`estado` no depende de lo que escribes: puedes calcular todos sus valores antes de empezar.',
        cost: 35,
      },
      { content: 'Si `a ^ b == c`, entonces `a == c ^ b`.', cost: 35 },
    ],
    topics: ['Lectura de código', 'Programación'],
    solution: `\`estado\` no depende de lo que se escribe: se pueden repetir las mismas cuentas y deshacer el XOR de cada número. Estas líneas van después de \`DATOS\`:

\`\`\`python
estado, pase = ${start}, ""
for i, dato in enumerate(DATOS):
    estado = (estado * 31 + i * ${step}) % 251
    pase += chr(dato ^ estado)
print(pase)
\`\`\``,
    answer: exact(answer),
    files: [{ name: 'saltos.py', content: text(program) }],
    requires: ['visible-password'],
  };
}

function coordinates(): PackChallenge {
  return {
    key: 'coordinates',
    name: 'Coordenadas sin nombre',
    category: 'OSINT',
    difficulty: 'easy',
    points: 100,
    description:
      'En la última página de una libreta de viaje solo hay esto:\n\n```\n19°35′ S, 65°45′ O\n```\n\n¿Qué ciudad es? Escribe solo su nombre.',
    hints: [{ content: 'Cualquier mapa en línea acepta coordenadas. La `O` es de oeste.', cost: 0 }],
    topics: ['Búsqueda de información'],
    solution:
      'Es **Potosí**, en Bolivia. En un mapa en línea se puede buscar tal cual o en decimales: `-19.58, -65.75`.',
    answer: { kind: 'exact', value: 'Potosí', tolerant: true },
  };
}

function reservedNames(): PackChallenge {
  return {
    key: 'reserved-names',
    name: 'El nombre que nadie puede comprar',
    category: 'OSINT',
    difficulty: 'medium',
    points: 150,
    description:
      'Los manuales de internet usan `example.com` en sus ejemplos y nadie puede registrarlo. Lo reservó un documento técnico publicado en junio de 1999.\n\n¿Qué número de RFC es?',
    hints: [{ content: 'Los RFC son públicos. El buscador oficial está en `rfc-editor.org`.', cost: 0 }],
    topics: ['Búsqueda de información'],
    solution:
      'Es el [RFC 2606](https://www.rfc-editor.org/rfc/rfc2606), «Reserved Top Level DNS Names». Aparece al buscar `example.com` en `rfc-editor.org`.',
    answer: { kind: 'pattern', value: '(rfc[ -]?)?2606', tolerant: true },
  };
}

function power(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let factor = base % modulus;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
  }
  return result;
}
