// Va antes que el motor. Le da unas constantes del disco que pide al cargarse, sin abrirle el disco de
// verdad, y cambia el nombre del programa, que el motor enseña a las páginas.
import { constants } from 'node:fs';

Object.assign(process, { binding: () => ({ fs: constants, constants: { fs: constants } }) });
process.argv[1] = 'php';
