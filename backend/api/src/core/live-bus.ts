import { randomUUID } from 'node:crypto';
import type { LiveMessage } from '@innovaverso/contracts';
import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { Subject } from 'rxjs';
import { Config } from './config.js';
import { Database, type Tx } from './database.js';

interface Audience {
  /** Equipo que provocó el aviso: lo recibe aunque el marcador esté congelado. */
  teamId?: string | undefined;
  /** Es algo que solo le importa a ese equipo. */
  teamOnly?: boolean;
  /** Divisiones que pueden ver el reto del que habla; sin lista, todas. */
  divisionIds?: string[] | null;
}

export interface LiveEnvelope extends Audience {
  orgId: string;
  message: LiveMessage;
}

/**
 * Avisos en vivo. Se publican dentro de la transacción: si algo falla y se deshace, el aviso no sale.
 * Esta copia de la API los recibe en cuanto se confirma el cambio, antes de responder; las demás, por
 * LISTEN/NOTIFY de PostgreSQL.
 */
@Injectable()
export class LiveBus implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('LiveBus');
  private readonly source = randomUUID();
  private readonly subject = new Subject<LiveEnvelope>();
  private client?: pg.Client;
  private closed = false;
  readonly messages = this.subject.asObservable();

  constructor(
    private readonly config: Config,
    private readonly db: Database,
  ) {}

  onModuleInit() {
    return this.listen();
  }

  async onApplicationShutdown() {
    this.closed = true;
    this.subject.complete();
    await this.client?.end();
  }

  async publish(tx: Tx, orgId: string, message: LiveMessage, audience: Audience = {}): Promise<void> {
    const envelope: LiveEnvelope = { orgId, message, ...audience };
    await tx.execute(sql`select pg_notify('live', ${JSON.stringify({ ...envelope, source: this.source })})`);
    this.db.afterCommit(tx, () => this.subject.next(envelope));
  }

  private async listen(): Promise<void> {
    const client = new pg.Client({ connectionString: this.config.databaseUrl });
    client.on('notification', ({ payload }) => {
      const { source, ...envelope } = JSON.parse(payload!) as LiveEnvelope & { source: string };
      if (source !== this.source) this.subject.next(envelope);
    });
    client.on('error', () => {});
    client.on('end', () => {
      if (this.closed) return;
      this.logger.warn('Se cortó la conexión de los avisos en vivo. Reintento en 2 segundos.');
      setTimeout(() => this.listen().catch(() => client.emit('end')), 2000);
    });
    await client.connect();
    await client.query('listen live');
    this.client = client;
  }
}
