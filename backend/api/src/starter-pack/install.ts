import { type ChallengeState, findWebTemplate } from '@innovaverso/contracts';
import type { Tx } from '../core/database.js';
import {
  challengeAnswers,
  challengeFiles,
  challengeHints,
  challengeRequirements,
  challenges,
} from '../database/schema.js';
import type { FileStorage } from '../files/file-storage.js';
import { buildStarterPack } from './pack.js';

interface Target {
  orgId: string;
  eventId: string;
  authorId: string;
  answerPrefix: string;
  state: ChallengeState;
}

/** Añade el paquete de inicio a un evento. Si algo falla, borra los archivos que ya había guardado. */
export async function installStarterPack(tx: Tx, storage: FileStorage, target: Target): Promise<void> {
  const { orgId, eventId, authorId } = target;
  const saved: string[] = [];
  const ids = new Map<string, string>();
  try {
    for (const item of buildStarterPack(target.answerPrefix)) {
      const [row] = await tx
        .insert(challenges)
        .values({
          orgId,
          eventId,
          authorId,
          name: item.name,
          category: item.category,
          difficulty: item.difficulty,
          description: item.description,
          state: target.state,
          points: item.points,
          minPoints: item.points,
          kind: item.template ? 'template' : 'question',
          template: item.template,
          templateConfig: item.template && findWebTemplate(item.template).config,
          topics: item.topics,
          solution: item.solution,
        })
        .returning({ id: challenges.id });
      const challengeId = row!.id;
      ids.set(item.key, challengeId);
      if (item.answer) await tx.insert(challengeAnswers).values({ orgId, challengeId, ...item.answer });
      await tx
        .insert(challengeHints)
        .values(item.hints.map((hint, position) => ({ orgId, challengeId, position, ...hint })));
      for (const file of item.files ?? []) {
        const { key, size, sha256 } = await storage.write(orgId, file.content);
        saved.push(key);
        await tx
          .insert(challengeFiles)
          .values({ orgId, challengeId, name: file.name, size, sha256, storageKey: key });
      }
      for (const required of item.requires ?? [])
        await tx.insert(challengeRequirements).values({ orgId, challengeId, requiredId: ids.get(required)! });
    }
  } catch (error) {
    await storage.remove(...saved);
    throw error;
  }
}
