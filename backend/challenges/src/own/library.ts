import { createHash } from 'node:crypto';
import { readSite, type Site } from '@innovaverso/sites';

const maxBytes = 256 * 1024 * 1024;

/** Páginas que subieron las organizaciones. Todas las copias de una misma página la comparten. */
export class Library {
  private readonly sites = new Map<string, { site: Site; bytes: number }>();

  find(hash: string): Site | null {
    const known = this.sites.get(hash);
    if (!known) return null;
    this.sites.delete(hash);
    this.sites.set(hash, known);
    return known.site;
  }

  /** `false` si el contenido no es el que dice ser. */
  add(hash: string, zip: Uint8Array): boolean {
    if (createHash('sha256').update(zip).digest('hex') !== hash) return false;
    const site = readSite(zip);
    const size = [...site.files.values()].reduce((sum, content) => sum + content.byteLength, 0);
    this.sites.set(hash, { site, bytes: size });
    // Lo que más tiempo lleva sin pedirse sale primero. Las copias abiertas conservan su página.
    let total = [...this.sites.values()].reduce((sum, { bytes }) => sum + bytes, 0);
    for (const [old, { bytes }] of this.sites) {
      if (total <= maxBytes || old === hash) break;
      this.sites.delete(old);
      total -= bytes;
    }
    return true;
  }
}
