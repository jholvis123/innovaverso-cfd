import { Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { sql, TransactionRollbackError } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../database/schema.js';
import { Config } from './config.js';

type Schema = typeof schema;
export type Tx = Parameters<Parameters<NodePgDatabase<Schema>['transaction']>[0]>[0];

@Injectable()
export class Database implements OnModuleInit, OnApplicationShutdown {
  private readonly pool: pg.Pool;
  private readonly afterCommitActions = new WeakMap<Tx, (() => void)[]>();
  /** Acceso sin organización: solo sirve para las cuentas y el perfil público. */
  readonly global: NodePgDatabase<Schema>;

  constructor(config: Config) {
    this.pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20, idleTimeoutMillis: 30_000 });
    this.global = drizzle(this.pool, { schema, casing: 'snake_case' });
  }

  async onModuleInit() {
    const { rows } = await this.pool.query(
      'select rolsuper or rolbypassrls as unsafe from pg_roles where rolname = current_user',
    );
    if (rows[0]?.unsafe !== false)
      throw new Error(
        'DATABASE_URL usa un usuario que se salta la separación entre organizaciones. Usa uno restringido.',
      );
  }

  onApplicationShutdown() {
    return this.pool.end();
  }

  /** Todo lo que se haga dentro de `work` ve y cambia solo filas de esa organización. */
  org<T>(orgId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.scoped('app.org_id', orgId, work);
  }

  /** Hace `work` y lo deshace: descubre los errores antes de empezar algo que tarda. */
  async rehearse(orgId: string, work: (tx: Tx) => Promise<unknown>): Promise<void> {
    const undone = this.org(orgId, async (tx) => {
      await work(tx);
      tx.rollback();
    });
    await undone.catch((error) => {
      if (!(error instanceof TransactionRollbackError)) throw error;
    });
  }

  /** Acceso a las membresías de una persona, en todas sus organizaciones. */
  user<T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.scoped('app.user_id', userId, work);
  }

  /** Deja una acción para cuando la transacción se confirme. Si se deshace, no se ejecuta. */
  afterCommit(tx: Tx, action: () => void): void {
    this.afterCommitActions.get(tx)?.push(action);
  }

  private async scoped<T>(setting: string, value: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    const actions: (() => void)[] = [];
    const result = await this.global.transaction(async (tx) => {
      this.afterCommitActions.set(tx, actions);
      // `true`: el valor desaparece al terminar la transacción y no pasa a la siguiente petición.
      await tx.execute(sql`select set_config(${setting}, ${value}, true)`);
      return work(tx);
    });
    for (const action of actions) action();
    return result;
  }
}
