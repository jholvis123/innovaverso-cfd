import type { ChallengeFile } from '@innovaverso/contracts';
import type { OrgContext } from '../core/context.js';
import type { challengeFiles } from '../database/schema.js';

export const fileView = (ctx: OrgContext, file: typeof challengeFiles.$inferSelect): ChallengeFile => ({
  id: file.id,
  name: file.name,
  size: file.size,
  url: `/api/v1/o/${ctx.org.slug}/files/${file.id}/${encodeURIComponent(file.name)}`,
});
