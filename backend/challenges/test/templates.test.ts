import { createHmac } from 'node:crypto';
import { WEB_TEMPLATE_IDS, type WebTemplateId, webTemplates } from '@innovaverso/contracts';
import { afterAll, describe, expect, it } from 'vitest';
import { createChallengesApp } from '../dist/app.js';
import { Copies } from '../dist/copies.js';
import { stopQueries } from '../dist/sql/sandbox.js';

const secret = 's'.repeat(40);
const domain = 'retos.test';
const answer = 'flag{respuestadeprueba234}';
const app = createChallengesApp({ domain, secret });
afterAll(() => stopQueries());

let count = 0;
const newId = () => 'abcdefghijklmnopqrstuvwxyz'[count++]!.repeat(26);
const control = (id: string, body: unknown, key = secret) =>
  app.request(`http://127.0.0.1/_control/copies/${id}`, {
    method: 'PUT',
    headers: { host: '127.0.0.1', authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const configOf = (template: WebTemplateId) => webTemplates.find((item) => item.id === template)!.config;

/** Abre una copia y devuelve un navegador sencillo, con cookies, para ese sitio. */
async function open(template: WebTemplateId, config = configOf(template)) {
  const id = newId();
  expect((await control(id, { template, config, answer })).status).toBe(200);
  let cookie = '';
  const visit = async (path: string, form?: Record<string, string>) => {
    const host = `${id}.${domain}`;
    const response = await app.request(`http://${host}${path}`, {
      headers: { host, cookie, ...(form && { 'content-type': 'application/x-www-form-urlencoded' }) },
      ...(form && { method: 'POST', body: new URLSearchParams(form).toString() }),
    });
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: response.status, text: await response.text(), to: response.headers.get('location') };
  };
  return {
    visit,
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
  };
}

describe('las plantillas se resuelven como dice el catálogo', () => {
  it('Código visible', async () => {
    const site = await open('visible-code');
    const home = (await site.visit('/')).text;
    expect(home).not.toContain(answer);
    expect(/<!--.*estilos\.css.*-->/.test(home)).toBe(true);
    const path = /(\/[\w-]+\.txt)/.exec((await site.visit('/estilos.css')).text)![1]!;
    expect(path).toBe('/notas-del-equipo.txt');
    expect((await site.visit(path)).text).toContain(answer);
  });

  it('Cookies que se pueden cambiar', async () => {
    const site = await open('cookies');
    expect(await site.visit('/entrar', {})).toMatchObject({ status: 303, to: '/panel' });
    expect((await site.visit('/panel')).text).not.toContain(answer);
    const [name, value] = decodeURIComponent(site.cookie).split(/=(.*)/s);
    const text = Buffer.from(value!, 'base64').toString();
    expect([name, text]).toEqual(['sesion', '{"usuario":"invitado","admin":false}']);
    site.cookie = `sesion=${Buffer.from(text.replace('false', 'true')).toString('base64')}`;
    expect((await site.visit('/panel')).text).toContain(answer);
    site.cookie = 'sesion=%%%';
    expect((await site.visit('/panel')).status).toBe(400);
  });

  it('Inyección SQL', async () => {
    const site = await open('sql-injection');
    expect(await site.visit('/', { usuario: 'admin', clave: 'x' })).toMatchObject({ status: 401 });
    expect((await site.visit('/', { usuario: "'", clave: 'x' })).text).toContain(
      'Error de la base de datos:',
    );
    // Entrar a ciegas abre otra cuenta: hay que elegir la de `admin`.
    const blind = (await site.visit('/', { usuario: "' or 1=1 --", clave: 'x' })).text;
    expect(blind).toContain('secretaria');
    expect(blind).not.toContain(answer);
    const solved = await site.visit('/', { usuario: "admin'--", clave: 'x' });
    expect(solved).toMatchObject({ status: 200 });
    expect(solved.text).toContain(answer);
  });

  it('Datos de otra cuenta', async () => {
    const site = await open('other-accounts');
    expect((await site.visit('/recibos/1010')).to).toBe('/');
    const [, user, password] = /usuario <b>(.+?)<\/b>, contraseña <b>(.+?)<\/b>/.exec(
      (await site.visit('/')).text,
    )!;
    expect(await site.visit('/entrar', { usuario: user!, clave: password! })).toMatchObject({
      to: '/recibos',
    });
    const own = Number(/\/recibos\/(\d+)/.exec((await site.visit('/recibos')).text)![1]);
    const found: number[] = [];
    for (let number = own; number > own - 60; number--) {
      const { text } = await site.visit(`/recibos/${number}`);
      if (text.includes(answer)) {
        expect(text).toContain('Gerencia');
        found.push(number);
      }
    }
    expect(found).toHaveLength(1);
  });

  it('Token con clave débil', async () => {
    const site = await open('weak-token');
    const token = /eyJ[\w-]+\.[\w-]+\.[\w-]+/.exec((await site.visit('/pase', { nombre: 'Ana' })).text)![0];
    const [header, payload, signature] = token.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toMatchObject({ alg: 'HS256' });
    expect((await site.visit('/sala', { pase: token })).status).toBe(403);
    const signWith = (key: string, data: string) =>
      createHmac('sha256', key).update(data).digest('base64url');
    const list = [
      '123456',
      'password',
      '12345678',
      'qwerty',
      '123456789',
      '12345',
      '1234',
      '111111',
      '1234567',
      'dragon',
    ];
    const key = list.find((word) => signWith(word, `${header}.${payload}`) === signature)!;
    expect(key).toBeTruthy();
    const forged = `${header}.${Buffer.from(JSON.stringify({ nombre: 'Ana', rol: 'direccion' })).toString('base64url')}`;
    expect((await site.visit('/sala', { pase: `${forged}.${signWith('otra', forged)}` })).status).toBe(401);
    // El truco de «sin firma» no vale: hay que descubrir la clave.
    const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    expect((await site.visit('/sala', { pase: `${none}.${forged.split('.')[1]}.` })).status).toBe(401);
    expect((await site.visit('/sala', { pase: `${forged}.${signWith(key, forged)}` })).text).toContain(
      answer,
    );
  });

  it('todas escapan el nombre y la historia que escribe quien crea el reto', async () => {
    for (const template of WEB_TEMPLATE_IDS) {
      const site = await open(template, { siteName: '<script>x</script>', intro: '<img src=x onerror=x>' });
      const { text } = await site.visit('/');
      expect(text, template).not.toMatch(/<script>|<img/);
      expect(text, template).toContain('&lt;script&gt;');
    }
  });
});

describe('ataques contra el propio servicio', () => {
  it('corta una consulta sin fin o que pide demasiada memoria, y sigue atendiendo', async () => {
    const [attacker, other] = [await open('sql-injection'), await open('sql-injection')];
    const endless =
      "' or (with recursive n(x) as (select 1 union all select x+1 from n) select count(*) from n) --";
    const start = performance.now();
    const attack = attacker.visit('/', { usuario: endless, clave: '' });
    expect((await attacker.visit('/', { usuario: 'x', clave: '' })).status).toBe(429);
    expect((await other.visit('/', { usuario: "admin'--", clave: '' })).text).toContain(answer);
    expect((await attack).text).toContain('la consulta tardó demasiado');
    expect(performance.now() - start).toBeLessThan(4000);
    const memory = await attacker.visit('/', {
      usuario: "' union select hex(randomblob(400000000)), 1 --",
      clave: '',
    });
    expect(memory.text).toMatch(
      /Error de la base de datos: (out of memory|string or blob too big|la consulta)/,
    );
    expect((await attacker.visit('/', { usuario: "admin'--", clave: '' })).text).toContain(answer);
  });

  it('una consulta no puede leer archivos ni ejecutar una segunda orden', async () => {
    const site = await open('sql-injection');
    const attempt = async (usuario: string) => (await site.visit('/', { usuario, clave: '' })).text;
    expect(await attempt("' union select readfile('/etc/passwd'), 1 --")).toContain('no such function');
    await attempt("x'; attach database 'robo.db' as robo; --");
    await attempt("x'; drop table usuarios; --");
    expect(await attempt("admin'--")).toContain(answer);
  });

  it('el control exige la clave y no existe en la dirección de una copia', async () => {
    const id = newId();
    const spec = { template: 'cookies', config: configOf('cookies'), answer };
    expect((await control(id, spec, 'otra clave')).status).toBe(403);
    expect((await control(id, { ...spec, template: 'otra' })).status).toBe(400);
    const host = `${id}.${domain}`;
    const inside = await app.request(`http://${host}/_control/copies/${id}`, {
      method: 'PUT',
      headers: { host, authorization: `Bearer ${secret}` },
      body: JSON.stringify(spec),
    });
    expect(inside.status).toBe(404);
    expect(await inside.text()).toContain('Esta copia está cerrada');
  });
});

describe('copias', () => {
  const data = { answer };
  const create = () => ({ fetch: () => new Response() });

  it('se cierran al quedar olvidadas o al llegar al máximo, empezando por la más antigua', () => {
    let now = 0;
    const copies = new Copies(3, 100, () => now);
    for (const id of ['a', 'b', 'c']) copies.open(id, data, create);
    now = 50;
    expect(copies.find('a')).not.toBeNull();
    copies.open('d', data, create);
    expect([copies.find('a'), copies.find('b'), copies.find('d')].map(Boolean)).toEqual([true, false, true]);
    now = 200;
    expect(copies.find('a')).toBeNull();
    copies.open('e', data, create);
    expect(copies.size).toBe(1);
  });

  it('volver a abrir la misma copia conserva el sitio; con otros datos o al cerrarla, lo cambia', () => {
    const copies = new Copies();
    copies.open('a', data, create);
    const site = copies.find('a');
    copies.open('a', data, create);
    expect(copies.find('a')).toBe(site);
    copies.open('a', { answer: 'flag{otra}' }, create);
    const other = copies.find('a');
    expect(other).not.toBe(site);
    copies.close('a');
    expect(copies.find('a')).toBeNull();
    copies.open('a', { answer: 'flag{otra}' }, create);
    expect(copies.find('a')).not.toBe(other);
  });

  it('las que más guardan no llenan la memoria', () => {
    const copies = new Copies();
    const heavy = () => ({ ...create(), weight: 200 * 1024 * 1024 });
    for (const id of ['a', 'b', 'c']) copies.open(id, data, heavy);
    expect([copies.find('a'), copies.find('b'), copies.find('c')].map(Boolean)).toEqual([false, true, true]);
  });
});
