import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { Injectable } from '@nestjs/common';
import { betterAuth } from 'better-auth';
import { fromNodeHeaders } from 'better-auth/node';
import { oneTimeToken } from 'better-auth/plugins/one-time-token';
import type { Request, Response } from 'express';
import { Config } from '../core/config.js';
import type { SessionUser } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { ApiError, badField, conflict, isDuplicate } from '../core/errors.js';
import { accounts, sessions, users, verifications } from '../database/schema.js';

const days = 24 * 60 * 60;

function createAuth(config: Config, db: Database) {
  return betterAuth({
    appName: 'INNOVA VERSO',
    baseURL: `${config.secure ? 'https' : 'http'}://${config.appDomain}`,
    secret: config.authSecret,
    database: drizzleAdapter(db.global, {
      provider: 'pg',
      usePlural: true,
      schema: { users, sessions, accounts, verifications },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    session: { expiresIn: 14 * days, disableSessionRefresh: true },
    plugins: [oneTimeToken({ expiresIn: 3, storeToken: 'hashed' })],
    telemetry: { enabled: false },
    advanced: {
      // Sin dominio: la sesión de una organización no se envía a las demás.
      cookiePrefix: 'ivc',
      useSecureCookies: config.secure,
      database: { generateId: false },
    },
  });
}

/**
 * Cuentas y sesiones con Better Auth. Sus rutas HTTP no se publican: todo pasa por las de la API, con
 * los mismos controles de acceso y límites que el resto.
 */
@Injectable()
export class AuthService {
  private readonly auth: ReturnType<typeof createAuth>;

  constructor(config: Config, db: Database) {
    this.auth = createAuth(config, db);
  }

  /** Cuenta sin correo: la dirección interna usa un dominio reservado que nunca recibe mensajes (RFC 2606). */
  static usernameEmail(orgId: string, username: string): string {
    return `${username}@${orgId}.users.invalid`;
  }

  async currentUser(request: Request): Promise<SessionUser | null> {
    if (!request.headers.cookie) return null;
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    return session && { id: session.user.id, name: session.user.name, email: session.user.email };
  }

  /** Crea la cuenta dentro de la transacción de quien llama: si lo demás falla, no queda una cuenta suelta. */
  async createUser(
    tx: Tx,
    account: { name: string; email: string; passwordHash: string },
    field = 'email',
  ): Promise<string> {
    try {
      const [user] = await tx
        .insert(users)
        .values({ name: account.name, email: account.email })
        .returning({ id: users.id });
      await tx.insert(accounts).values({
        userId: user!.id,
        accountId: user!.id,
        providerId: 'credential',
        password: account.passwordHash,
      });
      return user!.id;
    } catch (error) {
      if (!isDuplicate(error, 'users_email_unique')) throw error;
      const message = field.endsWith('username')
        ? 'Ese usuario ya existe. Elige otro.'
        : 'Ese correo ya tiene una cuenta. Entra con tu contraseña.';
      throw new ApiError(409, 'account_exists', message, { [field]: message });
    }
  }

  async signIn(request: Request, response: Response, email: string, password: string): Promise<void> {
    await this.run(response, () =>
      this.auth.api.signInEmail({
        body: { email, password },
        headers: fromNodeHeaders(request.headers),
        returnHeaders: true,
      }),
    );
  }

  async signOut(request: Request, response: Response): Promise<void> {
    await this.run(response, () =>
      this.auth.api.signOut({ headers: fromNodeHeaders(request.headers), returnHeaders: true }),
    );
  }

  /** Pase de un solo uso para llevar la sesión del dominio principal al de la organización. */
  async createPass(request: Request): Promise<string> {
    const { token } = await this.auth.api.generateOneTimeToken({ headers: fromNodeHeaders(request.headers) });
    return token;
  }

  async claimPass(request: Request, response: Response, token: string): Promise<void> {
    try {
      await this.run(response, () =>
        this.auth.api.verifyOneTimeToken({
          body: { token },
          headers: fromNodeHeaders(request.headers),
          returnHeaders: true,
        }),
      );
    } catch {
      throw conflict('pass_expired', 'Ese enlace ya se usó o venció. Entra con tu contraseña.');
    }
  }

  /** Cambia la contraseña y cierra las demás sesiones de la persona. */
  async changePassword(
    request: Request,
    response: Response,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    await this.run(response, () =>
      this.auth.api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: true },
        headers: fromNodeHeaders(request.headers),
        returnHeaders: true,
      }),
    );
  }

  /** Tarda a propósito. Hay que llamarla fuera de una transacción: dentro ocuparía una conexión con la base. */
  async hashPassword(password: string): Promise<string> {
    return (await this.auth.$context).password.hash(password);
  }

  private async run(response: Response, action: () => Promise<{ headers: Headers }>): Promise<void> {
    try {
      const { headers } = await action();
      for (const cookie of headers.getSetCookie()) response.append('Set-Cookie', cookie);
    } catch (error) {
      const code = (error as { body?: { code?: string } })?.body?.code;
      if (code === 'INVALID_EMAIL_OR_PASSWORD')
        throw new ApiError(401, 'wrong_credentials', 'El usuario o la contraseña no coinciden.');
      if (code === 'INVALID_PASSWORD') throw badField('currentPassword', 'Esa no es tu contraseña actual.');
      throw error;
    }
  }
}
