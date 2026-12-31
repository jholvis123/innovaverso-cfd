import type { WebCopy } from '@innovaverso/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { Config } from '../core/config.js';
import type { OrgContext } from '../core/context.js';
import { ApiError } from '../core/errors.js';
import { derive } from '../core/secrets.js';
import type { challenges } from '../database/schema.js';

type ChallengeRow = Pick<typeof challenges.$inferSelect, 'id' | 'template' | 'templateConfig'>;

/**
 * Copias de los retos web. La dirección y la respuesta de cada copia salen de una clave secreta, el
 * reto y el equipo: no se guardan en ningún sitio y no se pueden adivinar.
 */
@Injectable()
export class WebCopiesService {
  private readonly logger = new Logger('WebCopies');

  constructor(private readonly config: Config) {}

  /** Parte de la respuesta que va entre llaves, distinta para cada equipo. */
  secretOf(challengeId: string, owner: string): string {
    return derive(this.config.answersSecret, `respuesta:${challengeId}:${owner}`);
  }

  answerOf(ctx: OrgContext, challengeId: string, owner: string): string {
    return `${ctx.event.answerPrefix}{${this.secretOf(challengeId, owner)}}`;
  }

  /** Abre la copia del equipo, o la reinicia si `fresh`. Quien organiza tiene su propia copia de prueba. */
  async open(ctx: OrgContext, challenge: ChallengeRow, owner: string, fresh: boolean): Promise<WebCopy> {
    const id = derive(this.config.answersSecret, `copia:${challenge.id}:${owner}`, 26);
    const { controlUrl, secret } = this.config.challenges;
    try {
      const response = await fetch(`${controlUrl}/_control/copies/${id}`, {
        method: fresh ? 'POST' : 'PUT',
        headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          template: challenge.template,
          config: challenge.templateConfig,
          answer: this.answerOf(ctx, challenge.id, owner),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`El servicio de retos respondió ${response.status}`);
    } catch (error) {
      this.logger.error(error);
      throw new ApiError(
        503,
        'copies_unavailable',
        'No pudimos abrir tu copia del reto. Prueba otra vez en un minuto.',
      );
    }
    return { url: this.config.challengeCopyUrl(id) };
  }
}
