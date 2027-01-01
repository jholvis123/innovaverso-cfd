import { opensCopy, type WebCopy } from '@innovaverso/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { Config } from '../core/config.js';
import type { OrgContext } from '../core/context.js';
import { ApiError } from '../core/errors.js';
import { derive } from '../core/secrets.js';
import type { challenges } from '../database/schema.js';
import { FileStorage } from '../files/file-storage.js';
import type { SiteRow } from '../sites/sites.service.js';

export type ChallengeRow = typeof challenges.$inferSelect;
/** Un reto, con la página que subió la organización si la tiene. */
export type WebChallenge = ChallengeRow & { site: SiteRow | null };
/** Lo que hace falta de un reto para abrir una copia. */
export type CopySource = Pick<WebChallenge, 'id' | 'kind' | 'template' | 'templateConfig' | 'site'>;

/** ¿Ya se puede abrir? A un reto de página propia le falta la página mientras no se sube. */
export const hasCopy = ({ kind, site }: CopySource): boolean =>
  opensCopy(kind) && (kind !== 'site' || site !== null);

/** ¿Cada equipo tiene una respuesta distinta? */
export const hasOwnAnswers = ({ kind, site }: CopySource): boolean =>
  kind === 'template' || Boolean(site?.personal);

/**
 * Copias de los retos web. La dirección y la respuesta de cada copia salen de una clave secreta, el
 * reto y el equipo: no se guardan en ningún sitio y no se pueden adivinar.
 */
@Injectable()
export class WebCopiesService {
  private readonly logger = new Logger('WebCopies');

  constructor(
    private readonly config: Config,
    private readonly storage: FileStorage,
  ) {}

  /** Parte de la respuesta que va entre llaves, distinta para cada equipo. */
  secretOf(challengeId: string, owner: string): string {
    return derive(this.config.answersSecret, `respuesta:${challengeId}:${owner}`);
  }

  answerOf(ctx: OrgContext, challengeId: string, owner: string): string {
    return `${ctx.event.answerPrefix}{${this.secretOf(challengeId, owner)}}`;
  }

  /** Se compara solo lo que va entre llaves: cambiar el prefijo del evento no invalida las copias abiertas. */
  accepts(challengeId: string, owner: string, answer: string): boolean {
    return answer.toLowerCase().endsWith(`{${this.secretOf(challengeId, owner)}}`);
  }

  /**
   * Abre la copia del equipo; si ya estaba abierta, sigue como la dejaron. Con `reset` empieza de nuevo.
   * Quien organiza tiene la suya, de prueba.
   */
  async open(ctx: OrgContext, challenge: CopySource, owner: string, reset = false): Promise<WebCopy> {
    const { site, template, templateConfig } = challenge;
    const id = derive(this.config.answersSecret, `copia:${challenge.id}:${owner}`, 26);
    const answer = hasOwnAnswers(challenge) ? this.answerOf(ctx, challenge.id, owner) : '';
    const copy = JSON.stringify(
      site ? { site: site.sha256, answer } : { template, config: templateConfig, answer },
    );
    try {
      if (reset) await this.send('DELETE', `copies/${id}`);
      const found = await this.send('PUT', `copies/${id}`, copy);
      if (!found) {
        // El servicio de retos todavía no conoce la página, o la olvidó: se le manda y se pide otra vez.
        await this.send('PUT', `sites/${site!.sha256}`, await this.storage.content(site!.storageKey));
        if (!(await this.send('PUT', `copies/${id}`, copy))) throw new Error('La página no quedó guardada');
      }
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

  /** `false` si el servicio de retos no tiene la página que se le nombra. */
  private async send(method: string, path: string, body?: string | Buffer<ArrayBuffer>): Promise<boolean> {
    const { controlUrl, secret } = this.config.challenges;
    const response = await fetch(`${controlUrl}/_control/${path}`, {
      method,
      headers: { authorization: `Bearer ${secret}` },
      ...(body !== undefined && { body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 409) return false;
    if (!response.ok)
      throw new Error(`El servicio de retos respondió ${response.status} a ${method} ${path}`);
    return true;
  }
}
