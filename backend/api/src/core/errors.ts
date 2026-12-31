import { type ApiErrorBody, fieldErrors } from '@innovaverso/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';

/** Error con un mensaje en español que se muestra tal cual en la web. */
export class ApiError extends HttpException {
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    const body: ApiErrorBody = { statusCode: status, code, message, ...(fields && { fields }) };
    super(body, status);
  }
}

export const badField = (field: string, message: string) =>
  new ApiError(400, 'invalid', message, { [field]: message });
export const forbidden = (code: string, message: string) => new ApiError(403, code, message);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);
export const notFound = (message = 'No existe o ya no está disponible.') =>
  new ApiError(404, 'not_found', message);
export const tooMany = (seconds: number, message: string) => {
  const wait =
    seconds < 90 ? `${Math.max(1, Math.ceil(seconds))} segundos` : `${Math.ceil(seconds / 60)} minutos`;
  return new ApiError(429, 'too_many', `${message} Espera ${wait} y vuelve a intentarlo.`);
};

const generic: Record<number, [code: string, message: string]> = {
  400: ['invalid', 'La petición no se entiende.'],
  401: ['signed_out', 'Entra con tu cuenta para continuar.'],
  403: ['forbidden', 'No tienes permiso para hacer esto.'],
  404: ['not_found', 'No existe o ya no está disponible.'],
  413: ['too_large', 'El archivo o el texto es demasiado grande.'],
  415: ['unsupported', 'Ese formato no se acepta.'],
};

/** Convierte cualquier fallo en la forma común de la API, sin mostrar detalles internos. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.describe(error);
    if (response.headersSent) return response.end();
    response.status(body.statusCode).json(body);
  }

  private describe(error: unknown): ApiErrorBody {
    if (error instanceof ApiError) return error.getResponse() as ApiErrorBody;
    // Los analizadores de Express lanzan errores con `status`, no excepciones de Nest.
    const status =
      error instanceof HttpException ? error.getStatus() : (error as { status?: unknown } | null)?.status;
    const known = typeof status === 'number' ? generic[status] : undefined;
    if (known) return { statusCode: status as number, code: known[0], message: known[1] };
    // Quien subía un archivo lo canceló o perdió la conexión: no es un fallo que haya que revisar.
    if (error instanceof Error && error.message === 'Request aborted')
      return { statusCode: 400, code: 'aborted', message: 'La subida se interrumpió.' };
    this.logger.error(error);
    return { statusCode: 500, code: 'internal', message: 'Algo falló de nuestro lado. Vuelve a intentarlo.' };
  }
}

/** Valida cuerpo, ruta y parámetros con los esquemas de `@innovaverso/contracts`. */
export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) => {
    const fields = fieldErrors(issues);
    const messages = Object.values(fields);
    const message = messages.length === 1 ? messages[0]! : `Hay ${messages.length} datos por corregir.`;
    return new ApiError(400, 'invalid', message, fields);
  },
});

/** Reconoce el choque con un dato que ya existe; Drizzle guarda el error original en `cause`. */
export function isDuplicate(error: unknown, constraint: string): boolean {
  const cause = ((error as { cause?: unknown })?.cause ?? error) as { code?: string; constraint?: string };
  return cause?.code === '23505' && cause.constraint === constraint;
}
