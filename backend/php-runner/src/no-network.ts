// Quita la red a todo este programa: una página de un reto no puede salir a ninguna parte.
import { createRequire, syncBuiltinESMExports } from 'node:module';

const require = createRequire(import.meta.url);
const closed = () => {
  throw new Error('Sin red');
};
const exits = [
  'connect',
  'createConnection',
  'createSocket',
  'createServer',
  'request',
  'get',
  'lookup',
  'lookupService',
  'resolve',
  'resolve4',
  'resolve6',
  'resolveAny',
  'reverse',
];
for (const name of ['net', 'tls', 'dgram', 'http', 'https', 'http2', 'dns', 'dns/promises']) {
  const module = require(`node:${name}`);
  for (const exit of exits) if (exit in module) module[exit] = closed;
}
require('node:net').Socket.prototype.connect = closed;
syncBuiltinESMExports();
Object.assign(globalThis, { fetch: closed, WebSocket: closed, EventSource: closed });
