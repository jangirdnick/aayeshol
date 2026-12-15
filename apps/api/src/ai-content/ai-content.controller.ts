import { Controller, Post, Body, HttpCode, HttpStatus, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { AIContentService } from './ai-content.service.js';
import { AiGenerationPayloadDto } from './dto/generate-content.dto.js';
import { RefineContentDto } from './dto/refine-content.dto.js';
import { successResponse } from '../common/response/api-response.js';

@Controller('ai-content')
export class AIContentController {
  constructor(private readonly aiContentService: AIContentService) {}

  /**
   * POST /api/ai-content/generate
   *
   * Wires client disconnect to an AbortSignal so LLM/vision calls stop when
   * the browser aborts instead of burning tokens in the background.
   */
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  async generateContent(
    @Body() dto: AiGenerationPayloadDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on('close', onClose);

    try {
      const result = await this.aiContentService.generateContent(
        dto,
        user.userId,
        abortController.signal,
      );
      return successResponse('AI content generated successfully', result);
    } finally {
      req.off('close', onClose);
    }
  }

  /** POST /api/ai-content/refine — single-platform rewrite without P1/P3. */
  @Post('refine')
  @HttpCode(HttpStatus.OK)
  async refineContent(
    @Body() dto: RefineContentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortController.abort();
    };
    req.on('close', onClose);
    try {
      const result = await this.aiContentService.refineContent(
        dto,
        user.userId,
        abortController.signal,
      );
      return successResponse('Post refined successfully', result);
    } finally {
      req.off('close', onClose);
    }
  }
}
