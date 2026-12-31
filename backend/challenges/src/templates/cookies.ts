import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { html } from 'hono/html';
import { z } from 'zod';
import { type CreateSite, page, styles } from '../site.js';

const sessionSchema = z.object({ usuario: z.string().max(80), admin: z.boolean() });

function readSession(cookie: string | undefined) {
  try {
    return sessionSchema.parse(JSON.parse(Buffer.from(cookie ?? '', 'base64').toString('utf8')));
  } catch {
    return null;
  }
}

/** Guarda en una cookie si la persona es administradora, y se fía de lo que vuelva. */
export const cookies: CreateSite = (options) =>
  new Hono()
    .get('/', (c) =>
      c.html(
        page(
          options,
          options.config.siteName,
          html`<p>${options.config.intro}</p>
<form method="post" action="/entrar"><button>Entrar como invitado</button></form>`,
        ),
      ),
    )
    .get('/estilos.css', (c) =>
      c.body(styles({ hue: 172 }), 200, { 'Content-Type': 'text/css; charset=utf-8' }),
    )
    .post('/entrar', (c) => {
      const session = JSON.stringify({ usuario: 'invitado', admin: false });
      setCookie(c, 'sesion', Buffer.from(session).toString('base64'), { path: '/', sameSite: 'Lax' });
      return c.redirect('/panel', 303);
    })
    .get('/panel', (c) => {
      const cookie = getCookie(c, 'sesion');
      if (!cookie) return c.redirect('/', 303);
      const session = readSession(cookie);
      if (!session)
        return c.html(
          page(
            options,
            'No entendemos tu sesión',
            html`<p>El dato guardado en tu navegador está dañado.</p><p><a href="/">Volver a entrar</a></p>`,
          ),
          400,
        );
      return c.html(
        page(
          options,
          `Hola, ${session.usuario}`,
          session.admin
            ? html`<p>Entraste como administrador. Esta es la nota fijada:</p><p class="dato">${options.answer}</p>`
            : html`<p>Este mes leemos cuentos de terror.</p>
<p class="aviso">Hay una nota fijada, pero solo la ve quien administra el club.</p>`,
        ),
      );
    });
