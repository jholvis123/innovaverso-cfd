import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { html } from 'hono/html';
import { sign, verify } from 'hono/jwt';
import { type CreateSite, page, styles } from '../site.js';

/** Las diez contraseñas que encabezan casi todas las listas. */
const commonKeys = [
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

/** Firma los pases con una clave que se adivina en segundos. */
export const weakToken: CreateSite = (options) => {
  const key = commonKeys[createHash('sha256').update(options.answer).digest()[0]! % commonKeys.length]!;
  const room = (problem?: string) =>
    page(
      options,
      'Sala reservada',
      html`<p>Solo entra la dirección. Pega aquí tu pase.</p>
${problem ? html`<p class="aviso">${problem}</p>` : ''}
<form method="post">
<label>Pase <textarea name="pase" maxlength="4000" spellcheck="false"></textarea></label>
<button>Entrar</button>
</form>
<p><a href="/">Pedir un pase de visita</a></p>`,
    );

  return new Hono()
    .get('/', (c) =>
      c.html(
        page(
          options,
          options.config.siteName,
          html`<p>${options.config.intro}</p>
<form method="post" action="/pase">
<label>Tu nombre <input name="nombre" maxlength="60" autocomplete="off" required></label>
<button>Pedir pase</button>
</form>
<p><a href="/sala">Sala reservada</a></p>`,
        ),
      ),
    )
    .get('/estilos.css', (c) =>
      c.body(styles({ hue: 142 }), 200, { 'Content-Type': 'text/css; charset=utf-8' }),
    )
    .post('/pase', async (c) => {
      const { nombre } = await c.req.parseBody();
      const name = String(nombre ?? '').slice(0, 60) || 'Visita';
      const token = await sign({ nombre: name, rol: 'visita' }, key, 'HS256');
      return c.html(
        page(
          options,
          'Tu pase está listo',
          html`<p>Guárdalo: lo pedimos en cada puerta.</p><p class="dato">${token}</p>
<p><a href="/sala">Ir a la sala reservada</a></p>`,
        ),
      );
    })
    .get('/sala', (c) => c.html(room()))
    .post('/sala', async (c) => {
      const { pase } = await c.req.parseBody();
      let pass: Record<string, unknown>;
      try {
        pass = await verify(String(pase ?? '').trim(), key, 'HS256');
      } catch {
        return c.html(room('Ese pase no es nuestro: la firma no coincide.'), 401);
      }
      if (pass.rol !== 'direccion')
        return c.html(room(`Tu pase es de ${pass.rol ?? 'nadie'}. Aquí solo entra «direccion».`), 403);
      return c.html(
        page(
          options,
          'Bienvenida, dirección',
          html`<p>En la pizarra pone:</p><p class="dato">${options.answer}</p>`,
        ),
      );
    });
};
