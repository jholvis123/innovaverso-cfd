// Arranca lo que dejó preparado `npm run build`, en un solo servidor. Se detiene con Ctrl + C.
import { keepDailyCopies } from './lib/daily.mjs';
import { compiledServices, migrate, prepare, requireBuild, runServices } from './lib/services.mjs';

const backendOnly = process.argv.includes('--backend');
if (!backendOnly) requireBuild();
const database = await prepare({ backendOnly });
migrate();

runServices(compiledServices({ backendOnly }), database.stop);
keepDailyCopies();
if (!backendOnly)
  console.log(`\nLa plataforma se abre en ${process.env.APP_PROTOCOL}://${process.env.APP_DOMAIN}\n`);
