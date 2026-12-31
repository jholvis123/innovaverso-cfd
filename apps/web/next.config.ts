import { join } from 'node:path';
import type { NextConfig } from 'next';

const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000';
const root = join(import.meta.dirname, '../..');

const config: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  outputFileTracingRoot: root,
  turbopack: { root },
  // El navegador habla siempre con la misma dirección de la página; la API no se publica aparte.
  rewrites: async () => [{ source: '/api/v1/:path*', destination: `${apiUrl}/api/v1/:path*` }],
};

export default config;
