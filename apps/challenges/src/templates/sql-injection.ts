import { Hono } from 'hono';
import { html } from 'hono/html';
import { type CreateSite, page, styles } from '../site.js';
import { runQuery } from '../sql/sandbox.js';

const maxLength = 300;

/** Pega lo que se escribe en el formulario dentro de la consulta. */
export const sqlInjection: CreateSite = (options) => {
  const password = Buffer.from(options.answer).toString('hex').slice(0, 24);
  // Una consulta con un `or 1=1` abre la primera cuenta, que no es la de `admin`.
  const accounts = [
    ['secretaria', `s-${password}`, 'Recoger las actas del segundo curso.'],
    ['admin', password, options.answer],
    ['biblioteca', `b-${password}`, 'Pedir más copias de «El Quijote».'],
  ];
  const form = (problem?: string) =>
    page(
      options,
      'Acceso del personal',
      html`<p>${options.config.intro}</p>
${problem ? html`<p class="aviso">${problem}</p>` : ''}
<form method="post">
<label>Usuario <input name="usuario" maxlength="${maxLength}" autocomplete="off" autofocus></label>
<label>Contraseña <input name="clave" type="password" maxlength="${maxLength}" autocomplete="off"></label>
<button>Entrar</button>
</form>`,
    );

  let busy = false;
  return new Hono()
    .get('/', (c) => c.html(form()))
    .get('/estilos.css', (c) =>
      c.body(styles({ hue: 212 }), 200, { 'Content-Type': 'text/css; charset=utf-8' }),
    )
    .post('/', async (c) => {
      const body = await c.req.parseBody();
      const [user, key] = [body.usuario, body.clave].map((value) => String(value ?? '').slice(0, maxLength));
      // Cada copia espera su turno: nadie ocupa el servicio con muchas consultas a la vez.
      if (busy) return c.html(form('Todavía revisamos tu intento anterior. Prueba otra vez.'), 429);
      busy = true;
      const result = await runQuery({
        table: { name: 'usuarios', columns: ['usuario', 'clave', 'nota'], rows: accounts },
        query: `SELECT usuario, nota FROM usuarios WHERE usuario = '${user}' AND clave = '${key}'`,
      }).finally(() => {
        busy = false;
      });
      if ('error' in result) return c.html(form(`Error de la base de datos: ${result.error}`), 500);
      if (!result.row) return c.html(form('El usuario o la contraseña no coinciden.'), 401);
      const [name, note] = result.row;
      return c.html(
        page(
          options,
          `Hola, ${name}`,
          html`<p>Tu nota fijada:</p><p class="dato">${note}</p><p><a href="/">Salir</a></p>`,
        ),
      );
    });
};
