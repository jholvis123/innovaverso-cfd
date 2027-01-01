import type { TeamAward } from '@innovaverso/contracts';
import type { awards } from '../database/schema.js';

export const awardView = (award: typeof awards.$inferSelect): TeamAward => ({
  id: award.id,
  points: award.points,
  reason: award.reason,
  at: award.createdAt.toISOString(),
});
