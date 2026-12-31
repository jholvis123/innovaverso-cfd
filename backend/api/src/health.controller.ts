import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { Access } from './core/access.js';
import { Database } from './core/database.js';

@ApiTags('Salud')
@Controller('health')
@Access('public')
export class HealthController {
  constructor(private readonly db: Database) {}

  /** Responde solo si la base también responde. */
  @Get()
  async check(): Promise<{ status: 'ok' }> {
    await this.db.global.execute(sql`select 1`);
    return { status: 'ok' };
  }
}
