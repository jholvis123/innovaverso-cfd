# Retos web

Un reto web se abre en una página aparte, donde el participante busca la respuesta. Hay tres formas de crear uno, y ninguna pide Docker, abrir un puerto ni instalar nada.

| Tipo                          | Qué pone la organización                | Respuesta de cada equipo           |
| ----------------------------- | --------------------------------------- | ---------------------------------- |
| **Sitio web listo para usar** | El nombre y la bienvenida del sitio     | Distinta                           |
| **Tu propia página**          | Un `.zip` con su página en HTML o PHP   | Distinta, si lleva `{{respuesta}}` |
| **Página en otro servidor**   | La dirección de un reto que ya funciona | La misma para todos                |

## Preparar tu propia página

En el editor de retos, **Cómo preparar la página** ofrece una de ejemplo que se puede descargar, cambiar y volver a subir.

- La página de inicio se llama `index.html` o `index.php`. Se comprime la carpeta en un `.zip`; también vale un solo archivo `.html` o `.php`.
- Donde se escriba `{{respuesta}}`, en cualquier archivo de texto, cada equipo encuentra la suya. Sin esa marca, la respuesta se escribe al crear el reto y es la misma para todos.
- Si hay una carpeta `public`, solo se ve lo que está dentro de ella. Sirve para guardar fuera una base de datos o una configuración.
- PHP 8.4, con sesiones, formularios, subida de archivos y SQLite.
- Nombres como `/index.php/noticias/3` funcionan. El archivo `.htaccess` no se usa.

Una página tiene como máximo 20 MB y 1.000 archivos. Cada visita puede durar 5 segundos, usar 64 MB de memoria y escribir 16 MB. Una copia puede guardar hasta 8 MB de cambios.

No funcionan MySQL, las conexiones con otros sitios desde PHP ni las órdenes del sistema. Tampoco Python, Node.js, Java o ASP.NET. Una página así tiene que estar en otro servidor.

## Cómo funciona

1. Al subir la página, la API la abre, la revisa y avisa de lo que no va a funcionar. Se guarda junto a los demás archivos y entra en las copias de seguridad.
2. Cuando un equipo abre el reto, el servicio de retos web crea su copia en una dirección propia, imposible de adivinar: `https://<copia>.copias-tuempresa.net`.
3. Lo que el equipo cambie ahí, como un comentario o una cuenta, queda en su copia. Los demás no lo ven. **Reiniciar** la deja como al principio.
4. Una copia que nadie usa se borra a las tres horas. Al volver a abrirla empieza de nuevo, con la misma dirección y la misma respuesta.

Las copias viven en memoria: si se reinicia el servicio, también empiezan de nuevo.

## Por qué es seguro ejecutar páginas ajenas

El código que sube una organización, y lo que un participante logre ejecutar en él, se trata siempre como hostil.

- PHP corre dentro de WebAssembly, con un disco en memoria. No ve los archivos ni los programas del servidor.
- El motor está en otro programa, con los permisos de Node cerrados: no puede escribir en el disco, abrir programas ni leer las claves. Las conexiones de red están quitadas.
- Cada copia tiene su propio motor, que nunca pasa a otro equipo.
- Si una página se queda en un bucle o llena la memoria, se corta a los 5 segundos y solo se reinicia su motor.
- Vive en otro dominio. El navegador no le entrega la sesión de la plataforma, y la página no recibe la dirección real del visitante.

Las pruebas de `backend/challenges/test/own-sites.test.ts` intentan cada uno de estos ataques.

## Cuánto aguanta

Medido el 1 de enero de 2027 en un equipo de 8 núcleos, con la página de ejemplo y una visita cada 3 segundos por equipo.

| Equipos en el mismo reto | Espera habitual | 95 de cada 100 | Memoria |
| ------------------------ | --------------- | -------------- | ------- |
| 30                       | 0,1 segundos    | 0,3 segundos   | 1,3 GB  |
| 60                       | 0,2 segundos    | 0,5 segundos   | 1,4 GB  |
| 100                      | 1,4 segundos    | 2,1 segundos   | 1,5 GB  |

Las páginas que son solo HTML casi no cuestan: no pasan por PHP.

## Licencia del motor

`backend/php-runner` usa el PHP de [WordPress Playground](https://github.com/WordPress/wordpress-playground), con licencia GPL 2.0 o posterior. Por eso ese programa se publica con la misma licencia. Es independiente del resto: recibe y devuelve mensajes, sin compartir código con la plataforma.
