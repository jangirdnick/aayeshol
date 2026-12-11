import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { successResponse } from '../common/response/api-response.js';
import { DraftsService } from './drafts.service.js';
import { CreateDraftDto, DraftIdParamDto, UpdateDraftDto } from './dto/draft.dto.js';

@Controller('drafts')
export class DraftsController {
  constructor(private readonly draftsService: DraftsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createDraft(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDraftDto) {
    const draft = await this.draftsService.createDraft(user.userId, dto);
    return successResponse('Draft saved successfully', draft);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async getDrafts(@CurrentUser() user: AuthenticatedUser) {
    const drafts = await this.draftsService.getDrafts(user.userId);
    return successResponse('Drafts retrieved successfully', drafts);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getDraftById(@CurrentUser() user: AuthenticatedUser, @Param() params: DraftIdParamDto) {
    const draft = await this.draftsService.getDraftById(user.userId, params.id);
    return successResponse('Draft retrieved successfully', draft);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updateDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: DraftIdParamDto,
    @Body() dto: UpdateDraftDto,
  ) {
    const draft = await this.draftsService.updateDraft(user.userId, params.id, dto);
    return successResponse('Draft updated successfully', draft);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async deleteDraft(@CurrentUser() user: AuthenticatedUser, @Param() params: DraftIdParamDto) {
    const result = await this.draftsService.deleteDraft(user.userId, params.id);
    return successResponse('Draft deleted successfully', result);
  }
}
