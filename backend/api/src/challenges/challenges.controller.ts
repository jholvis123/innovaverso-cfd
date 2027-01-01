import {
  type AdminChallenge,
  type AdminChallengeRow,
  type AnswerResult,
  type AnswerTest,
  answerTestSchema,
  type BoardView,
  type ChallengeData,
  type ChallengeDetail,
  type ChallengeFile,
  type ChallengeHint,
  type ChallengeNote,
  type ChallengeSolve,
  challengeIdsSchema,
  challengeInputSchema,
  challengeOrderSchema,
  challengesUpdateSchema,
  idSchema,
  newChallengesSchema,
  noteSchema,
  type OwnSubmission,
  ratingSchema,
  submitAnswerSchema,
  type TestCopyData,
  testCopySchema,
  type WebCopy,
} from '@innovaverso/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  type StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { download } from '../files/download.js';
import { FileStorage } from '../files/file-storage.js';
import { maxChallengeFile, requireFile, SingleFile, type UploadedFileInfo } from '../files/uploads.js';
import { AdminChallengesService } from './admin-challenges.service.js';
import { ChallengesService } from './challenges.service.js';

const id = { schema: idSchema };

@ApiTags('Retos')
@Controller('o/:slug')
@Access('player')
export class ChallengesController {
  constructor(
    private readonly challenges: ChallengesService,
    private readonly storage: FileStorage,
  ) {}

  @Get('challenges')
  board(@Org() ctx: OrgContext): Promise<BoardView> {
    return this.challenges.board(ctx);
  }

  @Get('challenges/:id')
  detail(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<ChallengeDetail> {
    return this.challenges.detail(ctx, challenge);
  }

  @Get('challenges/:id/solves')
  solves(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<ChallengeSolve[]> {
    return this.challenges.solvesOf(ctx, challenge);
  }

  /** Lo que el propio equipo ya respondió. */
  @Get('challenges/:id/submissions')
  submissions(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<OwnSubmission[]> {
    return this.challenges.submissionsOf(ctx, challenge);
  }

  @Post('challenges/:id/answer')
  @HttpCode(200)
  submit(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Body({ schema: submitAnswerSchema }) body: z.output<typeof submitAnswerSchema>,
  ): Promise<AnswerResult> {
    return this.challenges.submit(ctx, challenge, body.answer);
  }

  @Post('challenges/:id/hints/:hint')
  @HttpCode(200)
  unlockHint(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Param('hint', id) hint: string,
  ): Promise<ChallengeHint> {
    return this.challenges.unlockHint(ctx, challenge, hint);
  }

  @Put('challenges/:id/rating')
  @HttpCode(204)
  rate(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Body({ schema: ratingSchema }) body: z.output<typeof ratingSchema>,
  ): Promise<void> {
    return this.challenges.rate(ctx, challenge, body);
  }

  /** Abre la copia web del equipo. */
  @Post('challenges/:id/copy')
  @HttpCode(200)
  openCopy(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<WebCopy> {
    return this.challenges.openCopy(ctx, challenge);
  }

  /** Borra lo que el equipo hizo en su copia y la abre como el primer día. */
  @Post('challenges/:id/copy/reset')
  @HttpCode(200)
  resetCopy(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<WebCopy> {
    return this.challenges.openCopy(ctx, challenge, true);
  }

  @Get('files/:id/:name')
  async file(@Org() ctx: OrgContext, @Param('id', id) fileId: string): Promise<StreamableFile> {
    const file = await this.challenges.file(ctx, fileId);
    return download(this.storage.read(file.storageKey), file.name, file.size);
  }
}

@ApiTags('Administrar retos')
@Controller('o/:slug/admin/challenges')
@Access('author')
export class AdminChallengesController {
  constructor(private readonly challenges: AdminChallengesService) {}

  @Get()
  list(@Org() ctx: OrgContext): Promise<AdminChallengeRow[]> {
    return this.challenges.list(ctx);
  }

  @Post()
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: challengeInputSchema }) body: ChallengeData,
  ): Promise<{ id: string }> {
    return this.challenges.create(ctx, body);
  }

  @Patch()
  @HttpCode(204)
  updateMany(
    @Org() ctx: OrgContext,
    @Body({ schema: challengesUpdateSchema }) { ids, ...changes }: z.output<typeof challengesUpdateSchema>,
  ): Promise<void> {
    return this.challenges.updateMany(ctx, ids, changes);
  }

  @Post('delete')
  @HttpCode(204)
  removeMany(
    @Org() ctx: OrgContext,
    @Body({ schema: challengeIdsSchema }) body: z.output<typeof challengeIdsSchema>,
  ): Promise<void> {
    return this.challenges.remove(ctx, body.ids);
  }

  @Post('import')
  @HttpCode(204)
  createMany(
    @Org() ctx: OrgContext,
    @Body({ schema: newChallengesSchema }) body: z.output<typeof newChallengesSchema>,
  ): Promise<void> {
    return this.challenges.createMany(ctx, body.challenges);
  }

  @Put('order')
  @HttpCode(204)
  setOrder(
    @Org() ctx: OrgContext,
    @Body({ schema: challengeOrderSchema }) body: z.output<typeof challengeOrderSchema>,
  ): Promise<void> {
    return this.challenges.setOrder(ctx, body.ids);
  }

  @Post('test')
  @HttpCode(200)
  test(
    @Org() ctx: OrgContext,
    @Body({ schema: answerTestSchema }) body: z.output<typeof answerTestSchema>,
  ): AnswerTest {
    return this.challenges.testAnswer(ctx, body);
  }

  @Post('test/copy')
  @HttpCode(200)
  testCopy(@Org() ctx: OrgContext, @Body({ schema: testCopySchema }) body: TestCopyData): Promise<WebCopy> {
    return this.challenges.testCopy(ctx, body);
  }

  @Get(':id')
  detail(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<AdminChallenge> {
    return this.challenges.detail(ctx, challenge);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Body({ schema: challengeInputSchema }) body: ChallengeData,
  ): Promise<void> {
    return this.challenges.update(ctx, challenge, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<void> {
    return this.challenges.remove(ctx, [challenge]);
  }

  @Post(':id/notes')
  addNote(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Body({ schema: noteSchema }) body: z.output<typeof noteSchema>,
  ): Promise<ChallengeNote> {
    return this.challenges.addNote(ctx, challenge, body.body);
  }

  @Delete(':id/notes/:note')
  @HttpCode(204)
  removeNote(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Param('note', id) note: string,
  ): Promise<void> {
    return this.challenges.removeNote(ctx, challenge, note);
  }

  @Post(':id/files')
  @SingleFile(maxChallengeFile)
  addFile(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @UploadedFile() file?: UploadedFileInfo,
  ): Promise<ChallengeFile> {
    return this.challenges.addFile(ctx, challenge, requireFile(file));
  }

  @Delete(':id/files/:file')
  @HttpCode(204)
  removeFile(
    @Org() ctx: OrgContext,
    @Param('id', id) challenge: string,
    @Param('file', id) file: string,
  ): Promise<void> {
    return this.challenges.removeFile(ctx, challenge, file);
  }
}
