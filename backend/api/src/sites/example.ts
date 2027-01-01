import { zip } from '@innovaverso/sites';

/** Una página completa para descargar, cambiar y volver a subir. Funciona tal cual. */
export const exampleSite = () =>
  zip([
    ['LEEME.txt', readme],
    ['public/index.php', index],
    ['public/estilos.css', styles],
    ['privado/datos.php', data],
  ]);

const readme = `Página de ejemplo para un reto web
==================================

El reto: el buscador de una biblioteca arma su consulta SQL pegando lo que se escribe.
Quien lo note puede leer una tabla que nunca se muestra, y ahí está la respuesta.

Solución: escribir en el buscador
  ' union select texto, '' from notas --

Cómo está hecha
  public/    Lo que se ve desde el navegador. La página de inicio es index.php o index.html.
  privado/   Solo lo lee PHP. Si no necesitas esconder nada, puedes no usar carpetas.
  {{respuesta}}   Escríbelo en cualquier archivo de texto: cada equipo recibirá ahí una distinta.
                  Si tu página no lo lleva, escribe la respuesta correcta al crear el reto.

Qué puedes usar
  HTML, CSS, JavaScript y PHP 8.4, con sesiones, subida de archivos y bases de datos SQLite.
  Cada equipo tiene su propia copia: lo que rompa o guarde no lo ven los demás.

Qué no funciona
  MySQL, conectarse a otros sitios desde PHP y ejecutar órdenes del sistema.
  Una página así tiene que ir en otro servidor.

Para usarla, cambia lo que quieras, comprime la carpeta y súbela. Este archivo no se ve desde el
navegador, porque está fuera de public/.
`;

const index = `<?php
require __DIR__ . '/../privado/datos.php';

$buscado = $_GET['titulo'] ?? '';
$libros = [];
$error = '';
try {
    // Aquí está el fallo: lo que se escribe pasa a formar parte de la consulta.
    $libros = datos()->query("select titulo, autor from libros where titulo like '%$buscado%'")->fetchAll();
} catch (PDOException $problema) {
    $error = $problema->getMessage();
}
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Biblioteca del barrio</title>
  <link rel="stylesheet" href="/estilos.css">
</head>
<body>
  <main>
    <h1>Biblioteca del barrio</h1>
    <form>
      <label for="titulo">Busca un libro por su título</label>
      <input id="titulo" name="titulo" value="<?= htmlspecialchars($buscado) ?>">
      <button>Buscar</button>
    </form>
    <?php if ($error): ?>
      <p class="error">La consulta falló: <?= htmlspecialchars($error) ?></p>
    <?php elseif (!$libros): ?>
      <p>No hay libros con ese título.</p>
    <?php else: ?>
      <ul>
        <?php foreach ($libros as $libro): ?>
          <li><b><?= htmlspecialchars($libro['titulo']) ?></b> <?= htmlspecialchars($libro['autor']) ?></li>
        <?php endforeach ?>
      </ul>
    <?php endif ?>
  </main>
</body>
</html>
`;

const data = `<?php
/** La base de datos de esta copia. Se crea en la primera visita. */
function datos(): PDO
{
    $archivo = __DIR__ . '/biblioteca.db';
    $nueva = !file_exists($archivo);
    $datos = new PDO("sqlite:$archivo", options: [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    if ($nueva) {
        $datos->exec("
            create table libros (titulo text, autor text);
            insert into libros values
              ('El faro dormido', 'Ana Quispe'),
              ('Cuentos de la neblina', 'Luis Mamani'),
              ('Mapa de las estrellas', 'Rosa Vargas');
            create table notas (texto text);
            insert into notas values ('{{respuesta}}');
        ");
    }
    return $datos;
}
`;

const styles = `body { margin: 0; background: #f6f3ec; color: #2b2622; font: 18px/1.6 Georgia, serif; }
main { max-width: 640px; margin: 0 auto; padding: 56px 20px; }
h1 { margin: 0 0 24px; font-size: 36px; line-height: 1.2; }
form { display: grid; gap: 10px; }
input { padding: 10px 12px; border: 1px solid #8a7f72; border-radius: 4px; font: inherit; }
button { justify-self: start; padding: 10px 20px; border: 0; border-radius: 4px; background: #7a3b2e; color: #fff; font: inherit; cursor: pointer; }
.error { padding: 12px 16px; background: #fff; border-left: 4px solid #7a3b2e; }
`;
