import { idSchema, type UploadedSite } from '@innovaverso/contracts';
import { Controller, Get, Param, Post, type StreamableFile, UploadedFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { download } from '../files/download.js';
import { FileStorage } from '../files/file-storage.js';
import { maxSite, requireFile, SingleFile, type UploadedFileInfo } from '../files/uploads.js';
import { exampleSite } from './example.js';
import { fileName, SitesService } from './sites.service.js';

@ApiTags('Administrar retos')
@Controller('o/:slug/admin/sites')
@Access('author')
export class SitesController {
  constructor(
    private readonly sites: SitesService,
    private readonly storage: FileStorage,
  ) {}

  @Post()
  @SingleFile(maxSite)
  upload(@Org() ctx: OrgContext, @UploadedFile() file?: UploadedFileInfo): Promise<UploadedSite> {
    return this.sites.upload(ctx, requireFile(file));
  }

  @Get('example')
  example(): StreamableFile {
    const file = exampleSite();
    return download(file, 'pagina-de-ejemplo.zip', file.length);
  }

  @Get(':id/:name')
  async file(@Org() ctx: OrgContext, @Param('id', { schema: idSchema }) id: string): Promise<StreamableFile> {
    const row = await this.sites.find(ctx, id);
    return download(this.storage.read(row.storageKey), fileName(row), row.size);
  }
}
