import { z } from 'zod';
import type { Difficulty } from './challenges.js';
import { lineSchema, textSchema } from './common.js';

export const WEB_TEMPLATE_IDS = [
  'visible-code',
  'cookies',
  'sql-injection',
  'other-accounts',
  'weak-token',
] as const;
export type WebTemplateId = (typeof WEB_TEMPLATE_IDS)[number];

/** Lo único que escribe quien crea el reto: el nombre del sitio y su historia. */
export const webTemplateConfigSchema = z.object({
  siteName: lineSchema(2, 40),
  intro: textSchema(300),
});
export type WebTemplateConfig = z.output<typeof webTemplateConfigSchema>;

export interface WebTemplate {
  id: WebTemplateId;
  /** El fallo que se practica. */
  name: string;
  summary: string;
  difficulty: Difficulty;
  points: number;
  config: WebTemplateConfig;
  /** Texto de partida para el enunciado. */
  description: string;
  hints: string[];
  /** Pasos de la solución: solo los ve quien crea retos. */
  solution: string[];
}

export const webTemplates: readonly WebTemplate[] = [
  {
    id: 'visible-code',
    name: 'Código visible',
    summary: 'La página deja un dato importante en un archivo que cualquiera puede abrir.',
    difficulty: 'easy',
    points: 100,
    config: { siteName: 'Librería Aurora', intro: 'Muy pronto abriremos nuestra tienda en línea.' },
    description:
      'La página está casi vacía, pero alguien olvidó limpiar lo que hay detrás. Encuentra lo que dejaron.',
    hints: [
      'El navegador puede mostrar el código de cualquier página.',
      'El código menciona otro archivo. Ábrelo.',
    ],
    solution: [
      'Abre el código de la página (Ctrl + U).',
      'Un comentario menciona el archivo de estilos, y allí se nombra `/notas-del-equipo.txt`.',
      'Abre esa dirección: contiene la respuesta.',
    ],
  },
  {
    id: 'cookies',
    name: 'Cookies que se pueden cambiar',
    summary: 'El sitio guarda en el navegador si eres administrador, y se fía de ese dato.',
    difficulty: 'easy',
    points: 100,
    config: { siteName: 'Club de lectura', intro: 'Entra como invitado y mira las novedades.' },
    description: 'La web recuerda más de lo que debería. Mira qué guarda en tu navegador.',
    hints: [
      'Busca las cookies en las herramientas del navegador (F12).',
      'El valor está en Base64. ¿Qué dice al descifrarlo?',
    ],
    solution: [
      'Entra como invitado y abre las cookies del navegador.',
      'La cookie `sesion` es un texto en Base64: `{"usuario":"invitado","admin":false}`.',
      'Cambia `false` por `true`, vuelve a codificarlo en Base64 y recarga `/panel`.',
    ],
  },
  {
    id: 'sql-injection',
    name: 'Inyección SQL',
    summary: 'El formulario de acceso pega lo que escribes dentro de la consulta a la base de datos.',
    difficulty: 'medium',
    points: 200,
    config: { siteName: 'Intranet escolar', intro: 'Acceso para el personal autorizado.' },
    description: 'El formulario de acceso confía demasiado en lo que escribes. Entra con la cuenta `admin`.',
    hints: [
      'Prueba a escribir una comilla simple en el usuario.',
      'En SQL, lo que va después de `--` se ignora.',
    ],
    solution: [
      "Escribe `admin'--` como usuario y cualquier contraseña.",
      'La consulta deja de comprobar la contraseña y se abre el panel de `admin`, con la respuesta.',
    ],
  },
  {
    id: 'other-accounts',
    name: 'Datos de otra cuenta',
    summary: 'El sitio muestra cualquier recibo a quien cambie el número de la dirección.',
    difficulty: 'medium',
    points: 250,
    config: { siteName: 'Cooperativa El Faro', intro: 'Consulta tus recibos cuando quieras.' },
    description:
      'Cada persona debería ver solo sus recibos. Comprueba si es verdad: el de la gerencia guarda algo.',
    hints: [
      'Mira la dirección cuando abres uno de tus recibos.',
      'Los recibos van numerados. ¿Qué pasa con los anteriores?',
    ],
    solution: [
      'Entra con la cuenta de prueba que muestra la página y abre un recibo: la dirección termina en su número.',
      'Prueba con números menores. El de la cuenta «Gerencia» contiene la respuesta.',
    ],
  },
  {
    id: 'weak-token',
    name: 'Token con clave débil',
    summary:
      'El pase de entrada va firmado, pero con una clave que aparece en cualquier lista de contraseñas.',
    difficulty: 'hard',
    points: 400,
    config: { siteName: 'Laboratorio 7', intro: 'Pide tu pase de visita para entrar.' },
    description:
      'El laboratorio entrega un pase firmado a cada visita. Consigue uno con el rol `direccion` y entra en la sala reservada.',
    hints: [
      'El pase es un JWT: tiene tres partes separadas por puntos.',
      'La firma usa HS256 con una clave muy común.',
    ],
    solution: [
      'Pide un pase y copia el JWT que entrega la página.',
      'Descubre la clave con una lista de contraseñas comunes, por ejemplo con `hashcat -m 16500`. Es una de las diez más usadas.',
      'Firma un pase nuevo con `"rol":"direccion"` y envíalo en `/sala`.',
    ],
  },
];

export const findWebTemplate = (id: WebTemplateId): WebTemplate =>
  webTemplates.find((template) => template.id === id)!;

/** Los pasos de la solución como texto: una lista numerada en Markdown. */
export const webTemplateSolution = (id: WebTemplateId): string =>
  findWebTemplate(id)
    .solution.map((step, index) => `${index + 1}. ${step}`)
    .join('\n');
