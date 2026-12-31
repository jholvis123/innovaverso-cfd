import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { html } from 'hono/html';
import { type CreateSite, page, styles } from '../site.js';

const names = [
  'Rosa Quispe',
  'Iván Mamani',
  'Lucía Rojas',
  'Tomás Flores',
  'Elena Vargas',
  'Hugo Choque',
  'Marta Suárez',
];
const account = { user: 'socio', password: 'faro-2024', name: 'Socio de prueba' };
const [first, last] = [1001, 1042];

/** Comprueba que haya una sesión, pero no de quién es cada recibo. */
export const otherAccounts: CreateSite = (options) => {
  const seed = createHash('sha256').update(options.answer).digest();
  const session = seed.toString('hex');
  const management = first + 6 + (seed[0]! % 24);
  const own = [last - 3, last];

  const receipt = (number: number) => {
    if (number < first || number > last) return null;
    if (own.includes(number)) return { name: account.name, concept: 'Cuota mensual', amount: 45 };
    if (number === management)
      return { name: 'Gerencia', concept: `Caja fuerte: ${options.answer}`, amount: 0 };
    const byte = seed[number % seed.length]!;
    return {
      name: names[(number + byte) % names.length]!,
      concept: 'Cuota mensual',
      amount: 30 + (byte % 12) * 5,
    };
  };
  const login = (problem?: string) =>
    page(
      options,
      options.config.siteName,
      html`<p>${options.config.intro}</p>
<p class="aviso">Cuenta de prueba: usuario <b>${account.user}</b>, contraseña <b>${account.password}</b>.</p>
${problem ? html`<p>${problem}</p>` : ''}
<form method="post" action="/entrar">
<label>Usuario <input name="usuario" autocomplete="off"></label>
<label>Contraseña <input name="clave" type="password" autocomplete="off"></label>
<button>Entrar</button>
</form>`,
    );

  const site = new Hono();
  site.use('/recibos/*', async (c, next) => {
    if (getCookie(c, 'sesion') !== session) return c.redirect('/', 303);
    await next();
  });
  return site
    .get('/', (c) => c.html(login()))
    .get('/estilos.css', (c) =>
      c.body(styles({ hue: 24 }), 200, { 'Content-Type': 'text/css; charset=utf-8' }),
    )
    .post('/entrar', async (c) => {
      const { usuario, clave } = await c.req.parseBody();
      if (usuario !== account.user || clave !== account.password)
        return c.html(login('El usuario o la contraseña no coinciden.'), 401);
      setCookie(c, 'sesion', session, { path: '/', httpOnly: true, sameSite: 'Lax' });
      return c.redirect('/recibos', 303);
    })
    .get('/recibos', (c) =>
      c.html(
        page(
          options,
          'Tus recibos',
          html`<table><thead><tr><th>Número</th><th>Concepto</th><th>Importe</th></tr></thead><tbody>
${own.map((number) => html`<tr><td><a href="/recibos/${number}">${number}</a></td><td>Cuota mensual</td><td>Bs 45</td></tr>`)}
</tbody></table>`,
        ),
      ),
    )
    .get('/recibos/:number{[0-9]{1,6}}', (c) => {
      const number = Number(c.req.param('number'));
      const found = receipt(number);
      if (!found)
        return c.html(
          page(options, 'Ese recibo no existe', html`<p><a href="/recibos">Volver a tus recibos</a></p>`),
          404,
        );
      return c.html(
        page(
          options,
          `Recibo ${number}`,
          html`<table><tbody>
<tr><th>A nombre de</th><td>${found.name}</td></tr>
<tr><th>Concepto</th><td>${found.concept}</td></tr>
<tr><th>Importe</th><td>Bs ${found.amount}</td></tr>
</tbody></table>
<p><a href="/recibos">Volver a tus recibos</a></p>`,
        ),
      );
    });
};
