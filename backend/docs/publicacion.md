# Publicar la plataforma y cuidar las copias

Todo corre en un solo servidor: la web, la API, los retos web y la base de datos. A internet solo se asoma el servidor con HTTPS que va delante.

## Direcciones

Hacen falta dos dominios, cada uno con DNS y certificado para todos sus subdominios.

| Dirección                                       | Para qué                                    | A dónde va       |
| ----------------------------------------------- | ------------------------------------------- | ---------------- |
| `retos.tuempresa.com` y `*.retos.tuempresa.com` | La portada y la página de cada organización | `localhost:3000` |
| `*.copias-tuempresa.net`                        | Los retos web                               | `127.0.0.1:4100` |

El segundo tiene que ser un dominio distinto, no un subdominio del primero: esas páginas tienen fallos a propósito, y en otro dominio el navegador las mantiene lejos de las sesiones de la plataforma.

## Ajustes

En `backend/.env`:

```
APP_PROTOCOL=https
APP_DOMAIN=retos.tuempresa.com
WEB_PORT=3000
CHALLENGES_PROTOCOL=https
CHALLENGES_DOMAIN=copias-tuempresa.net
BACKUPS_DIR=/otro-disco/copias
```

## Servidor con HTTPS

Sirve Caddy, nginx o cualquier otro que haga esto:

- **Conservar la cabecera `Host`.** De ella sale qué organización se muestra.
- **Anotar la dirección del visitante al final de `X-Forwarded-For`.** Los límites contra abusos dependen de ella. Si la anotan dos servidores, por ejemplo Cloudflare y nginx, pon `PROXY_HOPS=2` en `backend/.env`.
- **Aceptar envíos de más de 100 MB.** Es el tamaño máximo de un archivo; nginx corta en 1 MB si no se le dice otra cosa.
- **Entregar las respuestas sin acumularlas.** Los avisos en vivo llegan por una conexión que queda abierta.

Los puertos 3000, 4000, 4100 y 54329 solo escuchan en el propio servidor. No los abras a internet.

Si alguna organización va a usar [páginas propias en PHP](retos-web.md), cuenta con 1,5 GB de memoria más para ellas.

## Base de datos

La que viene con el proyecto sirve para probar y para eventos pequeños. Para usar un PostgreSQL 18 propio, crea la base y sus dos usuarios:

```sql
create role ivc_owner login password 'una-clave';
create role ivc_app login password 'otra-clave';
create database innovaverso owner ivc_owner;
revoke all on database innovaverso from public;
grant connect on database innovaverso to ivc_app;
```

Después cambia `DATABASE_URL` y `DATABASE_OWNER_URL` en `backend/.env` y borra la línea `LOCAL_POSTGRES_PASSWORD`. Las tablas se crean al arrancar.

## Encender y actualizar

```
npm run setup
npm run build
npm run start
```

Déjala como servicio del sistema, con un usuario sin permisos de administrador, para que vuelva a encenderse sola. Para actualizarla, hazlo sin ningún evento abierto: guarda una copia con `npm run backup`, trae los cambios y repite las tres órdenes. Las tablas se ponen al día al arrancar.

Al terminar, comprueba que se abre la portada, que puedes crear una página y que un reto web abre su copia. Cada organización anuncia su portada en `/sitemap.xml`; revisa también `/robots.txt`.

## Copias de seguridad

Con `npm run start`, la plataforma guarda una copia al día, desde las tres de la madrugada o al encenderse si a esa hora estaba apagada. Quedan en la carpeta `diarias` de `BACKUPS_DIR`, que por defecto es `backend/.data/copias`, y se conservan las últimas 14. Los archivos que no cambian se comparten entre copias, así que cada una ocupa solo lo nuevo.

Cada copia lleva las organizaciones, las cuentas, los retos, sus páginas, los envíos y los archivos. No lleva las sesiones abiertas ni las claves.

- **Pon `BACKUPS_DIR` en otro disco** y lleva una copia a otro equipo de vez en cuando. Tienen datos personales y las respuestas de los retos: guárdalas en privado.
- **Guarda aparte `backend/.env`.** De sus claves salen las respuestas de los retos web.
- **Haz una a mano** antes de un evento con `npm run backup`. Admite `--destino=<carpeta>` y `--conservar=<número>`.

Para restaurar, apaga la plataforma:

```
npm run restore -- diarias/2026-12-31_03-00-05
```

Si ya hay datos, se detiene sin cambiar nada. Con `--reemplazar` guarda primero una copia de lo que hay y después lo sustituye. Es todo o nada: si algo falla, la plataforma queda como estaba. Una copia solo se restaura con la misma versión del código con que se hizo.

## Qué está comprobado

Las pruebas de navegador pasaron con la plataforma detrás de un servidor HTTPS y con otro dominio, en un equipo con Windows y un certificado de prueba. Falta repetirlas en un servidor real, con sus dominios, y en Linux.
