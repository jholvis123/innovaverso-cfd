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
  type ChallengeSolve,
  challengeInputSchema,
  challengeStatesSchema,
  idSchema,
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

  @Post('state')
  @HttpCode(204)
  setState(
    @Org() ctx: OrgContext,
    @Body({ schema: challengeStatesSchema }) body: z.output<typeof challengeStatesSchema>,
  ): Promise<void> {
    return this.challenges.setState(ctx, body.ids, body.state);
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
    return this.challenges.remove(ctx, challenge);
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
