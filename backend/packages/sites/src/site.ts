import { type Files, SiteProblem, unzip, type ZipLimits } from './zip.js';

const megabyte = 1024 * 1024;
export const siteLimits: ZipLimits = { files: 1000, bytes: 20 * megabyte };

/** Una página lista para servirse. */
export interface Site {
  files: Files;
  /** Carpeta que se ve desde el navegador: `public/` si la página la trae; si no, todo. */
  root: '' | 'public/';
  /** Página de inicio, con su ruta completa. */
  start: string;
}

/** Los mismos nombres que ejecuta un servidor Apache con PHP. */
export const isPhp = (path: string): boolean => /\.ph(ar|p|tml)$/i.test(path);

export const indexNames = ['index.php', 'index.html', 'index.htm'];

/** Abre el archivo que subió la organización: un ZIP o una sola página. */
export function readUpload(name: string, data: Uint8Array): Site {
  const single = /\.(php|html?)$/i.exec(name)?.[1]?.toLowerCase();
  if (!single) return readSite(data);
  if (data.byteLength > siteLimits.bytes) throw new SiteProblem('La página pesa más de 20 MB.');
  return arrange(new Map([[`index.${single}`, new Uint8Array(data)]]));
}

export const readSite = (zip: Uint8Array): Site => arrange(unzip(zip, siteLimits));

/** Lo que añaden Windows y macOS al comprimir. */
const isJunk = (path: string) => /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(path);

function arrange(found: Files): Site {
  let files: Files = new Map();
  for (const [path, content] of found) if (!isJunk(path)) files.set(checkPath(path), content);
  // Casi siempre se comprime la carpeta entera: lo que importa es lo que hay dentro.
  for (let folder = onlyFolder(files); folder; folder = onlyFolder(files)) {
    const inside = [...files].filter(([path]) => path !== folder);
    files = new Map(inside.map(([path, content]) => [path.slice(folder!.length), content]));
  }
  for (const root of ['public/', ''] as const) {
    const start = indexNames.map((name) => root + name).find((path) => files.has(path));
    if (start) return { files, root, start };
  }
  throw new SiteProblem(missingStart(files));
}

/** La única carpeta del primer nivel, si no hay nada más. `public/` se respeta: tiene un sentido propio. */
function onlyFolder(files: Files): string | null {
  const tops = new Set([...files.keys()].map((path) => path.slice(0, path.indexOf('/') + 1)));
  const [top] = tops;
  return tops.size === 1 && top && top !== 'public/' ? top : null;
}

function checkPath(path: string): string {
  const parts = path.replace(/\/$/, '').split('/');
  const wrong =
    path.length > 250 ||
    /[\p{Cc}]/u.test(path) ||
    /^[a-z]:/i.test(path) ||
    parts.some((part) => part === '' || part === '.' || part === '..');
  if (wrong) throw new SiteProblem(`El ZIP trae un archivo con un nombre que no se puede usar: ${path}`);
  return path;
}

/** Proyectos hechos con otra tecnología: se reconocen para decir qué hacer con ellos. */
const otherPlatforms: [name: RegExp, technology: string][] = [
  [/(^|\/)(requirements\.txt|app\.py|manage\.py|main\.py)$/i, 'Python'],
  [/(^|\/)(package\.json|server\.js|app\.js)$/i, 'Node.js'],
  [/\.(jsp|war|jar)$/i, 'Java'],
  [/\.(aspx|cshtml|csproj|dll)$/i, 'ASP.NET'],
  [/(^|\/)(Gemfile|config\.ru)$/i, 'Ruby'],
  [/(^|\/)(Dockerfile|docker-compose\.ya?ml)$/i, 'Docker'],
];
function missingStart(files: Files): string {
  const technology = otherPlatforms.find(([name]) => [...files.keys()].some((path) => name.test(path)))?.[1];
  return technology
    ? `Parece una página hecha con ${technology}. Aquí funcionan HTML y PHP: si la tienes en un servidor, elige «Página en otro servidor».`
    : 'Falta la página de inicio. Pon un archivo index.html o index.php en la carpeta principal.';
}

// La respuesta de cada equipo

const mark = /\{\{\s*respuesta\s*\}\}/gi;
const isText = (content: Uint8Array) => !content.includes(0);
const textOf = (content: Uint8Array) =>
  Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString('latin1');
const hasMark = (content: Uint8Array) => textOf(content).search(mark) >= 0;

/** Archivos donde `{{respuesta}}` se cambia por la respuesta de cada equipo. Nunca en uno binario. */
export function personalFiles(files: Files, answer: string): Files {
  const personal: Files = new Map();
  for (const [path, content] of files)
    if (isText(content) && hasMark(content))
      personal.set(path, new Uint8Array(Buffer.from(textOf(content).replace(mark, answer), 'latin1')));
  return personal;
}

// Revisión

export interface SiteReview {
  /** Cuántos archivos trae, sin contar las carpetas vacías. */
  files: number;
  start: string;
  php: boolean;
  /** Cada equipo recibe una respuesta distinta. */
  personal: boolean;
  /** Cosas que no impiden usar la página, pero que conviene saber. */
  warnings: string[];
}

export function reviewSite({ files, start }: Site): SiteReview {
  const list = [...files].filter(([path]) => !path.endsWith('/'));
  const scripts = list.filter(([path]) => isPhp(path)).map(([, content]) => textOf(content));
  const inBinary = list.filter(([, content]) => !isText(content) && hasMark(content)).map(([path]) => path);
  const warnings = [
    inBinary.length > 0 &&
      `En ${inBinary.slice(0, 3).join(', ')} no se puede poner {{respuesta}}, porque no es un archivo de texto. Escríbela desde PHP.`,
    scripts.some((code) => /\bmysqli\b|\bmysqli_|mysql:|pgsql:/i.test(code)) &&
      'Usa una base de datos MySQL o PostgreSQL, que aquí no funciona. Cámbiala por SQLite o pon la página en otro servidor.',
    scripts.some((code) =>
      /\b(curl_exec|fsockopen|stream_socket_client)\s*\(|file_get_contents\s*\(\s*['"]https?:/i.test(code),
    ) && 'Intenta conectarse con otros sitios desde PHP, y aquí no puede salir a internet.',
    scripts.some((code) =>
      /(?<![\w>:$])(shell_exec|exec|system|passthru|proc_open|popen)\s*\(/i.test(code),
    ) && 'Ejecuta órdenes del sistema, y aquí no hay. Un reto así tiene que ir en otro servidor.',
    list.some(([path]) => /(^|\/)\.htaccess$/i.test(path)) && 'El archivo .htaccess no se usa.',
  ].filter((text) => text !== false);
  return {
    files: list.length,
    start,
    php: scripts.length > 0,
    personal: personalFiles(files, '').size > 0,
    warnings,
  };
}
