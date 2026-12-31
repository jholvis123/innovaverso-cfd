import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { attemptCounters } from '../database/schema.js';
import { Database } from './database.js';
import { tooMany } from './errors.js';

/** Cuenta intentos en la base, así el límite es el mismo para todas las copias de la API. */
@Injectable()
export class Limits {
  constructor(private readonly db: Database) {}

  /** Suma un intento y falla si se pasa del máximo dentro del plazo. */
  async hit(key: string, max: number, seconds: number, message: string): Promise<void> {
    const reset = sql`now() + make_interval(secs => ${seconds})`;
    const expired = sql`${attemptCounters.resetAt} < now()`;
    const [row] = await this.db.global
      .insert(attemptCounters)
      .values({ key, count: 1, resetAt: reset as never })
      .onConflictDoUpdate({
        target: attemptCounters.key,
        set: {
          count: sql`case when ${expired} then 1 else ${attemptCounters.count} + 1 end`,
          resetAt: sql`case when ${expired} then ${reset} else ${attemptCounters.resetAt} end`,
        },
      })
      .returning();
    if (row!.count > max) throw tooMany((row!.resetAt.getTime() - Date.now()) / 1000, message);
  }

  async clear(key: string): Promise<void> {
    await this.db.global.delete(attemptCounters).where(eq(attemptCounters.key, key));
  }
}
