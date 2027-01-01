import { readFile } from 'node:fs/promises';
import type { UploadedSite } from '@innovaverso/contracts';
import { readUpload, reviewSite, type Site, SiteProblem, zip } from '@innovaverso/sites';
import { Injectable } from '@nestjs/common';
import { and, eq, lt, notExists, sql } from 'drizzle-orm';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, notFound } from '../core/errors.js';
import { challenges, sites } from '../database/schema.js';
import { FileStorage } from '../files/file-storage.js';
import { discard, originalName, type UploadedFileInfo } from '../files/uploads.js';

export type SiteRow = typeof sites.$inferSelect;

/** Las páginas que sube quien crea retos. */
@Injectable()
export class SitesService {
  constructor(
    private readonly db: Database,
    private readonly storage: FileStorage,
  ) {}

  /** Revisa una página y la guarda. Será de un reto cuando ese reto se guarde con ella. */
  async upload(ctx: OrgContext, file: UploadedFileInfo): Promise<UploadedSite> {
    const name = originalName(file);
    const site = await read(name, file);
    const { files, start, php, personal, warnings } = reviewSite(site);
    // Se guarda ya ordenada: sin la carpeta de más ni los archivos que añade cada sistema.
    const { key, size, sha256 } = await this.storage.write(ctx.org.id, zip(site.files));
    try {
      const { row, forgotten } = await this.db.org(ctx.org.id, async (tx) => {
        const [row] = await tx
          .insert(sites)
          .values({
            ...{ orgId: ctx.org.id, name, size, files, start, php, personal, warnings, sha256 },
            storageKey: key,
          })
          .returning();
        return { row: row!, forgotten: await this.removeForgotten(tx) };
      });
      await this.storage.remove(...forgotten);
      return siteView(ctx, row);
    } catch (error) {
      await this.storage.remove(key);
      throw error;
    }
  }

  find(ctx: OrgContext, id: string): Promise<SiteRow> {
    return this.db.org(ctx.org.id, async (tx) => {
      const [row] = await tx.select().from(sites).where(eq(sites.id, id));
      if (!row) throw notFound('Esa página ya no está.');
      return row;
    });
  }

  /** Borra las que se subieron hace más de un día y no quedaron en ningún reto. */
  private async removeForgotten(tx: Tx): Promise<string[]> {
    const rows = await tx
      .delete(sites)
      .where(
        and(
          lt(sites.createdAt, sql`now() - interval '1 day'`),
          notExists(tx.select({ id: challenges.id }).from(challenges).where(eq(challenges.siteId, sites.id))),
        ),
      )
      .returning({ key: sites.storageKey });
    return rows.map(({ key }) => key);
  }
}

async function read(name: string, file: UploadedFileInfo): Promise<Site> {
  try {
    return readUpload(name, await readFile(file.path));
  } catch (error) {
    throw error instanceof SiteProblem ? badField('file', error.message) : error;
  } finally {
    await discard(file);
  }
}

export const siteView = (ctx: OrgContext, row: SiteRow): UploadedSite => ({
  id: row.id,
  name: row.name,
  size: row.size,
  files: row.files,
  start: row.start,
  php: row.php,
  personal: row.personal,
  warnings: row.warnings,
  url: `/api/v1/o/${ctx.org.slug}/admin/sites/${row.id}/${encodeURIComponent(fileName(row))}`,
});

/** Se descarga siempre como ZIP, también si se subió una sola página. */
export const fileName = ({ name }: SiteRow): string => name.replace(/(\.[^.]*)?$/, '.zip');
