import { Direction } from '@chatagg/shared';
import type { Guild, Message } from 'discord.js';
import type { RawIncomingMessage } from '../sync/adapter.interface';
import { ATTACHMENT_MAX_BYTES } from '../attachments/attachments.config';

/** Зашифрованные креды Discord-аккаунта (снимок на момент OAuth). */
export interface DiscordCredentials {
  accessToken: string;
  discordUserId: string;
  username: string;
  guilds: Array<{ id: string; name: string }>;
}

/** Ключ чата: `guildId:channelId`. */
export function discordChatKey(guildId: string, channelId: string): string {
  return `${guildId}:${channelId}`;
}

/**
 * Маппинг сообщения Discord в единый формат.
 * Вложения скачиваются с CDN сразу (URL протухают через ~24ч).
 * Возвращает null для не-текстовых каналов и сообщений без гильдии (DM).
 */
export async function discordMessageToRaw(
  message: Message,
  guild: Guild,
  discordUserId: string,
  botUserId: string | null,
): Promise<RawIncomingMessage | null> {
  const channelName = message.channel.isThread()
    ? `🧵${'name' in message.channel ? message.channel.name : 'тред'}`
    : ('name' in message.channel ? message.channel.name : 'канал');
  const channelTitle = `#${channelName}`;

  const isOwnBot = message.author.id === botUserId;
  const isOwnUser = message.author.id === discordUserId;
  const direction =
    isOwnBot || isOwnUser ? Direction.OUTGOING : Direction.INCOMING;

  const attachments = await Promise.all(
    message.attachments.map(async (a) => {
      const base = {
        fileName: a.name,
        mimeType: a.contentType ?? 'application/octet-stream',
        size: a.size,
      };
      if (a.size > ATTACHMENT_MAX_BYTES) return base;
      try {
        const res = await fetch(a.url);
        if (!res.ok) return base;
        const content = Buffer.from(await res.arrayBuffer());
        return { ...base, content };
      } catch {
        return base;
      }
    }),
  );

  return {
    externalId: message.id,
    chatExternalId: discordChatKey(guild.id, message.channelId),
    chatTitle: channelTitle,
    senderName: message.member?.displayName ?? message.author.username,
    senderExternalId: message.author.id,
    text: message.content || null,
    direction,
    sentAt: message.createdAt,
    attachments,
    chatMeta: {
      guildId: guild.id,
      guildName: guild.name,
      channelId: message.channelId,
      channelName,
    },
  };
}
