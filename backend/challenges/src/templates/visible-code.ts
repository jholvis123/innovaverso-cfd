import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import { type CreateSite, page, styles } from '../site.js';

/** El código de la página lleva a la hoja de estilos, y esta a un archivo olvidado. */
export const visibleCode: CreateSite = (options) => {
  const note = raw('<!-- Antes de abrir: quitar de estilos.css los apuntes del equipo -->');
  return new Hono()
    .get('/', (c) =>
      c.html(
        page(
          options,
          options.config.siteName,
          html`<p>${options.config.intro}</p><p>Vuelve pronto.</p>`,
          note,
        ),
      ),
    )
    .get('/estilos.css', (c) =>
      c.body(`/* Apuntes del equipo en /notas-del-equipo.txt */\n${styles({ hue: 268, serif: true })}`, 200, {
        'Content-Type': 'text/css; charset=utf-8',
      }),
    )
    .get('/notas-del-equipo.txt', (c) =>
      c.text(
        [
          `Notas del equipo de ${options.config.siteName}`,
          '',
          '- Cambiar la foto de la portada.',
          '- Preguntar por el horario del sábado.',
          `- Clave para el estreno: ${options.answer}`,
          '- Borrar este archivo antes de publicar.',
        ].join('\n'),
      ),
    );
};
