import {
  type AdminInvitation,
  type AdminPerson,
  idSchema,
  invitationSchema,
  type Page,
  pageQuerySchema,
  personUpdateSchema,
  type SecretLink,
} from '@innovaverso/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { PeopleService } from './people.service.js';

const id = { schema: idSchema };

@ApiTags('Administrar personas')
@Controller('o/:slug/admin')
@Access('admin')
export class AdminPeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get('people')
  list(
    @Org() ctx: OrgContext,
    @Query({ schema: pageQuerySchema }) query: z.output<typeof pageQuerySchema>,
  ): Promise<Page<AdminPerson>> {
    return this.people.list(ctx, query);
  }

  @Patch('people/:id')
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Param('id', id) person: string,
    @Body({ schema: personUpdateSchema }) body: z.output<typeof personUpdateSchema>,
  ): Promise<void> {
    return this.people.update(ctx, person, body);
  }

  @Post('people/:id/password-link')
  passwordLink(@Org() ctx: OrgContext, @Param('id', id) person: string): Promise<SecretLink> {
    return this.people.passwordLink(ctx, person);
  }

  @Get('invitations')
  invitations(@Org() ctx: OrgContext): Promise<AdminInvitation[]> {
    return this.people.invitations(ctx);
  }

  @Post('invitations')
  invite(
    @Org() ctx: OrgContext,
    @Body({ schema: invitationSchema }) body: z.output<typeof invitationSchema>,
  ): Promise<SecretLink> {
    return this.people.invite(ctx, body);
  }

  @Delete('invitations/:id')
  @HttpCode(204)
  cancel(@Org() ctx: OrgContext, @Param('id', id) invitation: string): Promise<void> {
    return this.people.cancelInvitation(ctx, invitation);
  }
}
