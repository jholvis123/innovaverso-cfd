import {
  type BrandInput,
  type CreateOrganization,
  type OrgProfile,
  type SlugAvailability,
  slugify,
  slugSchema,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { AuthService } from '../accounts/auth.service.js';
import { audit } from '../core/audit.js';
import { Config } from '../core/config.js';
import { isIncomplete, type OrgContext, type SessionUser } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { Directory } from '../core/directory.js';
import { ApiError, badField, isDuplicate } from '../core/errors.js';
import { Limits } from '../core/limits.js';
import { LiveBus } from '../core/live-bus.js';
import { newCode } from '../core/secrets.js';
import { divisions, events, memberships, organizations, participants } from '../database/schema.js';
import { eventSummary } from '../events/event-view.js';
import { FileStorage } from '../files/file-storage.js';
import { detectImage, discard, type UploadedFileInfo } from '../files/uploads.js';
import { installStarterPack } from '../starter-pack/install.js';

const hour = 60 * 60;

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly db: Database,
    private readonly auth: AuthService,
    private readonly limits: Limits,
    private readonly live: LiveBus,
    private readonly directory: Directory,
    private readonly storage: FileStorage,
    private readonly config: Config,
  ) {}

  /** Dice si una dirección está libre y, si no, propone una parecida que sí lo está. */
  async availability(text: string): Promise<SlugAvailability> {
    const parsed = slugSchema.safeParse(text);
    const base = slugify(text, 36);
    const options = [
      text,
      base,
      ...[2, 3, 4, 5, 6, 7, 8, 9].map((number) => `${base}-${number}`),
      `${base}-${newCode(3).toLowerCase()}`,
    ];
    const valid = [...new Set(options)].filter((option) => slugSchema.safeParse(option).success);
    const taken = valid.length === 0 ? [] : await this.findSlugs(valid);
    if (parsed.success && !taken.includes(parsed.data))
      return { available: true, reason: null, suggestion: null };
    return {
      available: false,
      reason: parsed.success ? 'Esa dirección ya está en uso.' : parsed.error.issues[0]!.message,
      suggestion: valid.find((option) => !taken.includes(option)) ?? null,
    };
  }

  /** Crea la página completa: organización, propietario, evento, divisiones y retos. Todo o nada. */
  async create(
    request: Request,
    response: Response,
    user: SessionUser | null,
    input: CreateOrganization,
  ): Promise<{ slug: string }> {
    const { account } = input;
    if (!user && !account) throw badField('account.email', 'Crea tu cuenta para continuar.');
    await this.limits.hit(
      `crear:${request.ip}`,
      this.config.newPagesPerHour,
      hour,
      'Se crearon demasiadas páginas desde tu conexión.',
    );
    const { rows } = await this.db.global.execute<{ id: string }>(sql`select uuidv7() as id`);
    const id = rows[0]!.id;
    const passwordHash = user ? '' : await this.auth.hashPassword(account!.password);
    await this.db.org(id, async (tx) => {
      const userId =
        user?.id ?? (await this.auth.createUser(tx, { ...account!, passwordHash }, 'account.email'));
      const displayName = user?.name ?? account!.name;
      await this.insertOrganization(tx, id, input);
      const [member] = await tx
        .insert(memberships)
        .values({ orgId: id, userId, role: 'owner', displayName })
        .returning();
      const { event } = input;
      const [created] = await tx
        .insert(events)
        .values({
          orgId: id,
          name: event.name,
          mode: event.mode,
          registration: event.registration,
          startsAt: new Date(event.startsAt),
          endsAt: new Date(event.endsAt),
          joinCode: newCode(),
          isCurrent: true,
        })
        .returning();
      if (event.divisions.length > 0)
        await tx
          .insert(divisions)
          .values(
            event.divisions.map((name, position) => ({ orgId: id, eventId: created!.id, name, position })),
          );
      await audit(tx, { org: { id }, member: member! }, 'creó la página');
      // Al final: si algo falla antes, todavía no hay archivos guardados que limpiar.
      if (input.pack === 'starter')
        await installStarterPack(tx, this.storage, {
          orgId: id,
          eventId: created!.id,
          authorId: member!.id,
          answerPrefix: created!.answerPrefix,
          state: 'visible',
        });
    });
    if (!user) await this.auth.signIn(request, response, account!.email, account!.password);
    return { slug: input.slug };
  }

  async profile(ctx: OrgContext): Promise<OrgProfile> {
    const { org, user, member, participant } = ctx;
    return {
      slug: org.slug,
      name: org.name,
      kind: org.kind,
      accent: org.accent,
      theme: org.theme,
      timeZone: org.timeZone,
      welcome: org.welcome,
      logoUrl: org.logoKey ? `/api/v1/o/${org.slug}/logo/${logoVersion(org.logoKey)}` : null,
      event: eventSummary(ctx.event, ctx.divisions),
      full: await this.isFull(ctx),
      fields: ctx.fields,
      viewer: user && {
        userId: user.id,
        name: member?.displayName ?? user.name,
        login: member?.username ?? user.email,
        role: member && !member.blocked ? member.role : null,
        blocked: member?.blocked ?? false,
        enrolled: participant !== null,
        team: participant?.team
          ? { id: participant.team.id, name: participant.team.name, isCaptain: participant.isCaptain }
          : null,
        incomplete: isIncomplete(ctx),
      },
      now: new Date().toISOString(),
    };
  }

  /** Solo le importa a quien todavía se puede inscribir por su cuenta. */
  private async isFull({ org, event, participant }: OrgContext): Promise<boolean> {
    const { maxPeople, registration } = event;
    if (maxPeople === null || participant || !['open', 'code'].includes(registration)) return false;
    const people = await this.db.org(org.id, (tx) =>
      tx.$count(participants, eq(participants.eventId, event.id)),
    );
    return people >= maxPeople;
  }

  async updateBrand(ctx: OrgContext, input: BrandInput): Promise<void> {
    await this.change(ctx, 'cambió la marca de la página', (tx) =>
      tx.update(organizations).set(input).where(eq(organizations.id, ctx.org.id)),
    );
  }

  /** Solo PNG, JPEG o WebP: un SVG puede llevar código que se ejecutaría en la página. */
  async setLogo(ctx: OrgContext, file: UploadedFileInfo): Promise<void> {
    const type = await detectImage(file.path);
    if (!type) {
      await discard(file);
      throw badField('file', 'Usa una imagen PNG, JPG o WebP.');
    }
    const { key } = await this.storage.adopt(ctx.org.id, file.path);
    try {
      await this.change(ctx, 'cambió el logotipo', (tx) =>
        tx
          .update(organizations)
          .set({ logoKey: key, logoType: type })
          .where(eq(organizations.id, ctx.org.id)),
      );
    } catch (error) {
      await this.storage.remove(key);
      throw error;
    }
    if (ctx.org.logoKey) await this.storage.remove(ctx.org.logoKey);
  }

  async removeLogo(ctx: OrgContext): Promise<void> {
    if (!ctx.org.logoKey) return;
    await this.change(ctx, 'quitó el logotipo', (tx) =>
      tx.update(organizations).set({ logoKey: null, logoType: null }).where(eq(organizations.id, ctx.org.id)),
    );
    await this.storage.remove(ctx.org.logoKey);
  }

  private async change(ctx: OrgContext, summary: string, work: (tx: Tx) => Promise<unknown>): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await work(tx);
      await audit(tx, ctx, summary);
      await this.live.publish(tx, ctx.org.id, { type: 'event' });
    });
    await this.directory.forget(ctx.org.id);
  }

  private async insertOrganization(tx: Tx, id: string, input: CreateOrganization): Promise<void> {
    const { slug, name, kind, accent, theme, timeZone } = input;
    try {
      await tx.insert(organizations).values({ id, slug, name, kind, accent, theme, timeZone });
    } catch (error) {
      if (!isDuplicate(error, 'organizations_slug_unique')) throw error;
      const message = 'Esa dirección ya está en uso. Elige otra.';
      throw new ApiError(409, 'slug_taken', message, { slug: message });
    }
  }

  private async findSlugs(slugs: string[]): Promise<string[]> {
    const rows = await this.db.global
      .select({ slug: organizations.slug })
      .from(organizations)
      .where(inArray(organizations.slug, slugs));
    return rows.map((row) => row.slug);
  }
}

/** Cambia con cada logotipo, así el navegador puede guardar la imagen sin mostrar una antigua. */
export const logoVersion = (key: string): string => key.slice(-12);
