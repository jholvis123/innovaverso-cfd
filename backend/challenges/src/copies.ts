/** Lo que atiende las visitas de una copia. */
export interface WebSite {
  fetch(request: Request): Response | Promise<Response>;
  /** Bytes que ocupa lo que cambió desde que se abrió. */
  readonly weight?: number;
}

interface Copy {
  site: WebSite;
  spec: string;
  usedAt: number;
}

const hour = 60 * 60 * 1000;
const maxBytes = 512 * 1024 * 1024;
const checkEvery = 10_000;

/**
 * Copias abiertas, en memoria. No se guardan en disco: la API puede volver a pedir cualquiera con los
 * mismos datos, así que perderlas solo obliga a abrir el reto otra vez.
 */
export class Copies {
  private readonly copies = new Map<string, Copy>();
  private checkedAt = 0;

  constructor(
    private readonly max = 5000,
    private readonly idle = 3 * hour,
    private readonly now: () => number = Date.now,
  ) {}

  /** Con los mismos datos, la copia sigue como estaba; con otros, empieza de nuevo. */
  open(id: string, data: object, create: () => WebSite): void {
    const spec = JSON.stringify(data);
    const known = this.copies.get(id);
    this.touch(id, { site: known?.spec === spec ? known.site : create(), spec, usedAt: this.now() });
    this.closeForgotten();
  }

  find(id: string): WebSite | null {
    if (this.now() - this.checkedAt >= checkEvery) this.closeForgotten();
    const copy = this.copies.get(id);
    if (!copy || copy.usedAt < this.now() - this.idle) return null;
    this.touch(id, { ...copy, usedAt: this.now() });
    return copy.site;
  }

  close(id: string): void {
    this.copies.delete(id);
  }

  get size(): number {
    return this.copies.size;
  }

  /** `Map` conserva el orden de entrada: lo que se usa pasa al final, y lo olvidado queda al principio. */
  private touch(id: string, copy: Copy): void {
    this.copies.delete(id);
    this.copies.set(id, copy);
  }

  private closeForgotten(): void {
    this.checkedAt = this.now();
    let bytes = 0;
    for (const { site } of this.copies.values()) bytes += site.weight ?? 0;
    for (const [id, { site, usedAt }] of this.copies) {
      const crowded = this.copies.size > this.max || bytes > maxBytes;
      if (!crowded && usedAt >= this.now() - this.idle) return;
      this.copies.delete(id);
      bytes -= site.weight ?? 0;
    }
  }
}
