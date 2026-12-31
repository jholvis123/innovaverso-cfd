import { WEB_TEMPLATE_IDS, webTemplateConfigSchema } from '@innovaverso/contracts';
import type { Hono } from 'hono';
import { z } from 'zod';
import { sites } from './templates/index.js';

export const copySchema = z.object({
  template: z.enum(WEB_TEMPLATE_IDS),
  config: webTemplateConfigSchema,
  answer: z.string().min(1).max(200),
});
type CopySpec = z.output<typeof copySchema>;

interface Copy {
  site: Hono;
  spec: string;
  usedAt: number;
}

const hour = 60 * 60 * 1000;

/**
 * Copias abiertas, en memoria. No se guardan en disco: la API puede volver a pedir cualquiera con los
 * mismos datos, así que perderlas solo obliga a abrir el reto otra vez.
 */
export class Copies {
  private readonly copies = new Map<string, Copy>();

  constructor(
    private readonly max = 5000,
    private readonly idle = 3 * hour,
    private readonly now: () => number = Date.now,
  ) {}

  open(id: string, spec: CopySpec): void {
    const key = JSON.stringify(spec);
    const known = this.copies.get(id);
    const site = known?.spec === key ? known.site : sites[spec.template](spec);
    this.touch(id, { site, spec: key, usedAt: this.now() });
    this.closeIdle();
  }

  find(id: string): Hono | null {
    const copy = this.copies.get(id);
    if (!copy || copy.usedAt < this.now() - this.idle) return null;
    this.touch(id, { ...copy, usedAt: this.now() });
    return copy.site;
  }

  get size(): number {
    return this.copies.size;
  }

  /** `Map` conserva el orden de entrada: lo que se usa pasa al final, y lo olvidado queda al principio. */
  private touch(id: string, copy: Copy): void {
    this.copies.delete(id);
    this.copies.set(id, copy);
  }

  private closeIdle(): void {
    for (const [id, copy] of this.copies) {
      if (this.copies.size <= this.max && copy.usedAt >= this.now() - this.idle) return;
      this.copies.delete(id);
    }
  }
}
