import {
  Controller,
  Get,
  Logger,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DiscordAccountService } from './discord-account.service';

interface AuthenticatedUser {
  id: string;
}

/**
 * OAuth2-флоу Discord. Callback без JWT-гварда: пользователя идентифицирует
 * подписанный state (redirect-переход может не нести cookie в ряде сценариев).
 */
@Controller('accounts/discord')
export class DiscordController {
  private readonly logger = new Logger(DiscordController.name);

  constructor(
    private readonly service: DiscordAccountService,
    private readonly jwtService: JwtService,
  ) {}

  @Get('auth-url')
  @UseGuards(AuthGuard('jwt'))
  authUrl(@CurrentUser() user: AuthenticatedUser): { url: string } {
    return this.service.buildAuthUrl(user.id);
  }

  @Get(':id/guilds')
  @UseGuards(AuthGuard('jwt'))
  guilds(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') accountId: string,
  ) {
    return this.service.guildStatus(user.id, accountId);
  }

  @Post(':id/refresh')
  @UseGuards(AuthGuard('jwt'))
  refresh(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') accountId: string,
  ) {
    return this.service.refreshDiscord(user.id, accountId);
  }

  /** Публичный redirect-эндпоинт (state-JWT идентифицирует пользователя). */
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const webOrigin = (
      process.env.WEB_ORIGIN ?? 'http://localhost:5174'
    ).split(',')[0];
    try {
      if (!code || !state) {
        throw new Error('От Discord не пришли code/state');
      }
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        typ?: string;
      }>(state);
      if (payload.typ !== 'discord_oauth') {
        throw new Error('Некорректный state');
      }
      await this.service.connectDiscord(payload.sub, code);
      res.redirect(`${webOrigin}/settings?discord=ok`);
    } catch (err) {
      this.logger.warn(
        `Discord OAuth callback не удался: ${(err as Error).message}`,
      );
      res.redirect(`${webOrigin}/settings?discord=error`);
    }
  }
}
