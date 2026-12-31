import 'reflect-metadata';
import type { LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { appModule } from './app.module.js';
import type { Config } from './core/config.js';

interface Options {
  logger?: LogLevel[];
  /** Publica la documentación de la API en `/docs`. */
  docs?: boolean;
}

/** Prepara la API sin abrir el puerto. Las pruebas usan esta misma función. */
export async function createApp(config: Config, options: Options = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule(config), {
    logger: options.logger ?? ['error', 'warn', 'log'],
    bodyParser: false,
  });
  app.setGlobalPrefix('api/v1');
  // La dirección del visitante la dice el servidor que está delante, y solo ese.
  app.set('trust proxy', config.proxyHops);
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '256kb' });
  app.use((_: unknown, response: { setHeader(name: string, value: string): void }, next: () => void) => {
    // Las respuestas dependen de quién pregunta: ningún servidor intermedio debe guardarlas.
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.enableShutdownHooks();
  if (options.docs) {
    const info = new DocumentBuilder()
      .setTitle('API de INNOVA VERSO')
      .setVersion('1')
      .addCookieAuth('ivc.session_token')
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, info));
  }
  return app;
}
