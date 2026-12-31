import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { Config } from './core/config.js';
import { createApp } from './create-app.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const config = new Config(process.env, root);
const docs = process.env.NODE_ENV !== 'production';
const app = await createApp(config, { docs });
await app.listen(config.port, config.host);
new Logger('API').log(
  `Lista en http://${config.host}:${config.port}/api/v1${docs ? `, documentación en http://${config.host}:${config.port}/docs` : ''}`,
);
