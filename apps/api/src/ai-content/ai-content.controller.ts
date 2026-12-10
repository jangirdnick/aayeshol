import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { AIContentService } from './ai-content.service.js';
import { AiGenerationPayloadDto } from './dto/generate-content.dto.js';
import { successResponse } from '../common/response/api-response.js';

@Controller('ai-content')
export class AIContentController {
  constructor(private readonly aiContentService: AIContentService) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  async generateContent(
    @Body() dto: AiGenerationPayloadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const result = await this.aiContentService.generateContent(dto, user.userId);
    return successResponse('AI content generated successfully', result);
  }
}
