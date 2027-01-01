import {
  changeEmailSchema,
  changePasswordSchema,
  type InvitationInfo,
  type Join,
  joinSchema,
  type MyAccount,
  myAccountSchema,
  newPasswordSchema,
  type SessionInfo,
  signInSchema,
} from '@innovaverso/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { asc, eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { z as schema } from 'zod';
import { Access } from '../core/access.js';
import { CurrentUser, Org, type OrgContext, type SessionUser } from '../core/context.js';
import { Database } from '../core/database.js';
import { Limits } from '../core/limits.js';
import { memberships, organizations } from '../database/schema.js';
import { AuthService } from './auth.service.js';
import { MyAccountService } from './my-account.service.js';
import { RegistrationService } from './registration.service.js';

const passSchema = schema.object({ token: schema.string().min(10).max(200) });

/** Sesión de la persona, sin importar en qué organización está. */
@ApiTags('Cuentas')
@Controller('session')
export class SessionController {
  constructor(
    private readonly auth: AuthService,
    private readonly registration: RegistrationService,
    private readonly db: Database,
    private readonly limits: Limits,
  ) {}

  /** Quién tiene la sesión abierta y qué páginas puede administrar o visitar. */
  @Get()
  @Access('public')
  async show(@CurrentUser() user: SessionUser | null): Promise<SessionInfo> {
    if (!user) return { user: null, organizations: [] };
    const list = await this.db.user(user.id, (tx) =>
      tx
        .select({ slug: organizations.slug, name: organizations.name, role: memberships.role })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.orgId))
        .where(eq(memberships.userId, user.id))
        .orderBy(asc(organizations.name)),
    );
    return { user: { name: user.name }, organizations: list };
  }

  @Post()
  @HttpCode(204)
  @Access('public')
  async signIn(
    @Body({ schema: signInSchema }) body: z.output<typeof signInSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.registration.signInWithEmail(request, response, body.identifier, body.password);
  }

  @Delete()
  @HttpCode(204)
  @Access('public')
  async signOut(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.auth.signOut(request, response);
  }

  /** Pase para seguir en la dirección de una organización sin volver a escribir la contraseña. */
  @Post('pass')
  @Access('session')
  async createPass(@Req() request: Request): Promise<{ token: string }> {
    return { token: await this.auth.createPass(request) };
  }

  @Post('claim')
  @HttpCode(204)
  @Access('public')
  async claimPass(
    @Body({ schema: passSchema }) body: z.output<typeof passSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.claimPass(request, response, body.token);
  }

  @Post('password')
  @HttpCode(204)
  @Access('session')
  async changePassword(
    @Body({ schema: changePasswordSchema }) body: z.output<typeof changePasswordSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.changePassword(request, response, body.currentPassword, body.newPassword);
  }

  @Put('email')
  @HttpCode(204)
  @Access('session')
  async changeEmail(
    @CurrentUser() user: SessionUser | null,
    @Body({ schema: changeEmailSchema }) body: z.output<typeof changeEmailSchema>,
  ): Promise<void> {
    await this.limits.hit(`correo:${user!.id}`, 10, 15 * 60, 'Demasiados intentos.');
    await this.auth.changeEmail(user!, body.email, body.password);
  }
}

/** La propia cuenta dentro de una organización. */
@ApiTags('Cuentas')
@Controller('o/:slug/me')
@Access('player')
export class MyAccountController {
  constructor(private readonly account: MyAccountService) {}

  @Get()
  show(@Org() ctx: OrgContext): MyAccount {
    return this.account.show(ctx);
  }

  @Put()
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Body({ schema: myAccountSchema }) body: z.output<typeof myAccountSchema>,
  ): Promise<void> {
    return this.account.update(ctx, body);
  }
}

/** Entrar e inscribirse en la página de una organización. */
@ApiTags('Cuentas')
@Controller('o/:slug')
@Access('public')
export class RegistrationController {
  constructor(private readonly registration: RegistrationService) {}

  @Post('session')
  @HttpCode(204)
  async signIn(
    @Org() ctx: OrgContext,
    @Body({ schema: signInSchema }) body: z.output<typeof signInSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.registration.signIn(request, response, ctx, body.identifier, body.password);
  }

  @Post('join')
  @HttpCode(204)
  async join(
    @Org() ctx: OrgContext,
    @Body({ schema: joinSchema }) body: Join,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.registration.join(request, response, ctx, body);
  }

  @Get('invitations/:token')
  invitation(@Org() ctx: OrgContext, @Param('token') token: string): Promise<InvitationInfo> {
    return this.registration.invitation(ctx, token);
  }

  @Post('password-links')
  @HttpCode(204)
  async setPassword(
    @Org() ctx: OrgContext,
    @Body({ schema: newPasswordSchema }) body: z.output<typeof newPasswordSchema>,
  ): Promise<void> {
    await this.registration.setPassword(ctx, body.token, body.password);
  }
}
