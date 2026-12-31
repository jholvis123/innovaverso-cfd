import type { WebTemplateConfig } from '@innovaverso/contracts';
import type { Hono } from 'hono';
import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';

/** Lo que distingue a una copia de otra. */
export interface SiteOptions {
  config: WebTemplateConfig;
  /** Respuesta que ese equipo tiene que encontrar. */
  answer: string;
}

/** Un sitio completo: recibe peticiones y responde. No comparte nada con las demás copias. */
export type CreateSite = (options: SiteOptions) => Hono;

type Content = HtmlEscapedString | Promise<HtmlEscapedString>;

export interface Look {
  /** Tono principal, en grados. */
  hue: number;
  serif?: boolean;
}

/** Página de un sitio de práctica. `note` queda como comentario en el código, a la vista de quien lo mire. */
export function page(options: SiteOptions, title: string, content: Content, note?: Content): Content {
  const { siteName } = options.config;
  return html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title === siteName ? siteName : `${title} · ${siteName}`}</title>
<link rel="stylesheet" href="/estilos.css">
${note ?? ''}
</head>
<body>
<header><a href="/">${siteName}</a></header>
<main>
<h1>${title}</h1>
${content}
</main>
<footer>Sitio de práctica: las personas y los datos son inventados.</footer>
</body>
</html>`;
}

export const styles = ({ hue, serif = false }: Look): string => `:root {
  --tono: ${hue};
  --tinta: hsl(var(--tono) 30% 14%);
  --suave: hsl(var(--tono) 14% 40%);
  --fuerte: hsl(var(--tono) 62% 32%);
  --papel: hsl(var(--tono) 38% 97%);
  --linea: hsl(var(--tono) 26% 82%);
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  grid-template-rows: auto 1fr auto;
  background: var(--papel);
  color: var(--tinta);
  font: 17px/1.6 system-ui, sans-serif;
}
header { background: var(--fuerte); }
header a { display: block; max-width: 720px; margin: 0 auto; padding: 18px 20px; color: #fff; font-weight: 700; font-size: 20px; text-decoration: none; }
header a, h1 { font-family: ${serif ? 'Georgia, serif' : 'inherit'}; }
main { width: 100%; max-width: 720px; margin: 0 auto; padding: 40px 20px 56px; }
h1 { margin: 0 0 12px; font-size: 34px; line-height: 1.15; }
a { color: var(--fuerte); }
form { display: grid; gap: 14px; max-width: 420px; margin: 24px 0; }
label { display: grid; gap: 6px; font-weight: 600; }
input, textarea { width: 100%; padding: 11px 12px; border: 1px solid var(--suave); border-radius: 6px; background: #fff; color: inherit; font: inherit; }
textarea { min-height: 120px; font: 14px/1.5 ui-monospace, monospace; }
button { justify-self: start; padding: 11px 20px; border: 0; border-radius: 6px; background: var(--fuerte); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
:focus-visible { outline: 3px solid var(--tinta); outline-offset: 2px; }
.aviso, .dato { padding: 14px 16px; border-left: 4px solid var(--fuerte); background: #fff; }
.dato, pre { font-family: ui-monospace, monospace; overflow-wrap: anywhere; white-space: pre-wrap; }
table { width: 100%; border-collapse: collapse; background: #fff; }
th, td { padding: 11px 14px; border: 1px solid var(--linea); text-align: left; }
footer { padding: 18px 20px; border-top: 1px solid var(--linea); color: var(--suave); font-size: 14px; text-align: center; }
`;
