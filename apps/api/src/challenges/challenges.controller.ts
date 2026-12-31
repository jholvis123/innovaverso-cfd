import {
  type AdminChallenge,
  type AdminChallengeRow,
  type AnswerResult,
  type AnswerTest,
  answerRuleSchema,
  type ChallengeCard,
  type ChallengeData,
  type ChallengeDetail,
  type ChallengeFile,
  type ChallengeHint,
  type ChallengeSolve,
  challengeInputSchema,
  challengeStatesSchema,
  idSchema,
  submitAnswerSchema,
  type WebCopy,
} from '@innovaverso/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { FileStorage } from '../files/file-storage.js';
import { maxChallengeFile, requireFile, SingleFile, type UploadedFileInfo } from '../files/uploads.js';
import { AdminChallengesService } from './admin-challenges.service.js';
import { ChallengesService } from './challenges.service.js';

const id = { schema: idSchema };
const testSchema = z.object({
  answers: z.array(answerRuleSchema).max(20),
  answer: submitAnswerSchema.shape.answer,
});

@ApiTags('Retos')
@Controller('o/:slug')
@Access('player')
export class ChallengesController {
  constructor(
    private readonly challenges: ChallengesService,
    private readonly storage: FileStorage,
  ) {}

  @Get('challenges')
  list(@Org() ctx: OrgContext): Promise<ChallengeCard[]> {
    return this.challenges.list(ctx);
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
    return this.challenges.openCopy(ctx, challenge, false);
  }

  /** Vuelve a dejar la copia como estaba al principio. */
  @Post('challenges/:id/copy/restart')
  @HttpCode(200)
  restartCopy(@Org() ctx: OrgContext, @Param('id', id) challenge: string): Promise<WebCopy> {
    return this.challenges.openCopy(ctx, challenge, true);
  }

  /** Siempre se descarga, nunca se abre en el navegador: un archivo HTML no puede actuar como parte de la página. */
  @Get('files/:id/:name')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async file(@Org() ctx: OrgContext, @Param('id', id) fileId: string): Promise<StreamableFile> {
    const file = await this.challenges.file(ctx, fileId);
    return new StreamableFile(this.storage.read(file.storageKey), {
      type: 'application/octet-stream',
      length: file.size,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, escape)}`,
    });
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
  test(@Body({ schema: testSchema }) body: z.output<typeof testSchema>): AnswerTest {
    return this.challenges.testAnswer(body.answers, body.answer);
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
