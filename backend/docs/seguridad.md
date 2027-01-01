# Seguridad de la instalación local

Revisión de configuración y permisos de la aplicación. Alcance: código de control de acceso, páginas, almacenamiento del navegador y aislamiento de pruebas.

## Prioridad alta

- **S1 · Corregido.** La consulta de ajustes incluía el código de inscripción y admitía al autor de retos. Se aplica el permiso de administrador del controlador (`backend/api/src/events/events.controller.ts:19–27`). El resumen evita pedir el código si no se mostrará (`frontend/src/app/o/[slug]/admin/page.tsx:9–15`). La matriz de permisos comprueba la denegación (`backend/api/test/access.test.ts:110–116`).
- **S2 · Pendiente del propietario.** La contraseña del superusuario local fue compartida por chat. Conviene rotarla y actualizar cualquier otro proyecto que la use. La aplicación utiliza `ivc_app` y las migraciones `ivc_owner`. Mantén `.env` y `.data` fuera de Git y de copias compartidas. Si el proyecto se sincroniza con OneDrive, revisa quién tiene acceso a la carpeta.

## Prioridad media

- **S3 · Corregido.** La invitación permanecía en la pestaña tras la inscripción. Se elimina al completarla y se tolera el almacenamiento deshabilitado (`frontend/src/components/account/invitation.tsx:27–50,89–104`).
- **S4 · Refuerzo.** El proxy comprueba el dominio configurado, impide mostrar páginas dentro de marcos y marca las respuestas de páginas como privadas (`frontend/src/proxy.ts:10–38`). La API controla roles y membresía (`backend/api/src/core/access.ts:32–55`). `noindex` solo comunica preferencias de rastreo.
- **S5 · Aislamiento.** Las pruebas de API, de navegador y de carga usan su propia instancia local, sin las credenciales de `.env` (`useTestServer` en `backend/scripts/lib/postgres.mjs`). Solo escriben en una instalación real si se ejecuta Playwright a mano desde `frontend` con `E2E_URL`.
- **S6 · Aislamiento.** Las páginas que suben las organizaciones para sus retos se ejecutan como código hostil: dentro de WebAssembly, en un programa sin acceso a archivos, red ni claves, con un motor por equipo y en otro dominio. El detalle y sus pruebas están en [Retos web](retos-web.md#por-qué-es-seguro-ejecutar-páginas-ajenas).
- **S7 · Datos personales.** Lo que una organización pide en su formulario solo lo ve quien administra, salvo los datos que marque como visibles para los demás. Las contraseñas de las cuentas que crea se muestran una sola vez y se guardan cifradas sin vuelta atrás: ni la organización ni la plataforma pueden leerlas después. Una contraseña nueva o un bloqueo cierran las sesiones abiertas de esa persona. El dominio del correo limita quién se inscribe, pero todavía no se comprueba que el correo sea de quien lo escribe.
- **S8 · Retos que no tocan.** Un reto en borrador, de otra división o programado para más tarde no existe para quien participa: no sale en la lista ni se abre con su dirección, y en los perfiles ajenos solo se cuenta cuántos hay (`backend/api/src/challenges/visibility.ts`). La solución llega al navegador cuando la organización dice que se puede leer; los temas y las notas internas, nunca. Lo comprueban `modules.test.ts` y `solving.test.ts`, en `backend/api/test`.
- **S9 · Respuestas corregidas.** Una respuesta enviada no se modifica ni se borra: la corrección se guarda aparte, con quién la hizo, y se puede deshacer. Solo corrige quien administra, y queda en el registro de cambios.

Antes de publicar, revisa el dominio definitivo, el proxy, los certificados, el acceso a las copias de seguridad y las credenciales de demostración. Esta revisión no certifica la seguridad de una instalación en producción.
