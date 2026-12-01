import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CryptoService } from '../crypto/crypto.service';
import {
  exchangeDiscordCode,
  fetchDiscordGuilds,
  fetchDiscordUser,
} from '../discord/discord.oauth';
import { type DiscordCredentials } from '../discord/discord.mapper';
import { DiscordService } from '../discord/discord.service';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from '../sync/sync.service';

export interface DiscordGuildStatusDto {
  accountId: string;
  username: string;
  botReady: boolean;
  connected: Array<{ id: string; name: string }>;
  missing: Array<{ id: string; name: string; inviteUrl: string }>;
}

function envOrThrow(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new BadRequestException(
      `Discord не настроен: не задана переменная ${name}`,
    );
  }
  return value;
}

/** Подключение Discord-аккаунтов: OAuth2, снимок гильдий, refresh. */
@Injectable()
export class DiscordAccountService {
  private readonly logger = new Logger(DiscordAccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly sync: SyncService,
    private readonly discord: DiscordService,
    private readonly jwtService: JwtService,
  ) {}

  /** Ссылка OAuth2; state = подписанный JWT на 10 минут (идентифицирует пользователя). */
  buildAuthUrl(userId: string): { url: string } {
    const clientId = envOrThrow('DISCORD_CLIENT_ID');
    const redirectUri =
      process.env.DISCORD_REDIRECT_URI ??
      'http://localhost:3001/api/accounts/discord/callback';
    const state = this.jwtService.sign(
      { sub: userId, typ: 'discord_oauth' },
      { expiresIn: '10m' },
    );
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify guilds',
      state,
      prompt: 'consent',
    });
    return { url: `https://discord.com/api/oauth2/authorize?${params}` };
  }

  /** OAuth callback: обмен code → токен, снимок гильдий, запуск синка. */
  async connectDiscord(
    userId: string,
    code: string,
  ): Promise<DiscordGuildStatusDto> {
    const token = await exchangeDiscordCode({
      code,
      clientId: envOrThrow('DISCORD_CLIENT_ID'),
      clientSecret: envOrThrow('DISCORD_CLIENT_SECRET'),
      redirectUri:
        process.env.DISCORD_REDIRECT_URI ??
        'http://localhost:3001/api/accounts/discord/callback',
    });
    const user = await fetchDiscordUser(token.access_token);
    const guilds = await fetchDiscordGuilds(token.access_token);

    const creds: DiscordCredentials = {
      accessToken: token.access_token,
      discordUserId: user.id,
      username: user.global_name ?? user.username,
      guilds,
    };
    const encrypted = this.crypto.encryptJson(userId, creds);

    const existing = await this.prisma.providerAccount.findUnique({
      where: { userId_provider: { userId, provider: 'DISCORD' } },
    });
    const account =
      existing === null
        ? await this.prisma.providerAccount.create({
            data: {
              userId,
              provider: 'DISCORD',
              credentials: encrypted,
              label: creds.username,
              status: 'PENDING',
            },
          })
        : await this.prisma.providerAccount.update({
            where: { id: existing.id },
            data: {
              credentials: encrypted,
              label: creds.username,
              status: 'PENDING',
            },
          });

    try {
      await this.sync.startAccount(account.id);
    } catch (err) {
      this.logger.warn(
        `Backfill Discord не запустился: ${(err as Error).message}`,
      );
    }

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'DISCORD_CONNECTED',
        meta: { username: creds.username, guilds: guilds.length },
      },
    });

    return this.guildStatus(userId, account.id);
  }

  /** Текущий статус гильдий: где бот уже есть, куда нужно пригласить. */
  async guildStatus(
    userId: string,
    accountId: string,
  ): Promise<DiscordGuildStatusDto> {
    const { account, creds } = await this.ownedAccount(userId, accountId);
    const botIds = this.discord.guildIds();
    const connected: DiscordGuildStatusDto['connected'] = [];
    const missing: DiscordGuildStatusDto['missing'] = [];
    for (const guild of creds.guilds) {
      if (botIds.has(guild.id)) {
        connected.push(guild);
      } else {
        missing.push({
          ...guild,
          inviteUrl: this.discord.inviteUrl(guild.id),
        });
      }
    }
    return {
      accountId: account.id,
      username: creds.username,
      botReady: this.discord.isReady,
      connected,
      missing,
    };
  }

  /** Обновление снимка гильдий (после приглашения бота на новые серверы). */
  async refreshDiscord(
    userId: string,
    accountId: string,
  ): Promise<DiscordGuildStatusDto> {
    const { account, creds } = await this.ownedAccount(userId, accountId);
    let guilds: DiscordCredentials['guilds'];
    try {
      guilds = await fetchDiscordGuilds(creds.accessToken);
    } catch (err) {
      throw new BadRequestException(
        `Не удалось обновить серверы: ${(err as Error).message}`,
      );
    }
    const updated: DiscordCredentials = { ...creds, guilds };
    await this.prisma.providerAccount.update({
      where: { id: account.id },
      data: {
        credentials: this.crypto.encryptJson(userId, updated),
      },
    });
    await this.sync.startAccount(account.id);
    return this.guildStatus(userId, account.id);
  }

  // ---------------------------------------------------------------- private

  private async ownedAccount(userId: string, accountId: string): Promise<{
    account: { id: string };
    creds: DiscordCredentials;
  }> {
    const account = await this.prisma.providerAccount.findFirst({
      where: { id: accountId, userId, provider: 'DISCORD' },
    });
    if (!account) throw new NotFoundException('Discord-аккаунт не найден');
    return {
      account,
      creds: this.crypto.decryptJson<DiscordCredentials>(
        userId,
        account.credentials,
      ),
    };
  }
}
