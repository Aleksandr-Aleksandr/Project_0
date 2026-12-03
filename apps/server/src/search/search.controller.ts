import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { LocalModelsService } from './local-models.service';
import { SearchService } from './search.service';

class AskDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(2, 500)
  question!: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  chatId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  contactId?: string;
}

@Controller('search')
@UseGuards(AuthGuard('jwt'))
export class SearchController {
  constructor(
    private readonly service: SearchService,
    private readonly models: LocalModelsService,
  ) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  search(@CurrentUser() user: { id: string }, @Query('q') query?: string) {
    return this.service.search(user.id, typeof query === 'string' ? query.trim() : '');
  }

  @Get('capabilities')
  capabilities() {
    return { assistant: this.models.assistantEnabled };
  }

  @Post('ask')
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  ask(@CurrentUser() user: { id: string }, @Body() dto: AskDto) {
    return this.service.ask(user.id, dto.question, dto);
  }

  @Get('source/:id')
  source(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.service.source(user.id, id);
  }
}
