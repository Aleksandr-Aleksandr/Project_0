import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { AccountStatus, Direction } from '@chatagg/shared';
import type { Prisma, Provider } from '@prisma/client';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENTS_DIR,
} from '../attachments/attachments.config';
import { CryptoService } from '../crypto/crypto.service';
import {
  DiscordAdapter,
} from '../discord/discord.adapter';
import {
  type DiscordCredentials,
  discordChatKey,
} from '../discord/discord.mapper';
import { DiscordService } from '../discord/discord.service';
import { EmailAdapter, type EmailCredentials } from '../email/email.adapter';
import { EventsGateway } from '../events/events.gateway';
import { PrismaService } from '../prisma/prisma.service';
import type {
  ChatProviderAdapter,
  RawAttachment,
  RawIncomingMessage,
} from './adapter.interface';
import {
  toChatDto,
  toMessageDto,
  toPrismaAccountStatus,
  type MessageWithAttachments,
} from './mappers';

/** Контекст email-чата, необходимый для корректных reply-заголовков. */
interface EmailChatMeta {
  counterpart: string;
  subject: string;
  lastMessageId: string;
  references: string[];
  /** ISO-время последнего обработанного письма — арбитр «свежести» meta */
  lastAt?: string;
}

const RETRY_ERROR_ACCOUNTS_MS = 5 * 60 * 1000;

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string }).code === 'P2002';
}

function mergeEmailMeta(
  current: unknown,
  raw: RawIncomingMessage,
  isIncoming: boolean,
): EmailChatMeta {
  const prev = (current ?? {}) as Partial<EmailChatMeta>;
  const counterpart = isIncoming
    ? (raw.senderExternalId ?? prev.counterpart ?? '')
    : (prev.counterpart || raw.recipients?.[0] || '');

  // subject/lastMessageId берём от самого свежего письма (для правильного Re:)
  const prevAt = prev.lastAt ? new Date(prev.lastAt).getTime() : 0;
  const isNewer = raw.sentAt.getTime() >= prevAt;

  const references = [
    ...(prev.references ?? []),
    ...(raw.references ?? []),
    raw.externalId,
  ]
    .filter((value, index, arr) => Boolean(value) && arr.indexOf(value) === index)
    .slice(-20);

  return {
    counterpart,
    subject: isNewer
      ? (raw.subject ?? prev.subject ?? '(Без темы)')
      : (prev.subject ?? raw.subject ?? '(Без темы)'),
    lastMessageId: isNewer ? raw.externalId : (prev.lastMessageId ?? raw.externalId),
    references,
    lastAt: (isNewer ? raw.sentAt : new Date(prevAt || 0)).toISOString(),
  };
}

/**
 * Оркестратор синхронизации: жизненный цикл адаптеров, ingest сообщений
 * с дедупликацией, публикация WebSocket-событий, отправка.
 */
