import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { lt } from 'drizzle-orm';
import { attemptCounters, sessions, verifications } from '../database/schema.js';
import { Database } from './database.js';

const hour = 60 * 60 * 1000;

/** Borra cada hora lo que ya venció: contadores de intentos, sesiones y pases de un solo uso. */
@Injectable()
export class Maintenance implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Maintenance');
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: Database) {}

  onModuleInit() {
    this.timer = setInterval(() => this.clean().catch((error) => this.logger.error(error)), hour);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async clean(now = new Date()): Promise<void> {
    await this.db.global.delete(attemptCounters).where(lt(attemptCounters.resetAt, now));
    await this.db.global.delete(sessions).where(lt(sessions.expiresAt, now));
    await this.db.global.delete(verifications).where(lt(verifications.expiresAt, now));
  }
}
