import {
  type BrandInput,
  brandSchema,
  type CreateOrganization,
  createOrganizationSchema,
  type OrgProfile,
  type PackItem,
  type SlugAvailability,
} from '@innovaverso/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Access } from '../core/access.js';
import { CurrentUser, Org, type OrgContext, type SessionUser } from '../core/context.js';
import { notFound } from '../core/errors.js';
import { FileStorage } from '../files/file-storage.js';
import { maxLogo, requireFile, SingleFile, type UploadedFileInfo } from '../files/uploads.js';
import { starterPackList } from '../starter-pack/pack.js';
import { logoVersion, OrganizationsService } from './organizations.service.js';

@ApiTags('Crear una página')
@Controller()
@Access('public')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get('slugs/:text')
  availability(@Param('text') text: string): Promise<SlugAvailability> {
    return this.organizations.availability(text.slice(0, 80));
  }

  /** Los retos que trae el paquete de inicio, sin sus respuestas. */
  @Get('starter-pack')
  starterPack(): PackItem[] {
    return starterPackList();
  }

  /** Con la sesión abierta usa esa cuenta; si no, `account` crea una. */
  @Post('organizations')
  create(
    @CurrentUser() user: SessionUser | null,
    @Body({ schema: createOrganizationSchema }) body: CreateOrganization,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ slug: string }> {
    return this.organizations.create(request, response, user, body);
  }
}

@ApiTags('Página de una organización')
@Controller('o/:slug')
export class ProfileController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly storage: FileStorage,
  ) {}

  /** Todo lo que necesita la web para dibujar la página, con los datos de quien la visita. */
  @Get()
  @Access('public')
  profile(@Org() ctx: OrgContext): Promise<OrgProfile> {
    return this.organizations.profile(ctx);
  }

  @Get('logo/:version')
  @Access('public')
  logo(
    @Org() { org }: OrgContext,
    @Param('version') version: string,
    @Res({ passthrough: true }) response: Response,
  ): StreamableFile {
    if (!org.logoKey || !org.logoType || logoVersion(org.logoKey) !== version)
      throw notFound('Ese logotipo ya no está.');
    response.set({
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(this.storage.read(org.logoKey), { type: org.logoType });
  }

  @Put('admin/brand')
  @HttpCode(204)
  @Access('admin')
  updateBrand(@Org() ctx: OrgContext, @Body({ schema: brandSchema }) body: BrandInput): Promise<void> {
    return this.organizations.updateBrand(ctx, body);
  }

  @Post('admin/logo')
  @HttpCode(204)
  @Access('admin')
  @SingleFile(maxLogo)
  setLogo(@Org() ctx: OrgContext, @UploadedFile() file?: UploadedFileInfo): Promise<void> {
    return this.organizations.setLogo(ctx, requireFile(file));
  }

  @Delete('admin/logo')
  @HttpCode(204)
  @Access('admin')
  removeLogo(@Org() ctx: OrgContext): Promise<void> {
    return this.organizations.removeLogo(ctx);
  }
}
