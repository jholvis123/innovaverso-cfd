import { isAbsolute, join } from 'node:path';
import { z } from 'zod';

const secret = z.string().min(32, 'usa al menos 32 caracteres');

const environment = z.object({
  APP_PROTOCOL: z.enum(['http', 'https']),
  APP_DOMAIN: z.string().min(1),
  /** Solo la web habla con la API: por eso no se publica a la red. */
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().default(4000),
  AUTH_SECRET: secret,
  DATABASE_URL: z.string().min(1),
  FILES_DIR: z.string().min(1),
  CHALLENGES_PROTOCOL: z.enum(['http', 'https']),
  CHALLENGES_DOMAIN: z.string().min(1),
  CHALLENGES_CONTROL_URL: z.url(),
  CHALLENGES_SECRET: secret,
  ANSWERS_SECRET: secret,
  /** Servidores entre el navegador y la API que añaden la dirección del visitante. */
  PROXY_HOPS: z.coerce.number().int().min(1).default(1),
  /** Cuántas páginas de organización se pueden crear en una hora desde la misma conexión. */
  NEW_PAGES_PER_HOUR: z.coerce.number().int().min(1).default(20),
});

export class Config {
  private readonly env: z.output<typeof environment>;

  constructor(source: NodeJS.ProcessEnv, root: string) {
    const result = environment.safeParse(source);
    if (!result.success) {
      const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
      throw new Error(`Falta configurar la API:\n${problems.join('\n')}`);
    }
    this.env = result.data;
    this.filesDir = isAbsolute(this.env.FILES_DIR) ? this.env.FILES_DIR : join(root, this.env.FILES_DIR);
  }

  readonly filesDir: string;
  get host() {
    return this.env.API_HOST;
  }
  get port() {
    return this.env.API_PORT;
  }
  get proxyHops() {
    return this.env.PROXY_HOPS;
  }
  get newPagesPerHour() {
    return this.env.NEW_PAGES_PER_HOUR;
  }
  get databaseUrl() {
    return this.env.DATABASE_URL;
  }
  get authSecret() {
    return this.env.AUTH_SECRET;
  }
  get answersSecret() {
    return this.env.ANSWERS_SECRET;
  }
  get appDomain() {
    return this.env.APP_DOMAIN;
  }
  get secure() {
    return this.env.APP_PROTOCOL === 'https';
  }
  get challenges() {
    return { controlUrl: this.env.CHALLENGES_CONTROL_URL, secret: this.env.CHALLENGES_SECRET };
  }

  /** Dirección de una organización: `https://colegio.dominio/ruta`. */
  orgUrl(slug: string, path = ''): string {
    return `${this.env.APP_PROTOCOL}://${slug}.${this.env.APP_DOMAIN}${path}`;
  }

  challengeCopyUrl(id: string): string {
    return `${this.env.CHALLENGES_PROTOCOL}://${id}.${this.env.CHALLENGES_DOMAIN}/`;
  }
}