@Injectable()
export class SyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncService.name);
  private readonly adapters = new Map<string, ChatProviderAdapter>();
  private retryTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly events: EventsGateway,
    private readonly discord: DiscordService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Fan-out realtime-событий бота: сообщение канала → все чаты с этим ключом
    this.discord.onMessageCreate((message) => this.handleDiscordMessage(message));

    // На старте сервера переподключаем все ранее подключённые аккаунты
    const accounts = await this.prisma.providerAccount.findMany({
      where: {
        status: { in: ['CONNECTED', 'PENDING', 'ERROR'] },
      },
    });
    for (const account of accounts) {
      try {
        await this.startAccount(account.id);
      } catch (err) {
        this.logger.error(
          `Не удалось запустить аккаунт ${account.id}: ${(err as Error).message}`,
        );
      }
    }

    // Self-healing: аккаунты в ERROR (сетевые сбои) ретраим каждые 5 минут
    this.retryTimer = setInterval(() => {
      void this.retryErrorAccounts();
    }, RETRY_ERROR_ACCOUNTS_MS);
  }

  /** Периодический перезапуск аккаунтов, упавших из-за сетевых сбоев. */
  private async retryErrorAccounts(): Promise<void> {
    const errored = await this.prisma.providerAccount.findMany({
      where: { status: 'ERROR' },
    });
    for (const account of errored) {
      // Пропускаем аккаунты с живым адаптером — у них свой reconnect-цикл,
      // полный перезапуск здесь только мешал бы (двойной ретрай)
      if (this.adapters.has(account.id)) {
        this.logger.debug(
          `Аккаунт ${account.id}: адаптер жив, ретрай не требуется`,
        );
        continue;
      }
      this.logger.log(`Ретрай аккаунта ${account.id} после ошибки`);
      try {
        await this.startAccount(account.id);
      } catch (err) {
        this.logger.warn(
          `Ретрай аккаунта ${account.id} не удался: ${(err as Error).message}`,
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
    const ids = [...this.adapters.keys()];
    for (const id of ids) {
      await this.stopAdapter(id);
    }
  }

  async startAccount(accountId: string): Promise<void> {
    await this.stopAdapter(accountId);

    const account = await this.prisma.providerAccount.findUnique({
      where: { id: accountId },
    });
    if (!account) throw new NotFoundException('Аккаунт не найден');

    let adapter: ChatProviderAdapter;
    if (account.provider === 'EMAIL') {
      const creds = this.crypto.decryptJson<EmailCredentials>(
        account.userId,
        account.credentials,
      );
      adapter = new EmailAdapter(creds, {
        ingest: (message) =>
          this.ingest(account.id, account.userId, account.provider, message),
        setStatus: (status, error) =>
          this.persistStatus(account.id, status, error),
      });
    } else if (account.provider === 'DISCORD') {
      const creds = this.crypto.decryptJson<DiscordCredentials>(
        account.userId,
        account.credentials,
      );
      adapter = new DiscordAdapter(
        creds,
        this.discord,
        {
          ingest: (message) =>
            this.ingest(account.id, account.userId, account.provider, message),
          setStatus: (status, error) =>
            this.persistStatus(account.id, status, error),
        },
      );
    } else {
      this.logger.warn(`Провайдер ${account.provider} пока не поддерживается`);
      return;
    }
    this.adapters.set(account.id, adapter);

    await this.prisma.providerAccount.update({
      where: { id: account.id },
      data: { status: 'PENDING' },
    });

    try {
      await adapter.start();
      await this.prisma.providerAccount.update({
        where: { id: account.id },
        data: { lastSyncedAt: new Date() },
      });
    } catch (err) {
      this.adapters.delete(account.id);
      await this.persistStatus(
        account.id,
        AccountStatus.ERROR,
        (err as Error).message,
      );
      throw err;
    }
  }

  async stopAccount(accountId: string): Promise<void> {
    await this.stopAdapter(accountId);
    await this.prisma.providerAccount.updateMany({
      where: { id: accountId },
      data: { status: 'DISCONNECTED' },
    });
  }

  /**
   * Приём сообщения от адаптера: upsert чата, create сообщения
   * с дедупликацией по (chatId, externalId), рассылка событий.
   */
  async ingest(
    accountId: string,
    userId: string,
    provider: Provider,
    raw: RawIncomingMessage,
  ): Promise<void> {
    const chat = await this.upsertChat(accountId, userId, provider, raw);

    // Сохраняем содержимое вложений на диск (если адаптер его отдал)
    const preparedAttachments = await this.prepareAttachments(
      accountId,
      raw.attachments,
    );

    const created = await this.prisma.message
      .create({
        data: {
          chatId: chat.id,
          userId,
          externalId: raw.externalId,
          senderName: raw.senderName,
          senderExternalId: raw.senderExternalId,
          text: raw.text,
          direction:
            raw.direction === Direction.OUTGOING ? 'OUTGOING' : 'INCOMING',
          sentAt: raw.sentAt,
          attachments: { create: preparedAttachments },
        },
        include: { attachments: true },
      })
      .catch((err: unknown) => {
        if (isUniqueViolation(err)) return null;
        throw err;
      });

    if (!created) {
      // Дубликат сообщения. Self-heal: чат и сообщение могли быть записаны
      // старой версией кода (кривой текст, meta без полей, без вложений) —
      // подтягиваем свежие данные из повторного разбора.
      if (raw.chatMeta) {
        const current = (chat.meta ?? {}) as Record<string, unknown>;
        const needsUpdate = Object.entries(raw.chatMeta).some(
          ([key, value]) => current[key] !== value,
        );
        if (needsUpdate) {
          await this.prisma.chat.update({
            where: { id: chat.id },
            data: {
              meta: {
                ...current,
                ...raw.chatMeta,
              } as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      const existing = await this.prisma.message.findUnique({
        where: {
          chatId_externalId: { chatId: chat.id, externalId: raw.externalId },
        },
        select: { id: true, text: true, attachments: { select: { id: true } } },
      });
      if (existing) {
        // Обновляем текст, если свежий разбор отличается (конвертер улучшился)
        if (raw.text && raw.text !== existing.text) {
          await this.prisma.message.update({
            where: { id: existing.id },
            data: { text: raw.text },
          });
        }
        // Дополняем вложения, если раньше они не сохранялись
        if (existing.attachments.length === 0 && raw.attachments.length > 0) {
          const prepared = await this.prepareAttachments(
            accountId,
            raw.attachments,
          );
          if (prepared.length) {
            await this.prisma.attachment.createMany({
              data: prepared.map((a) => ({ ...a, messageId: existing.id })),
            });
          }
        }
      }
      return;
    }

    const isIncoming = raw.direction !== Direction.OUTGOING;
    const shouldBumpLast =
      !chat.lastMessageAt || raw.sentAt > chat.lastMessageAt;

    // Email: если чат был создан по исходящему (title = голый адрес),
    // а пришло входящее с именем — улучшаем заголовок
    const improveTitle =
      provider === 'EMAIL' &&
      chat.title.includes('@') &&
      Boolean(raw.chatTitle) &&
      !raw.chatTitle.includes('@');

    // Мета чата: для почты — email-контекст, для остальных — generic-merge
    const newMeta: Record<string, unknown> =
      provider === 'EMAIL'
        ? (mergeEmailMeta(chat.meta, raw, isIncoming) as unknown as Record<string, unknown>)
        : {
            ...((chat.meta ?? {}) as Record<string, unknown>),
            ...(raw.chatMeta ?? {}),
          };

    const updatedChat = await this.prisma.chat.update({
      where: { id: chat.id },
      data: {
        ...(improveTitle ? { title: raw.chatTitle } : {}),
        ...(shouldBumpLast ? { lastMessageAt: raw.sentAt } : {}),
        ...(isIncoming ? { unreadCount: { increment: 1 } } : {}),
        meta: newMeta as unknown as Prisma.InputJsonValue,
      },
      include: { contact: true },
    });

    this.events.emitToUser(userId, 'message:new', {
      chatId: chat.id,
      message: toMessageDto(created as MessageWithAttachments),
    });
    this.events.emitToUser(userId, 'chat:updated', {
      chat: toChatDto(updatedChat),
    });
  }

  /** Отправка ответа в чат через адаптер + запись исходящего. */
  async send(userId: string, chatId: string, text: string) {
    const chat = await this.prisma.chat.findFirst({
      where: { id: chatId, userId },
      include: { account: true },
    });
    if (!chat) throw new NotFoundException('Чат не найден');

    const adapter = this.adapters.get(chat.providerAccountId);
    if (!adapter) {
      throw new BadRequestException('Аккаунт провайдера не подключён');
    }

    const meta = (chat.meta ?? {}) as Record<string, unknown>;
    let result: { messageId: string };
    let senderLabel: string;

    if (chat.provider === 'DISCORD') {
      const channelId = typeof meta.channelId === 'string' ? meta.channelId : null;
      if (!channelId) {
        throw new BadRequestException('Канал Discord не найден');
      }
      result = await adapter.send({
        to: [],
        subject: '',
        text,
        inReplyTo: null,
        references: [],
        channelId,
      });
      senderLabel = 'ChatAgg (бот)';
    } else {
      const counterpart = typeof meta.counterpart === 'string' ? meta.counterpart : '';
      if (!counterpart) {
        throw new BadRequestException('Не удалось определить получателя');
      }
      const baseSubject =
        (typeof meta.subject === 'string' && meta.subject) || chat.title;
      const subject = /^\s*re:/i.test(baseSubject)
        ? baseSubject
        : `Re: ${baseSubject}`;
      result = await adapter.send({
        to: [counterpart],
        subject,
        text,
        inReplyTo: typeof meta.lastMessageId === 'string' ? meta.lastMessageId : null,
        references: Array.isArray(meta.references)
          ? (meta.references as string[])
          : [],
      });
      senderLabel = chat.account.label ?? 'Я';
    }

    await this.ingest(chat.providerAccountId, userId, chat.provider, {
      externalId: result.messageId,
      chatExternalId: chat.externalId,
      chatTitle: chat.title,
      senderName: senderLabel,
      senderExternalId: null,
      text,
      direction: Direction.OUTGOING,
      sentAt: new Date(),
      attachments: [],
    });

    const saved = await this.prisma.message.findUnique({
      where: {
        chatId_externalId: { chatId: chat.id, externalId: result.messageId },
      },
      include: { attachments: true },
    });
    if (!saved) throw new Error('Не удалось сохранить отправленное сообщение');
    return toMessageDto(saved as MessageWithAttachments);
  }

  /** Fan-out: сообщение бота → все чаты с ключом `guildId:channelId`. */
  private async handleDiscordMessage(
    message: import('discord.js').Message,
  ): Promise<void> {
    if (!message.guild) return; // DM не поддерживаются (ToS)

    const key = discordChatKey(message.guild.id, message.channelId);
    const chats = await this.prisma.chat.findMany({
      where: { externalId: key, provider: 'DISCORD' },
      include: { account: true },
    });
    if (!chats.length) return;

    for (const chat of chats) {
      const adapter = this.adapters.get(chat.providerAccountId);
      if (!(adapter instanceof DiscordAdapter)) continue;
      try {
        await adapter.ingestRealtime(message, message.guild);
      } catch (err) {
        this.logger.warn(
          `Discord fan-out для чата ${chat.id}: ${(err as Error).message}`,
        );
      }
    }
  }

  // ---------------------------------------------------------------- private

  /** Записывает файлы вложений на диск; при ошибке/лимите — только метаданные. */
  private async prepareAttachments(
    accountId: string,
    attachments: RawAttachment[],
  ): Promise<
    Array<{
      fileName: string;
      mimeType: string;
      size: number;
      storagePath?: string;
    }>
  > {
    if (!attachments.length) return [];
    return Promise.all(
      attachments.map(async (a) => {
        const base = {
          fileName: a.fileName,
          mimeType: a.mimeType,
          size: a.size,
        };
        if (
          !a.content ||
          a.content.length === 0 ||
          a.content.length > ATTACHMENT_MAX_BYTES
        ) {
          return base;
        }
        try {
          const dir = join(ATTACHMENTS_DIR, accountId);
          await fs.mkdir(dir, { recursive: true });
          const storagePath = `${accountId}/${randomUUID()}`;
          await fs.writeFile(join(ATTACHMENTS_DIR, storagePath), a.content);
          return { ...base, storagePath };
        } catch (err) {
          this.logger.warn(
            `Не удалось сохранить вложение ${a.fileName}: ${(err as Error).message}`,
          );
          return base;
        }
      }),
    );
  }

  private async upsertChat(
    accountId: string,
    userId: string,
    provider: Provider,
    raw: RawIncomingMessage,
  ) {
    const existing = await this.prisma.chat.findUnique({
      where: {
        providerAccountId_externalId: {
          providerAccountId: accountId,
          externalId: raw.chatExternalId,
        },
      },
    });
    if (existing) return existing;
    return this.prisma.chat.create({
      data: {
        providerAccountId: accountId,
        userId,
        provider,
        externalId: raw.chatExternalId,
        title: raw.chatTitle || '(Без темы)',
        // Email — чат на собеседника (DM); Discord — канал (THREAD)
        type: provider === 'EMAIL' ? 'DM' : 'THREAD',
      },
    });
  }

  private async stopAdapter(accountId: string): Promise<void> {
    const adapter = this.adapters.get(accountId);
    if (!adapter) return;
    this.adapters.delete(accountId);
    try {
      await adapter.stop();
    } catch (err) {
      this.logger.warn(
        `Ошибка остановки адаптера ${accountId}: ${(err as Error).message}`,
      );
    }
  }

  private async persistStatus(
    accountId: string,
    status: AccountStatus,
    error?: string,
  ): Promise<void> {
    await this.prisma.providerAccount.updateMany({
      where: { id: accountId },
      data: { status: toPrismaAccountStatus(status) },
    });
    if (error) {
      this.logger.warn(`Аккаунт ${accountId}: ${status} — ${error}`);
    }
  }
}
