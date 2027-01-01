import {
  type AdminInvitation,
  type AdminPerson,
  type AdminPersonDetail,
  type Credentials,
  idSchema,
  invitationSchema,
  newPeopleSchema,
  type Page,
  peopleIdsSchema,
  peopleQuerySchema,
  peopleUpdateSchema,
  personUpdateSchema,
  type SecretLink,
} from '@innovaverso/contracts';
import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { InvitationsService } from './invitations.service.js';
import { PeopleService } from './people.service.js';

const id = { schema: idSchema };
type Ids = z.output<typeof peopleIdsSchema>;

@ApiTags('Administrar personas')
@Controller('o/:slug/admin')
@Access('admin')
export class AdminPeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get('people')
  list(
    @Org() ctx: OrgContext,
    @Query({ schema: peopleQuerySchema }) query: z.output<typeof peopleQuerySchema>,
  ): Promise<Page<AdminPerson>> {
    return this.people.list(ctx, query);
  }

  @Post('people')
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: newPeopleSchema }) body: z.output<typeof newPeopleSchema>,
  ): Promise<Credentials[]> {
    return this.people.create(ctx, body.people);
  }

  @Patch('people')
  @HttpCode(204)
  block(
    @Org() ctx: OrgContext,
    @Body({ schema: peopleUpdateSchema }) body: z.output<typeof peopleUpdateSchema>,
  ): Promise<void> {
    return this.people.block(ctx, body.ids, body.blocked);
  }

  @Post('people/delete')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext, @Body({ schema: peopleIdsSchema }) body: Ids): Promise<void> {
    return this.people.remove(ctx, body.ids);
  }

  @Post('people/enroll')
  @HttpCode(204)
  enroll(@Org() ctx: OrgContext, @Body({ schema: peopleIdsSchema }) body: Ids): Promise<void> {
    return this.people.enroll(ctx, body.ids);
  }

  @Post('people/passwords')
  newPasswords(@Org() ctx: OrgContext, @Body({ schema: peopleIdsSchema }) body: Ids): Promise<Credentials[]> {
    return this.people.newPasswords(ctx, body.ids);
  }

  @Get('people.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="personas.csv"')
  @Header('Cache-Control', 'private, no-store')
  csv(@Org() ctx: OrgContext): Promise<string> {
    return this.people.csv(ctx);
  }

  @Get('people/:id')
  detail(@Org() ctx: OrgContext, @Param('id', id) person: string): Promise<AdminPersonDetail> {
    return this.people.detail(ctx, person);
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
}

@ApiTags('Administrar personas')
@Controller('o/:slug/admin/invitations')
@Access('admin')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  list(@Org() ctx: OrgContext): Promise<AdminInvitation[]> {
    return this.invitations.list(ctx);
  }

  @Post()
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: invitationSchema }) body: z.output<typeof invitationSchema>,
  ): Promise<SecretLink> {
    return this.invitations.create(ctx, body);
  }

  @Delete(':id')
  @HttpCode(204)
  cancel(@Org() ctx: OrgContext, @Param('id', id) invitation: string): Promise<void> {
    return this.invitations.cancel(ctx, invitation);
  }
}
