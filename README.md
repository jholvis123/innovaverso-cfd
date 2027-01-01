# Plataforma de retos CTF de INNOVA VERSO

Cada empresa, instituto, colegio o universidad crea su propia página de retos CTF, con su dirección, su marca, sus participantes y su marcador. Los datos de una organización nunca se mezclan con los de otra.

## Empezar

Solo hace falta [Node](https://nodejs.org) 24.10 o superior. No hay que instalar PostgreSQL ni Docker: la base de datos viene con el proyecto.

```
npm run setup
npm run build
npm run start
```

Abre <http://localhost:3000> y crea tu página. La primera vez se genera `backend/.env`, con claves nuevas para ese equipo.

Para verla con datos, `npm run demo` crea dos páginas inventadas: <http://ejemplo.localhost:3000>, un colegio con un evento en marcha, 25 equipos y 15 retos que sí funcionan, y <http://empresa.localhost:3000>, una empresa que acaba de crear la suya. En la terminal aparecen tres cuentas: quien administra, quien juega y el cliente nuevo. Al repetirlo, las contraseñas no cambian.

## Qué hace

- **Tu página:** dirección propia, logotipo, cuatro colores y aspecto claro u oscuro.
- **Retos:** 15 listos para usar en 5 categorías, con su solución explicada, y un editor para crear los tuyos con archivos de hasta 100 MB, pistas, requisitos y puntos fijos o que bajan con los aciertos. También se crean muchos a la vez con una lista de Excel.
- **Recorridos:** módulos por semana o tema, para todos o solo para algunas divisiones, en el orden que elija la organización. Un reto puede aparecer a una hora, pedir varias respuestas o la de cada integrante y, al resolverlo, mostrar la solución, proponer el siguiente y preguntar qué tal estuvo.
- **Retos web sin Docker:** cinco sitios listos para usar, o la página de cada organización, en HTML o PHP, subida en un `.zip`. Cada equipo recibe su propia copia y una respuesta distinta, así copiar la de otro equipo no sirve y queda registrado. Un reto que ya está en otro servidor se enlaza.
- **Competencia:** individual o por equipos, con divisiones para cursos o áreas, marcador en vivo, modo pantalla para proyectar y opción de congelarlo antes del final.
- **Inscripción:** con un código y sin pedir correo, abierta, por invitación o cerrada. Cada organización añade los datos que necesita, como el curso o la sucursal, y puede poner un cupo o aceptar solo correos de su dominio.
- **Personas y equipos:** cuentas creadas de una en una o con una lista de Excel, con sus contraseñas en tarjetas para repartir. Los equipos los arma la organización o los propios participantes, y cada persona y cada equipo tiene una ficha con su avance.
- **Administración:** resumen con lo que necesita atención, pausa de envíos, avisos, corrección de respuestas y de puntos, y registro de cambios. El informe compara categorías, temas y divisiones, dice quién resolvió qué y se descarga para hoja de cálculo. Hay cuatro permisos: propietario, administrador, autor de retos y participante.
- **Copias de seguridad:** una al día, sin que nadie tenga que acordarse.

## Órdenes

Todas se ejecutan en la raíz del proyecto.

| Orden                               | Qué hace                                                             |
| ----------------------------------- | -------------------------------------------------------------------- |
| `npm run start`                     | Enciende la plataforma ya compilada. Se detiene con `Ctrl + C`       |
| `npm run dev`                       | La enciende para programar: los cambios se ven al guardar            |
| `npm run demo`                      | Crea o reinicia las páginas de ejemplo                               |
| `npm run backup`                    | Guarda una copia de seguridad, también con la plataforma encendida   |
| `npm run restore -- <copia>`        | Restaura una copia, con la plataforma apagada                        |
| `npm run lint`, `npm run typecheck` | Revisan el formato y los tipos                                       |
| `npm test`                          | Pruebas de la API y de los retos web                                 |
| `npm run test:e2e`                  | Recorre la plataforma con un navegador, como lo haría una persona    |
| `npm run test:load`                 | Simula a 200 personas compitiendo a la vez. Necesita `npm run build` |

Las pruebas usan una base, unos archivos y unas claves que se borran al terminar: no tocan tus datos.

## Cómo está organizado

| Carpeta                       | Contenido                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `frontend/`                   | La web: Next.js, React y Tailwind CSS                                                             |
| `backend/api/`                | La API: NestJS, Drizzle y PostgreSQL 18                                                           |
| `backend/challenges/`         | Los retos web: un programa aparte y en otro dominio, para que un ataque no llegue a la plataforma |
| `backend/php-runner/`         | El motor que ejecuta las páginas PHP de los retos, aislado de todo lo demás                       |
| `backend/packages/contracts/` | Tipos y validaciones que comparten la web y la API                                                |
| `backend/packages/sites/`     | Abre y revisa las páginas que suben las organizaciones                                            |
| `backend/scripts/`            | Arranque, datos de ejemplo, copias de seguridad y pruebas                                         |

## Rendimiento

Medido el 31 de diciembre de 2026 con `npm run test:load`, en un equipo de 16 núcleos donde también corría el simulador. Cada persona se inscribe, resuelve retos y recibe los cambios en vivo.

| Personas a la vez | Peticiones fallidas | Tiempo de respuesta, 95 de cada 100 |
| ----------------- | ------------------- | ----------------------------------- |
| 200               | 0                   | Menos de 0,3 segundos               |
| 400               | 0                   | Hasta 3 segundos                    |

## Qué falta

- **Publicarla:** todavía no está en internet. Se probó en Windows, también detrás de un servidor HTTPS y con otro dominio, pero no en un servidor real ni en Linux.
- **Correos:** no se envían. Quien olvida su contraseña pide un enlace nuevo a la organización.
- **Segundo factor y acceso con la cuenta de la institución.**
- **Varios servidores a la vez:** los archivos se guardan en el disco y los retos web en memoria, así que todo corre en uno.
- **Importar un evento desde CTFd.**
- **Panel de INNOVA VERSO:** planes, cobros y una vista de todas las organizaciones.

## Más información

- [Retos web: crear uno propio y cómo funcionan](backend/docs/retos-web.md)
- [Trabajar en local](backend/docs/operacion-local.md)
- [Publicar la plataforma y cuidar las copias](backend/docs/publicacion.md)
- [Seguridad](backend/docs/seguridad.md)

Autor: Yhon Elvis. © 2026 INNOVA VERSO. Todos los derechos reservados, salvo `backend/php-runner`, que tiene licencia GPL 2.0 o posterior.
