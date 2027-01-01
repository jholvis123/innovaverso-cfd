import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { customFields, divisions, events, organizations } from '../database/schema.js';
import type { OrgContext } from './context.js';
import { Database } from './database.js';
import { LiveBus } from './live-bus.js';

type OrgState = Pick<OrgContext, 'org' | 'event' | 'divisions' | 'fields'>;

const lifetime = 10_000;

/**
 * Organización y evento actual de cada dirección. Se consultan en todas las peticiones y casi nunca
 * cambian, así que se recuerdan unos segundos; un cambio de ajustes los renueva al momento.
 */
@Injectable()
export class Directory {
  private readonly cache = new Map<string, { until: number; state: Promise<OrgState | null> }>();

  constructor(
    private readonly db: Database,
    live: LiveBus,
  ) {
    live.messages.subscribe(({ orgId, message }) => {
      if (message.type === 'event') void this.forget(orgId);
    });
  }

  find(slug: string): Promise<OrgState | null> {
    const known = this.cache.get(slug);
    if (known && known.until > Date.now()) return known.state;
    if (this.cache.size > 5000) this.cache.clear();
    const state = this.load(slug);
    this.cache.set(slug, { until: Date.now() + lifetime, state });
    state.catch(() => this.cache.delete(slug));
    return state;
  }

  async forget(orgId: string): Promise<void> {
    for (const [slug, { state }] of this.cache) {
      const value = await state.catch(() => null);
      if (value?.org.id === orgId) this.cache.delete(slug);
    }
  }

  private async load(slug: string): Promise<OrgState | null> {
    const [org] = await this.db.global.select().from(organizations).where(eq(organizations.slug, slug));
    if (!org) return null;
    return this.db.org(org.id, async (tx) => {
      const [event] = await tx.select().from(events).where(eq(events.isCurrent, true));
      const list = await tx
        .select({ id: divisions.id, name: divisions.name })
        .from(divisions)
        .where(and(eq(divisions.eventId, event!.id)))
        .orderBy(asc(divisions.position), asc(divisions.name));
      const rows = await tx.select().from(customFields).orderBy(asc(customFields.position));
      const fields = (owner: 'person' | 'team') =>
        rows
          .filter((row) => row.owner === owner)
          .map(({ orgId: _, owner: __, position: ___, ...field }) => field);
      return {
        org,
        event: event!,
        divisions: list,
        fields: { person: fields('person'), team: fields('team') },
      };
    });
  }
}
