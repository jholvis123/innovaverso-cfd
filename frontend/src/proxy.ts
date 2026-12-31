import { type NextRequest, NextResponse } from 'next/server';

const domain = process.env.APP_DOMAIN ?? 'localhost:3000';
const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * Cada organización tiene su subdominio. Aquí `colegio.dominio/retos` pasa a ser la ruta interna
 * `/o/colegio/retos`, y todas las páginas salen con su política de seguridad.
 */
export function proxy(request: NextRequest): NextResponse {
  const host = request.headers.get('host')?.toLowerCase() ?? '';
  const url = request.nextUrl.clone();
  const slug = host.endsWith(`.${domain}`) ? host.slice(0, -domain.length - 1) : null;
  if (host !== domain && !(slug && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)))
    return new NextResponse('Dirección desconocida', { status: 421 });
  const discovery = url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml';
  const publicPage = url.pathname === '/' || (!slug && url.pathname === '/crear');
  // La ruta interna no se usa a mano: así la sesión de una organización queda solo en su dirección.
  if (url.pathname === '/o' || url.pathname.startsWith('/o/')) url.pathname = '/no-existe';
  else if (slug && !discovery) url.pathname = `/o/${slug}${url.pathname === '/' ? '' : url.pathname}`;

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = contentPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  // Siempre lo decide esta función: lo que traiga la petición no cuenta.
  headers.delete('x-org-slug');
  if (slug) headers.set('x-org-slug', slug);
  headers.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  const response = NextResponse.rewrite(url, { request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cache-Control', 'private, no-store');
  if (!publicPage && !discovery) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

const contentPolicy = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${isDevelopment ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

export const config = {
  matcher: ['/((?!api/|sounds/|_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
