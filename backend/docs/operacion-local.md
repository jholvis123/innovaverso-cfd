# Innova Verso CTF en local

Desde la raíz del proyecto, con Node 24.10 o superior y las dependencias instaladas:

## Frontend y backend independientes

Abre dos terminales en `innovaverso-cfd`. Ejecuta `npm run dev:backend` en la primera para la API (`127.0.0.1:4000`), las migraciones y los retos (`127.0.0.1:4100`). Ejecuta `npm run dev:frontend` en la segunda para la interfaz (`http://localhost:3000`). Puedes reiniciar uno sin detener el otro.

También puedes abrir una terminal en `backend` y otra en `frontend` y ejecutar `npm run dev` en cada una. En una instalación nueva, ejecuta `npm run setup` en la raíz. Esto instala las dependencias con `npm ci` primero en `backend` y luego en `frontend`.

La web vive en `frontend` y solo necesita `APP_PROTOCOL`, `APP_DOMAIN` y `API_URL`. Los valores por defecto funcionan en local. Si cambias los puertos, copia `frontend/.env.example` a `frontend/.env.local` y mantén el dominio coordinado con el backend. `API_URL` se lee al arrancar: cambiarla no obliga a compilar de nuevo. La web necesita una API disponible para cargar los datos. Las claves de PostgreSQL y de sesiones se quedan en `backend/.env`.

El backend se encuentra en `backend/api` y `backend/challenges`. Los tipos y validaciones de `backend/packages/contracts` son compartidos mediante una dependencia local. Mantén `frontend` y `backend` como carpetas hermanas. Para producción se compilan por separado con `npm run build:backend` y `npm run build:frontend` y se arrancan con `npm run start:backend` y `npm run start:frontend`.

## Efectos

El control del altavoz guarda la preferencia en el navegador por dominio. Para escuchar los avisos en vivo, primero interactúa con la página. Las pestañas ocultas no emiten sonidos. El movimiento reducido del sistema desactiva el polvo, las órbitas y la celebración. La onda de color y `public/sounds/chasquido.mp3` están adaptados de la landing Astro de InnovaVerso. El resto de efectos sonoros se sintetiza en el navegador.

## Otros comandos

- `npm run dev` inicia la web, la API, los retos y el compilador. Usa `Ctrl+C` para detenerlos.
- `npm run demo` reemplaza las dos organizaciones de ejemplo creadas por el script, `ejemplo` y `empresa`, y reinicia el evento. Las cuentas quedan en `backend/.data/ejemplo.json` y conservan su contraseña. Evita ejecutarlo si quieres conservar los cambios que hiciste en esas páginas.
- `npm run lint`, `npm run typecheck`, `npm test` y `npm run build` comprueban formato, tipos, comportamiento y compilación.
- `npm test` usa PostgreSQL integrado en `127.0.0.1:54339`, con una base efímera por ejecución. La instancia de pruebas conserva su configuración en `backend/.data/postgres-tests` y la clave en `backend/.data/postgres-tests.key`.
- `npm run test:e2e` compila la plataforma, la enciende con una base, unos archivos y unas claves que se borran al terminar, y la recorre con un navegador. Usa los puertos de `backend/.env`, así que antes hay que detener `npm run dev`, o indicar otros con `WEB_PORT`, `API_PORT`, `API_URL` y `CHALLENGES_PORT`. Para ejecutar solo una parte, con la plataforma ya compilada: `node backend/scripts/e2e.mjs teams`.
- `npm run test:load` enciende la plataforma compilada de la misma forma y simula a 200 personas. Con `npm run test:load -- --personas=400 --segundos=30` cambia cuántas y cuánto compiten. Falla si alguna petición da error o si más de 5 de cada 100 tardan más de un segundo.
- Dentro de `frontend`, `npm run test:e2e` usa la plataforma que indique `E2E_URL`, o `http://localhost:3000` si no se indica. Ahí sí quedan las organizaciones y cuentas de prueba.
- `npm run backup` y `npm run restore` guardan y restauran copias de seguridad. Están explicadas en [Publicar la plataforma](publicacion.md#copias-de-seguridad).

## Dónde hacer cambios

| Ruta                          | Responsabilidad                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/app/(platform)` | Portada de la plataforma, creación e inicio de sesión                                                                |
| `frontend/src/app/o/[slug]`   | Páginas por organización; `(site)` contiene la participación y `admin` la gestión                                    |
| `frontend/src/components`     | Componentes por función: `admin`, `challenges`, `scoreboard`, `account`, `teams`, `live` y controles comunes en `ui` |
| `frontend/src/styles`         | Estilos de navegación, paneles y movimiento. Los colores y las utilidades comunes están en `app/globals.css`         |
| `frontend/src/lib/seo.ts`     | Metadatos de páginas públicas; los mapas del sitio y las reglas de rastreo están en `app`                            |
| `backend/api/src`             | Permisos y servicios por módulo; migraciones SQL en `backend/api/migrations`                                         |
| `backend/challenges`          | Servicio de [retos web](retos-web.md), separado de la plataforma                                                     |
| `backend/php-runner`          | Motor de las páginas PHP; lo abre el servicio de retos con los permisos cerrados                                     |
| `backend/packages/contracts`  | Tipos y validaciones compartidos                                                                                     |
| `backend/packages/sites`      | Lectura y revisión de las páginas que suben las organizaciones                                                       |
| `frontend/e2e`                | Pruebas de navegador con Playwright                                                                                  |
| `backend/scripts`             | Arranque, datos de ejemplo, copias de seguridad, pruebas de navegador y de carga                                     |

## Publicación

Los dominios, los ajustes y el servidor con HTTPS están en [Publicar la plataforma](publicacion.md). Al terminar, comprueba que las direcciones canónicas apunten al dominio público. Los resultados en buscadores y las métricas de usuarios reales requieren un sitio publicado.
