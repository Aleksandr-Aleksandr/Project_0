import { Logger } from '@nestjs/common';
import { AccountStatus, Direction } from '@chatagg/shared';
import { TextChannel } from 'discord.js';
import type { Guild, Message } from 'discord.js';
import { DiscordService } from './discord.service';
import {
  type DiscordCredentials,
  discordMessageToRaw,
} from './discord.mapper';
import type {
  AdapterCallbacks,
  ChatProviderAdapter,
  RawIncomingMessage,
  SendContext,
  SendResult,
} from '../sync/adapter.interface';

const CHANNELS_PER_GUILD = 10;
const MESSAGES_PER_CHANNEL = 30;

/**
 * Per-account адаптер Discord. Сам бот — синглтон (DiscordService),
 * адаптер отвечает за backfill гильдий пользователя и отправку в канал.
 */
export class DiscordAdapter implements ChatProviderAdapter {
  private readonly logger = new Logger(DiscordAdapter.name);

  constructor(
    private readonly creds: DiscordCredentials,
    private readonly discord: DiscordService,
    private readonly cb: AdapterCallbacks,
  ) {}

  async start(): Promise<void> {
    await this.discord.waitReady();
    const wanted = new Set(this.creds.guilds.map((g) => g.id));

    for (const guildId of this.discord.guildIds()) {
      if (!wanted.has(guildId)) continue;
      const guild = this.discord.getGuild(guildId);
      if (!guild) continue;
      try {
        await this.backfillGuild(guild);
      } catch (err) {
        this.logger.warn(
          `Backfill гильдии ${guild.name} не удался: ${(err as Error).message}`,
        );
      }
    }

    await this.cb.setStatus(AccountStatus.CONNECTED);
    this.logger.log(
      `Discord ${this.creds.username}: синхронизация запущена ` +
        `(гильдий с ботом: ${this.countBotGuilds(wanted)})`,
    );
  }

  async stop(): Promise<void> {
    // Бот общий — здесь нечего останавливать (per-account соединений нет)
    this.logger.log(`Discord ${this.creds.username}: адаптер остановлен`);
  }

  async send(ctx: SendContext): Promise<SendResult> {
    if (!ctx.channelId) {
      throw new Error('Не задан channelId для Discord-чата');
    }
    const channel = this.discord.getTextChannel(ctx.channelId);
    if (!channel) {
      throw new Error('Канал Discord недоступен — проверьте, что бот на сервере');
    }
    const sent = await channel.send(ctx.text);
    return { messageId: sent.id };
  }

  /** Обработка realtime-события для этого аккаунта (из fan-out SyncService). */
  async ingestRealtime(message: Message, guild: Guild): Promise<void> {
    const raw = await discordMessageToRaw(
      message,
      guild,
      this.creds.discordUserId,
      this.discord.botUserId,
    );
    if (raw) await this.cb.ingest(raw);
  }

  // ---------------------------------------------------------------- private

  private countBotGuilds(wanted: Set<string>): number {
    let count = 0;
    for (const id of this.discord.guildIds()) {
      if (wanted.has(id)) count += 1;
    }
    return count;
  }

  private async backfillGuild(guild: Guild): Promise<void> {
    const channels = guild.channels.cache
      .filter((ch): ch is TextChannel => ch instanceof TextChannel)
      .filter((ch) => ch.viewable)
      .sort((a, b) => {
        const aId = BigInt(a.lastMessageId ?? '0');
        const bId = BigInt(b.lastMessageId ?? '0');
        return aId > bId ? -1 : aId < bId ? 1 : 0;
      })
      .first(CHANNELS_PER_GUILD);
    let total = 0;
    for (const channel of channels.values()) {
      try {
        const messages = await channel.messages.fetch({
          limit: MESSAGES_PER_CHANNEL,
        });
        const ascending = [...messages.values()].sort(
          (a, b) => a.createdTimestamp - b.createdTimestamp,
        );
        for (const message of ascending) {
          await this.ingestRealtime(message, guild);
          total += 1;
        }
      } catch (err) {
        this.logger.warn(
          `Канал #${channel.name}: ${(err as Error).message}`,
        );
      }
    }
    this.logger.log(
      `Backfill ${guild.name}: каналов ${channels.length}, сообщений ${total}`,
    );
  }
}

export type { RawIncomingMessage, Direction };
