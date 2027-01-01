import { createHash } from 'node:crypto';
import { readSite, zip } from '@innovaverso/sites';
import { afterAll, describe, expect, it } from 'vitest';
import { exampleSite } from '../../api/dist/sites/example.js';
import { createChallengesApp } from '../dist/app.js';
import { stopPhp } from '../dist/own/php.js';

const secret = 's'.repeat(40);
const domain = 'retos.test';
const app = createChallengesApp({ domain, secret });
afterAll(() => stopPhp());

const control = (path: string, method: string, body?: BodyInit) =>
  app.request(`http://127.0.0.1/_control/${path}`, {
    method,
    headers: { host: '127.0.0.1', authorization: `Bearer ${secret}` },
    ...(body !== undefined && { body }),
  });

let count = 0;
const newId = () =>
  `${'abcdefghijklmnopqrstuvwxyz'[count++ % 26]}`.repeat(25) +
  'abcdefghijklmnopqrstuvwxyz'[Math.floor(count / 26)];

type Files = Record<string, string | Uint8Array>;

/** Sube una página, abre una copia y devuelve un navegador sencillo, con cookies, para visitarla. */
async function open(files: Files, answer = 'flag{respuestadeprueba234}', service = app) {
  const file = new Uint8Array(zip(Object.entries(files)));
  const site = createHash('sha256').update(file).digest('hex');
  const ask = (path: string, body: BodyInit) =>
    service.request(`http://127.0.0.1/_control/${path}`, {
      method: 'PUT',
      headers: { host: '127.0.0.1', authorization: `Bearer ${secret}` },
      body,
    });
  const id = newId();
  const openCopy = () => ask(`copies/${id}`, JSON.stringify({ site, answer }));
  if ((await openCopy()).status === 409) expect((await ask(`sites/${site}`, file)).status).toBe(200);
  expect((await openCopy()).status).toBe(200);
  let cookie = '';
  const host = `${id}.${domain}`;
  const send = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers({ host, cookie });
    for (const [name, value] of new Headers(init.headers)) headers.set(name, value);
    const response = await service.request(`http://${host}${path}`, { ...init, headers });
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response;
  };
  return {
    id,
    send,
    openCopy,
    get: async (path = '/') => (await send(path)).text(),
    post: async (path: string, form: Record<string, string>) =>
      (await send(path, { method: 'POST', body: new URLSearchParams(form) })).text(),
  };
}

const php = (code: string): Files => ({ 'index.php': `<?php ${code}` });

