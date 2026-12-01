import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  Client,
  Events,
  GatewayIntentBits,
  type Guild,
  type Message,
  PermissionFlagsBits,
  type TextChannel,
} from 'discord.js';

/** ViewChannel + SendMessages + ReadMessageHistory = 3088 */
export const BOT_PERMISSIONS =
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.ReadMessageHistory;

/**
 * Синглтон Discord-бота приложения: один клиент на весь сервер.
 * Логинится при старте (если задан DISCORD_BOT_TOKEN), принимает messageCreate
 * и передаёт их обработчику (SyncService делает fan-out по чатам).
 */
@Injectable()
export class DiscordService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiscordService.name);
  private client: Client | null = null;
  private readyPromise: Promise<void> | null = null;
  private messageHandler: ((message: Message) => Promise<void>) | null = null;

  get botClientId(): string | null {
    return process.env.DISCORD_CLIENT_ID || null;
  }

  get botUserId(): string | null {
    return this.client?.user?.id ?? null;
  }

  get isReady(): boolean {
    return Boolean(this.client?.isReady());
  }

  async onModuleInit(): Promise<void> {
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token) {
      this.logger.warn(
        'DISCORD_BOT_TOKEN не задан — интеграция Discord выключена',
      );
      return;
    }

    const client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
      ],
    });

    client.once(Events.ClientReady, (ready) => {
      this.logger.log(`Discord-бот запущен как ${ready.user.tag}`);
    });
    client.on(Events.MessageCreate, (message) => {
      void this.messageHandler?.(message);
    });
    client.on(Events.Error, (err) => {
      this.logger.warn(`Discord-клиент: ${err.message}`);
    });

    this.client = client;
    await this.loginWithRetry(client, token);
  }

  /** Логин с повторами: сеть при старте может быть недоступна. */
  private async loginWithRetry(
    client: Client,
    token: string,
    attempt = 1,
  ): Promise<void> {
    try {
      await client.login(token);
    } catch (err) {
      this.logger.error(
        `Discord login (попытка ${attempt}) не удался: ${(err as Error).message}`,
      );
      if (attempt >= 20) {
        this.logger.error('Discord login: достигнут лимит попыток');
        return;
      }
      setTimeout(() => {
        void this.loginWithRetry(client, token, attempt + 1);
      }, Math.min(10_000 * attempt, 60_000));
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.client?.destroy();
  }

  onMessageCreate(handler: (message: Message) => Promise<void>): void {
    this.messageHandler = handler;
  }

  /** Ждём готовности бота (полезно при backfill сразу после OAuth). */
  async waitReady(timeoutMs = 15_000): Promise<void> {
    if (this.client?.isReady()) return;
    if (!this.client) {
      throw new Error('Discord-бот не настроен (нет токена)');
    }
    if (!this.readyPromise) {
      this.readyPromise = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          // ВАЖНО: сбрасываем кэш промиса — иначе отклонённый промис
          // навсегда заблокировал бы все повторные попытки дождаться бота
          this.readyPromise = null;
          reject(new Error('Discord-бот не успел запуститься'));
        }, timeoutMs);
        this.client?.once(Events.ClientReady, () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    return this.readyPromise;
  }

  /** id гильдий, где бот состоит прямо сейчас. */
  guildIds(): Set<string> {
    return new Set(this.client?.guilds.cache.keys() ?? []);
  }

  getGuild(guildId: string): Guild | null {
    return this.client?.guilds.cache.get(guildId) ?? null;
  }

  getTextChannel(channelId: string): TextChannel | null {
    const channel = this.client?.channels.cache.get(channelId);
    return channel?.isTextBased() && !channel.isThread()
      ? (channel as TextChannel)
      : null;
  }

  /** Ссылка приглашения бота (с предвыбором гильдии, если указана). */
  inviteUrl(guildId?: string): string {
    const clientId = this.botClientId ?? '';
    const params = new URLSearchParams({
      client_id: clientId,
      permissions: String(BOT_PERMISSIONS),
      scope: 'bot',
    });
    if (guildId) params.set('guild_id', guildId);
    return `https://discord.com/api/oauth2/authorize?${params}`;
  }
}
