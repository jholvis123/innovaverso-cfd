import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, watch } from 'node:fs';
import { connect } from 'node:net';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { envFile, loadEnv, root } from './env.mjs';
import { prepareDatabase, startPostgres, stopPostgres } from './postgres.mjs';

/** Qué ve cada programa. Si alguien rompiera los retos web, no encontraría las claves de la plataforma. */
const settings = {
  api: [
    'APP_PROTOCOL',
    'APP_DOMAIN',
    'API_HOST',
    'API_PORT',
    'PROXY_HOPS',
    'NEW_PAGES_PER_HOUR',
    'AUTH_SECRET',
    'DATABASE_URL',
    'FILES_DIR',
    'CHALLENGES_PROTOCOL',
    'CHALLENGES_DOMAIN',
    'CHALLENGES_CONTROL_URL',
    'CHALLENGES_SECRET',
    'ANSWERS_SECRET',
  ],
  retos: [
    'CHALLENGES_HOST',
    'CHALLENGES_PORT',
    'CHALLENGES_PROTOCOL',
    'CHALLENGES_DOMAIN',
    'CHALLENGES_SECRET',
    'PROXY_HOPS',
  ],
  web: ['APP_PROTOCOL', 'APP_DOMAIN', 'API_URL'],
  base: ['DATABASE_URL', 'DATABASE_OWNER_URL'],
  tipos: [],
};
const colors = { api: 36, retos: 35, web: 32, tipos: 33 };

function environmentFor(name, extra = {}) {
  const own = new Set([
    ...Object.keys(parseEnv(readFileSync(envFile, 'utf8'))),
    ...Object.values(settings).flat(),
  ]);
  const inherited = Object.entries(process.env).filter(
    ([key]) => !own.has(key) || settings[name].includes(key),
  );
  return { ...Object.fromEntries(inherited), ...extra };
}

export const typescript = join(root, 'node_modules/typescript/bin/tsc');
export const next = join(root, '../frontend/node_modules/next/dist/bin/next');
/** Puerto de la web. Un dominio propio no lleva puerto: ahí responde el servidor con HTTPS que va delante. */
export const webPort = () =>
  process.env.WEB_PORT || new URL(`http://${process.env.APP_DOMAIN}`).port || '3000';

/** Ejecuta un programa hasta el final; falla si termina con error. */
export function runOnce(name, args) {
  const { status } = spawnSync(process.execPath, args, {
    cwd: root,
    env: environmentFor(name),
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(status ?? 1);
}

/** Lee `.env` y, si el proyecto trae su propio PostgreSQL, lo enciende y crea la base. */
export async function prepare({ ports = true, backendOnly = false } = {}) {
  const { created } = loadEnv();
  if (created) console.log('Se creó el archivo .env con claves nuevas para este equipo.');
  if (ports)
    await requireFreePorts([
      ...(backendOnly ? [] : [webPort()]),
      process.env.API_PORT ?? '4000',
      process.env.CHALLENGES_PORT,
    ]);
  let started = false;
  if (process.env.LOCAL_POSTGRES_PASSWORD) {
    ({ started } = await startPostgres());
    await prepareDatabase();
  }
  return { stop: () => (started ? stopPostgres() : undefined) };
}

export const migrate = () => runOnce('base', ['api/dist/database/migrate.js']);

export function requireBuild() {
  if (existsSync(join(root, '../frontend/.next/BUILD_ID'))) return;
  console.error('Falta preparar la plataforma. Ejecuta antes: npm run build');
  process.exit(1);
}

/** Los programas que dejó preparados `npm run build`. */
export function compiledServices({ backendOnly = false } = {}) {
  const env = { NODE_ENV: 'production' };
  // Cifrar contraseñas ocupa estos hilos. Con los 4 de siempre, una clase que entra a la vez hace cola.
  const threads = String(Math.max(4, Math.floor(availableParallelism() / 2)));
  const services = [
    { name: 'api', env: { ...env, UV_THREADPOOL_SIZE: threads }, args: ['api/dist/main.js'] },
    { name: 'retos', env, args: ['challenges/dist/node.js'] },
    {
      name: 'web',
      env,
      cwd: '../frontend',
      // Los proxys guardan sus conexiones hasta dos minutos: si Next las cerrara antes, alguna petición fallaría.
      args: [next, 'start', '-p', webPort(), '-H', 'localhost', '--keepAliveTimeout', '125000'],
    },
  ];
  return backendOnly ? services.slice(0, 2) : services;
}

export async function requireFreePorts(ports) {
  for (const port of ports) {
    const socket = connect({ port: Number(port), host: 'localhost', timeout: 1000 });
    const busy = await new Promise((resolve) => {
      socket.once('connect', () => resolve(true));
      for (const event of ['error', 'timeout']) socket.once(event, () => resolve(false));
    });
    socket.destroy();
    if (!busy) continue;
    console.error(
      `El puerto ${port} está ocupado. Cierra el programa que lo usa o cambia el puerto en .env.`,
    );
    process.exit(1);
  }
}

/**
 * Mantiene varios programas encendidos y los apaga todos juntos: devuelve la función que los cierra.
 * Con `watch`, un programa se reinicia cuando cambian esas carpetas.
 */
export function runServices(services, stop, log = console.log) {
  const running = new Map();
  let closing = false;

  const start = (service) => {
    const { name, args, cwd = '.', env } = service;
    const child = spawn(process.execPath, args, {
      cwd: join(root, cwd),
      env: environmentFor(name, { FORCE_COLOR: '1', NEXT_TELEMETRY_DISABLED: '1', ...env }),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    running.set(name, child);
    const label = `\x1b[${colors[name]}m${name.padEnd(6)}\x1b[0m`;
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding('utf8').on('data', (text) => {
        for (const line of text.split(/\r?\n/)) if (line.trim()) log(`${label} ${line}`);
      });
    child.on('exit', (code) => {
      if (closing || running.get(name) !== child) return;
      console.log(`${label} terminó con código ${code}.`);
      if (!service.watch) close(1);
    });
  };

  const close = async (code) => {
    if (closing) return;
    closing = true;
    for (const child of running.values()) kill(child);
    await stop();
    process.exit(code);
  };

  for (const service of services) {
    start(service);
    let timer;
    for (const folder of service.watch ?? [])
      watch(join(root, folder), { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          kill(running.get(service.name));
          start(service);
        }, 300);
      });
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => close(0));
  return close;
}

/** En Windows, detener un programa deja vivos los que él abrió: hay que cerrar el grupo completo. */
function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGTERM');
}