describe('páginas sin PHP', () => {
  it('entrega cada archivo con su tipo y la respuesta de cada equipo', async () => {
    const files = {
      'index.html': '<link rel="stylesheet" href="css/a.css"><!-- {{respuesta}} -->',
      'css/a.css': 'body{}',
      'datos.bak': 'notas',
      'foto.bin': Buffer.from([1, 0, 2]),
      'vacia/': '',
      '.htaccess': 'Deny from all',
    };
    const [one, two] = [await open(files, 'flag{uno}'), await open(files, 'flag{dos}')];
    expect(await one.get()).toContain('flag{uno}');
    expect(await two.get('/index.html')).toContain('flag{dos}');
    const type = async (path: string) => {
      const response = await one.send(path);
      return [response.status, response.headers.get('content-type') ?? response.headers.get('location')];
    };
    expect(await type('/css/a.css')).toEqual([200, 'text/css; charset=utf-8']);
    expect(await type('/datos.bak')).toEqual([200, 'text/plain; charset=utf-8']);
    expect(await type('/foto.bin')).toEqual([200, 'application/octet-stream']);
    expect(await type('/css?a=1')).toEqual([301, '/css/?a=1']);
    expect((await type('/css/'))[0]).toBe(403);
    expect((await type('/.htaccess'))[0]).toBe(403);
    for (const path of ['/nada', '/../index.php', '/%2e%2e/a', '/%', '/css/a.css/b'])
      expect((await type(path))[0], path).toBe(404);
    expect((await one.send('/', { method: 'POST' })).status).toBe(405);
  });

  it('lleva sus propias reglas de seguridad', async () => {
    const { headers } = await (await open({ 'index.html': 'a' })).send('/');
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('content-security-policy')).toContain("connect-src 'self'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('páginas con PHP', () => {
  it('recuerda sesiones, base de datos y archivos, sin mezclar equipos', async () => {
    const files = php(`session_start(); $_SESSION['n'] = ($_SESSION['n'] ?? 0) + 1;
      $db = new PDO('sqlite:datos.db'); $db->exec('create table if not exists v (x)');
      $db->prepare('insert into v values (?)')->execute([$_POST['x'] ?? 'nada']);
      echo json_encode([$_SESSION['n'], $db->query('select group_concat(x) from v')->fetchColumn(), '{{respuesta}}']);`);
    const [one, two] = [await open(files, 'flag{uno}'), await open(files, 'flag{dos}')];
    expect(JSON.parse(await one.get())).toEqual([1, 'nada', 'flag{uno}']);
    expect(JSON.parse(await two.post('/', { x: 'señal' }))).toEqual([1, 'señal', 'flag{dos}']);
    expect(JSON.parse(await one.post('/', { x: 'b' }))).toEqual([2, 'nada,b', 'flag{uno}']);
    // Volver a abrir el reto la deja como estaba; reiniciarla, no.
    expect((await one.openCopy()).status).toBe(200);
    expect(JSON.parse(await one.get())).toEqual([3, 'nada,b,nada', 'flag{uno}']);
    expect((await control(`copies/${one.id}`, 'DELETE')).status).toBe(200);
    expect((await one.send('/')).status).toBe(404);
    await one.openCopy();
    expect(JSON.parse(await one.get())).toEqual([1, 'nada', 'flag{uno}']);
    expect(JSON.parse(await two.get())).toEqual([2, 'señal,nada', 'flag{dos}']);
  });

  it('conserva el estado aunque su motor se apague', async () => {
    const site = await open(php(`file_put_contents('n', (int) @file_get_contents('n') + 1); readfile('n');`));
    expect(await site.get()).toBe('1');
    stopPhp();
    expect(await site.get()).toBe('2');
    for (let other = 0; other < 8; other++) await (await open(php('echo 1;'))).get();
    expect(await site.get()).toBe('3');
  });

  it('se comporta como un servidor normal', async () => {
    const site = await open({
      'public/index.php': `<?php header('X-Uno: sí'); http_response_code(418); echo json_encode([
        $_GET, $_SERVER['REQUEST_METHOD'], $_SERVER['PATH_INFO'] ?? '', $_SERVER['HTTP_X_PRUEBA'] ?? '',
        $_SERVER['REMOTE_ADDR'], isset($_SERVER['HTTPS']), file_get_contents('../privado/clave.txt')]);`,
      'public/entrar.php': `<?php setcookie('a', 'b', ['domain' => '.${domain}', 'path' => '/']); header('Location: /listo.html');`,
      'public/subir.php': `<?php move_uploaded_file($_FILES['f']['tmp_name'], 'fotos/' . $_FILES['f']['name']); echo 'ok';`,
      'public/falla.php': '<?php nada();',
      'public/fotos/': '',
      'privado/clave.txt': '{{respuesta}}',
    });
    const response = await site.send('/index.php/a/b?x=1', {
      headers: { 'x-prueba': Buffer.from('ñ').toString('latin1') },
    });
    expect(response.status).toBe(418);
    expect(response.headers.get('x-uno')).toBe(Buffer.from('sí').toString('latin1'));
    expect(response.headers.get('x-powered-by')).toBeNull();
    expect(await response.json()).toEqual([
      { x: '1' },
      'GET',
      '/a/b',
      'ñ',
      '203.0.113.7',
      false,
      'flag{respuestadeprueba234}',
    ]);
    expect((await site.send('/privado/clave.txt')).status).toBe(404);
    const redirect = await site.send('/entrar.php');
    expect([redirect.status, redirect.headers.get('location')]).toEqual([302, '/listo.html']);
    expect(redirect.headers.get('set-cookie')).not.toMatch(/domain/i);
    // Un archivo que sube el participante existe desde ese momento, y si es PHP, se ejecuta.
    const form = new FormData();
    form.append('f', new File(['<?php echo strrev("dentro");'], 'shell.php'));
    expect(await (await site.send('/subir.php', { method: 'POST', body: form })).text()).toBe('ok');
    expect(await site.get('/fotos/shell.php')).toBe('ortned');
    expect(await site.get('/falla.php')).toContain('undefined function nada()');
    expect((await site.send('/index.php', { method: 'POST', body: 'a'.repeat(4_000_000) })).status).toBe(413);
  });

  it('la página de ejemplo se resuelve como dice su LEEME', async () => {
    const files = Object.fromEntries(readSite(exampleSite()).files);
    const site = await open(files, 'flag{ejemplo}');
    expect(await site.get()).toContain('El faro dormido');
    expect(await site.get()).not.toContain('flag{');
    expect(await site.get("/?titulo='")).toContain('La consulta falló');
    const solution = /en el buscador\n\s+(.+)\n/.exec(Buffer.from(files['LEEME.txt']!).toString())![1]!;
    expect(await site.get(`/?titulo=${encodeURIComponent(solution)}`)).toContain('flag{ejemplo}');
    expect((await site.send('/LEEME.txt')).status).toBe(404);
  });

  it('oculta a la página la dirección de quien visita, no lo que esa persona escriba', async () => {
    const files = php(
      `echo $_SERVER['HTTP_X_FORWARDED_FOR'] ?? 'nada', '|', $_SERVER['HTTP_X_REAL_IP'] ?? 'nada', '|', $_SERVER['HTTPS'] ?? 'nada';`,
    );
    const direct = await open(files);
    const ask = async (site: typeof direct, forwarded: string) =>
      (await site.send('/', { headers: { 'x-forwarded-for': forwarded, 'x-real-ip': '9.9.9.9' } })).text();
    expect(await ask(direct, '127.0.0.1')).toBe('127.0.0.1|9.9.9.9|nada');
    const network = { https: true, proxyHops: 1 };
    const behind = await open(files, 'a', createChallengesApp({ domain, secret, network }));
    expect(await ask(behind, '127.0.0.1, 9.9.9.9')).toBe('127.0.0.1|nada|on');
    expect(await ask(behind, '9.9.9.9')).toBe('nada|nada|on');
  });
});

// A la vez: los que no terminan ocupan su programa hasta que se les corta.
describe.concurrent('ataques desde una página', { timeout: 30_000 }, () => {
  it('corta lo que no termina, y los demás siguen', async ({ expect }) => {
    const other = await open(php(`echo 'sigo';`));
    const endless = await open(php(`if (isset($_GET['sin'])) while (true); echo 'bien';`));
    expect((await endless.send('/?sin=1')).status).toBe(504);
    expect((await endless.send('/')).status).toBe(503);
    expect(await other.get()).toBe('sigo');
  });

  it.each([
    ['memoria', `$a = ''; while (true) $a .= str_repeat('x', 1000000);`, 200, 'Allowed memory size'],
    ['recursión', `function f($n) { return f($n + 1) + 1; } f(0);`, 200, 'Allowed memory size'],
    ['salida', `while (true) echo str_repeat('x', 100000);`, 200, 'xxx'],
    [
      'un archivo enorme',
      `$f = fopen('a', 'w'); echo ftruncate($f, 2e9) ? 'cabe' : 'no cabe';`,
      200,
      'no cabe',
    ],
    [
      'escribir sin fin',
      `while (file_put_contents('a', str_repeat('x', 1e6), FILE_APPEND)); echo 'lleno';`,
      507,
      'espacio',
    ],
    [
      'guardar demasiado',
      `for ($i = 0; $i < 9; $i++) file_put_contents("f$i", random_bytes(1e6));`,
      507,
      'espacio',
    ],
    ['archivos sin fin', `for ($i = 0; ; $i++) touch("f$i");`, 504, 'demasiado'],
  ] as const)('%s: no pasa de su copia', async (_, code, status, text) => {
    const response = await (await open(php(code))).send('/');
    const page = await response.text();
    expect(page.slice(0, 2000)).toContain(text);
    expect([response.status, page.length < 17e6]).toEqual([status, true]);
  });

  it('lo que escribe en el registro de errores no llega al nuestro', async ({ expect }) => {
    const site = await open(
      php(`error_log(str_repeat('x', 100)); fwrite(fopen('php://stderr', 'w'), 'yyy'); echo 1;`),
    );
    expect(await site.get()).toBe('1');
  });

  it('no hay red, órdenes ni archivos del equipo', async ({ expect }) => {
    const site = await open(
      php(`
      ini_set('allow_url_fopen', '1');
      $c = curl_init('http://127.0.0.1:1'); curl_setopt($c, CURLOPT_RETURNTRANSFER, true);
      $try = fn($f) => (function () use ($f) { try { return @$f(); } catch (Throwable $e) { return 'error'; } })();
      echo json_encode([
        'orden' => array_map(fn($f) => function_exists($f), ['exec', 'system', 'shell_exec', 'popen', 'mail', 'dl', 'curl_exec', 'fsockopen', 'post_message_to_js']),
        'url' => $try(fn() => file_get_contents('http://127.0.0.1:1')),
        'disco' => array_map(fn($p) => file_exists($p), ['C:/Windows', '/mnt', '/e', '/home/web_user/.ssh', '/proc/self/environ', '../../../../package.json']),
        'raiz' => array_values(array_diff(scandir('/'), ['.', '..'])),
        'claves' => array_filter(array_keys(getenv()), fn($n) => preg_match('/SECRET|DATABASE|AUTH|WINDIR|USERNAME/i', $n)),
      ]);`),
    );
    const seen = JSON.parse(await site.get());
    expect(new Set(seen.orden)).toEqual(new Set([false]));
    expect(['error', false]).toContain(seen.url);
    expect(new Set(seen.disco)).toEqual(new Set([false]));
    expect(seen.raiz).toEqual(expect.arrayContaining(['sitio', 'sesiones', 'tmp']));
    expect(seen.claves).toEqual([]);
  });

  it('un enlace a su propia carpeta no lo atasca', async ({ expect }) => {
    const site = await open(
      php(`@symlink('/sitio', '/sitio/yo'); mkdir('a'); rmdir('a'); unlink('index.php'); echo 1;`),
    );
    expect(await site.get()).toBe('1');
    expect((await site.send('/')).status).toBe(404);
  });

  it('el control exige la página exacta que se le anuncia', async ({ expect }) => {
    const file = new Uint8Array(zip([['index.html', 'a']]));
    const hash = createHash('sha256').update(file).digest('hex');
    expect((await control(`sites/${'0'.repeat(64)}`, 'PUT', file)).status).toBe(400);
    expect((await control(`sites/${hash}`, 'PUT', 'no es un zip')).status).toBe(400);
    const copy = JSON.stringify({ site: 'f'.repeat(64), answer: '' });
    expect((await control(`copies/${newId()}`, 'PUT', copy)).status).toBe(409);
  });
});
