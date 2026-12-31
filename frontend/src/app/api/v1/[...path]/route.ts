import type { ApiErrorBody } from '@innovaverso/contracts';
import type { NextRequest } from 'next/server';
import { apiUrl } from '@/lib/server-api';

/** Lo único que la API necesita saber de la petición original. */
const passedOn = [
  'accept',
  'content-type',
  'cookie',
  'if-none-match',
  'origin',
  'sec-fetch-site',
  'user-agent',
  'x-forwarded-for',
];
/** Describen la conexión con la API, no la respuesta: la del navegador tiene las suyas. */
const ownToTheConnection = ['connection', 'keep-alive', 'transfer-encoding'];

/**
 * El navegador habla siempre con la dirección de la página; la API no se publica aparte. No se usan los
 * desvíos (`rewrites`) de Next porque cortan los archivos a los 10 MB y reparten todo entre 256
 * conexiones: con tanta gente mirando los avisos en vivo, la plataforma dejaría de responder.
 */
async function forward(request: NextRequest): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  // Un `..` disimulado podría apuntar fuera de la API pública.
  if (!pathname.startsWith('/api/v1/')) return new Response(null, { status: 404 });

  const headers = new Headers({
    'x-forwarded-host': request.headers.get('host') ?? '',
    'accept-encoding': 'identity',
  });
  for (const name of passedOn) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // `duplex` permite enviar un archivo mientras todavía se está recibiendo.
  const init: RequestInit & { duplex: 'half' } = {
    method: request.method,
    headers,
    body: request.body,
    signal: request.signal,
    cache: 'no-store',
    redirect: 'manual',
    duplex: 'half',
  };
  try {
    const reply = await fetch(apiUrl + pathname + search, init);
    const received = new Headers(reply.headers);
    for (const name of ownToTheConnection) received.delete(name);
    const isLive = received.get('content-type')?.startsWith('text/event-stream');
    const content = isLive && reply.body ? untilCut(reply.body) : reply.body;
    return new Response(content, { status: reply.status, headers: received });
  } catch (error) {
    // Quien preguntaba cerró la página o perdió la conexión: ya no hay a quién responder.
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error('La API no responde.', error);
    const body: ApiErrorBody = {
      statusCode: 502,
      code: 'unavailable',
      message: 'La plataforma no responde en este momento. Vuelve a intentarlo en unos segundos.',
    };
    return Response.json(body, { status: 502 });
  }
}

/** Si la API se reinicia, los avisos en vivo terminan sin más: cada navegador vuelve a conectarse solo. */
function untilCut(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream({
    async pull(controller) {
      const { value } = await reader.read().catch(() => ({ value: undefined }));
      if (value) controller.enqueue(value);
      else controller.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

export { forward as DELETE, forward as GET, forward as PATCH, forward as POST, forward as PUT };
