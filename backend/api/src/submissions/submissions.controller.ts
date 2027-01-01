import {
  type Page,
  type SubmissionRow,
  submissionQuerySchema,
  submissionReviewSchema,
} from '@innovaverso/contracts';
import { Body, Controller, Get, HttpCode, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { SubmissionsService } from './submissions.service.js';

@ApiTags('Respuestas enviadas')
@Controller('o/:slug/admin/submissions')
@Access('author')
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get()
  page(
    @Org() ctx: OrgContext,
    @Query({ schema: submissionQuerySchema }) query: z.output<typeof submissionQuerySchema>,
  ): Promise<Page<SubmissionRow>> {
    return this.submissions.page(ctx, query);
  }

  @Patch()
  @HttpCode(204)
  @Access('admin')
  review(
    @Org() ctx: OrgContext,
    @Body({ schema: submissionReviewSchema }) body: z.output<typeof submissionReviewSchema>,
  ): Promise<void> {
    return this.submissions.review(ctx, body.ids, body.verdict);
  }
}
