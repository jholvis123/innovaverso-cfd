import {
  type AdminTeam,
  type AdminTeamDetail,
  awardSchema,
  createTeamSchema,
  idSchema,
  joinTeamSchema,
  type MyTeam,
  myTeamUpdateSchema,
  newTeamSchema,
  type PersonCard,
  type PersonProfile,
  type TeamCard,
  type TeamDetail,
  teamIdsSchema,
  teamsUpdateSchema,
  teamUpdateSchema,
} from '@innovaverso/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { AdminTeamsService } from './admin-teams.service.js';
import { TeamsService } from './teams.service.js';

const id = { schema: idSchema };

@ApiTags('Equipos')
@Controller('o/:slug')
@Access('player')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get('teams')
  list(@Org() ctx: OrgContext): Promise<TeamCard[]> {
    return this.teams.list(ctx);
  }

  @Get('teams/:id')
  detail(@Org() ctx: OrgContext, @Param('id', id) team: string): Promise<TeamDetail> {
    return this.teams.detail(ctx, team);
  }

  @Get('people')
  people(@Org() ctx: OrgContext): Promise<PersonCard[]> {
    return this.teams.people(ctx);
  }

  @Get('people/:id')
  person(@Org() ctx: OrgContext, @Param('id', id) person: string): Promise<PersonProfile> {
    return this.teams.person(ctx, person);
  }

  @Get('team')
  mine(@Org() ctx: OrgContext): Promise<MyTeam> {
    return this.teams.mine(ctx);
  }

  @Post('team')
  @HttpCode(204)
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: createTeamSchema }) body: z.output<typeof createTeamSchema>,
  ): Promise<void> {
    return this.teams.create(ctx, body);
  }

  @Patch('team')
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Body({ schema: myTeamUpdateSchema }) body: z.output<typeof myTeamUpdateSchema>,
  ): Promise<void> {
    return this.teams.update(ctx, body);
  }

  @Delete('team')
  @HttpCode(204)
  dissolve(@Org() ctx: OrgContext): Promise<void> {
    return this.teams.dissolve(ctx);
  }

  @Post('team/join')
  @HttpCode(204)
  join(
    @Org() ctx: OrgContext,
    @Body({ schema: joinTeamSchema }) body: z.output<typeof joinTeamSchema>,
  ): Promise<void> {
    return this.teams.join(ctx, body.code);
  }

  @Post('team/leave')
  @HttpCode(204)
  leave(@Org() ctx: OrgContext): Promise<void> {
    return this.teams.leave(ctx);
  }

  @Post('team/code')
  @HttpCode(200)
  renewCode(@Org() ctx: OrgContext): Promise<{ joinCode: string }> {
    return this.teams.renewCode(ctx);
  }

  @Delete('team/members/:id')
  @HttpCode(204)
  removeMember(@Org() ctx: OrgContext, @Param('id', id) person: string): Promise<void> {
    return this.teams.removeMember(ctx, person);
  }
}

@ApiTags('Administrar equipos')
@Controller('o/:slug/admin/teams')
@Access('admin')
export class AdminTeamsController {
  constructor(private readonly teams: AdminTeamsService) {}

  @Get()
  list(@Org() ctx: OrgContext): Promise<AdminTeam[]> {
    return this.teams.list(ctx);
  }

  @Post()
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: newTeamSchema }) body: z.output<typeof newTeamSchema>,
  ): Promise<{ id: string }> {
    return this.teams.create(ctx, body);
  }

  @Patch()
  @HttpCode(204)
  updateMany(
    @Org() ctx: OrgContext,
    @Body({ schema: teamsUpdateSchema }) { ids, ...changes }: z.output<typeof teamsUpdateSchema>,
  ): Promise<void> {
    return this.teams.updateMany(ctx, ids, changes);
  }

  @Post('delete')
  @HttpCode(204)
  remove(
    @Org() ctx: OrgContext,
    @Body({ schema: teamIdsSchema }) body: z.output<typeof teamIdsSchema>,
  ): Promise<void> {
    return this.teams.remove(ctx, body.ids);
  }

  @Get(':id')
  detail(@Org() ctx: OrgContext, @Param('id', id) team: string): Promise<AdminTeamDetail> {
    return this.teams.detail(ctx, team);
  }

  @Patch(':id')
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Param('id', id) team: string,
    @Body({ schema: teamUpdateSchema }) body: z.output<typeof teamUpdateSchema>,
  ): Promise<void> {
    return this.teams.update(ctx, team, body);
  }

  @Post(':id/awards')
  @HttpCode(204)
  award(
    @Org() ctx: OrgContext,
    @Param('id', id) team: string,
    @Body({ schema: awardSchema }) body: z.output<typeof awardSchema>,
  ): Promise<void> {
    return this.teams.award(ctx, team, body.points, body.reason);
  }

  @Delete(':id/awards/:award')
  @HttpCode(204)
  removeAward(
    @Org() ctx: OrgContext,
    @Param('id', id) team: string,
    @Param('award', id) award: string,
  ): Promise<void> {
    return this.teams.removeAward(ctx, team, award);
  }
}
