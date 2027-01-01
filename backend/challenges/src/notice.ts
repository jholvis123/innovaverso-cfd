import { html } from 'hono/html';

const style = `body { margin: 0; min-height: 100vh; display: grid; place-content: center; padding: 24px; background: #f5f6fa; color: #171a2b; font: 17px/1.6 system-ui, sans-serif; }
main { max-width: 560px; }
h1 { margin: 0 0 12px; font-size: 30px; line-height: 1.2; }
p { margin: 0; }`;

/** Página sencilla del propio servicio, para cuando no hay nada que mostrar del reto. */
export const notice = (status: number, title: string, text: string): Response =>
  new Response(
    html`<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>${style}</style></head>
<body><main><h1>${title}</h1>
<p>${text}</p></main></body>
</html>`.toString(),
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
