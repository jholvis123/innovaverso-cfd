import type { ApiErrorBody } from '@innovaverso/contracts';

/** Error de la API con su mensaje en español, listo para mostrar. */
export class ApiError extends Error {
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(body: Pick<ApiErrorBody, 'code' | 'message' | 'fields'>) {
    super(body.message);
    this.code = body.code;
    this.fields = body.fields ?? {};
  }
}

/** Lo que se le dice a la persona cuando algo no se pudo cargar. */
export const messageOf = (failure: unknown): string =>
  failure instanceof ApiError ? failure.message : 'Algo falló. Vuelve a intentarlo.';

const offline = new ApiError({
  code: 'offline',
  message: 'No hay conexión con la página. Revisa tu internet y vuelve a intentarlo.',
});

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      cache: 'no-store',
      ...(body !== undefined && {
        body: isForm ? body : JSON.stringify(body),
        ...(!isForm && { headers: { 'content-type': 'application/json' } }),
      }),
    });
  } catch {
    throw offline;
  }
  if (response.status === 204) return undefined as T;
  const content = await response.json().catch(() => null);
  if (response.ok) return content;
  throw new ApiError(
    content?.message
      ? content
      : { code: 'internal', message: 'Algo falló de nuestro lado. Vuelve a intentarlo.' },
  );
}

/** Peticiones desde el navegador, siempre a la misma dirección de la página. */
export const api = {
  get: <T>(path: string) => send<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => send<T>('POST', path, body),
  put: <T = void>(path: string, body?: unknown) => send<T>('PUT', path, body),
  patch: <T = void>(path: string, body?: unknown) => send<T>('PATCH', path, body),
  delete: <T = void>(path: string) => send<T>('DELETE', path),
};
