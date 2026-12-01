import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { AccountStatus, Direction } from '@chatagg/shared';
import type { Prisma } from '@prisma/client';
import { CryptoService } from '../crypto/crypto.service';
import { EmailAdapter, type EmailCredentials } from '../email/email.adapter';
import { EventsGateway } from '../events/events.gateway';
import { PrismaService } from '../prisma/prisma.service';
import type {
  ChatProviderAdapter,
  RawIncomingMessage,
} from './adapter.interface';
import {
  toChatDto,
  toMessageDto,
  toPrismaAccountStatus,
  type MessageWithAttachments,
} from './mappers';

/** Контекст email-треда, необходимый для корректных reply-заголовков. */
interface EmailChatMeta {
  counterpart: string;
  subject: string;
  lastMessageId: string;
  references: string[];
}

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
  const references = [
    ...(prev.references ?? []),
    ...(raw.references ?? []),
    raw.externalId,
  ]
    .filter((value, index, arr) => Boolean(value) && arr.indexOf(value) === index)
    .slice(-20);
  return {
    counterpart,
    subject: prev.subject || raw.chatTitle,
    lastMessageId: raw.externalId,
    references,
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly events: EventsGateway,
  ) {}

  async onModuleInit(): Promise<void> {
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
  }

  async onModuleDestroy(): Promise<void> {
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

    if (account.provider !== 'EMAIL') {
      this.logger.warn(`Провайдер ${account.provider} пока не поддерживается`);
      return;
    }

    const creds = this.crypto.decryptJson<EmailCredentials>(
      account.userId,
      account.credentials,
    );
    const adapter = new EmailAdapter(creds, {
      ingest: (message) => this.ingest(account.id, account.userId, message),
      setStatus: (status, error) =>
        this.persistStatus(account.id, status, error),
    });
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
    raw: RawIncomingMessage,
  ): Promise<void> {
    const chat = await this.upsertChat(accountId, userId, raw);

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
          attachments: {
            create: raw.attachments.map((a) => ({
              fileName: a.fileName,
              mimeType: a.mimeType,
              size: a.size,
            })),
          },
        },
        include: { attachments: true },
      })
      .catch((err: unknown) => {
        if (isUniqueViolation(err)) return null;
        throw err;
      });

    if (!created) return; // дубликат — сообщение уже в базе

    const isIncoming = raw.direction !== Direction.OUTGOING;
    const shouldBumpLast =
      !chat.lastMessageAt || raw.sentAt > chat.lastMessageAt;

    const updatedChat = await this.prisma.chat.update({
      where: { id: chat.id },
      data: {
        ...(shouldBumpLast ? { lastMessageAt: raw.sentAt } : {}),
        ...(isIncoming ? { unreadCount: { increment: 1 } } : {}),
        meta: mergeEmailMeta(chat.meta, raw, isIncoming) as unknown as Prisma.InputJsonValue,
      },
    });

    this.events.emitToUser(userId, 'message:new', {
      chatId: chat.id,
      message: toMessageDto(created as MessageWithAttachments),
    });
    this.events.emitToUser(userId, 'chat:updated', {
      chat: toChatDto(updatedChat),
    });
  }

  /** Отправка ответа в тред через адаптер + запись исходящего. */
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

    const meta = (chat.meta ?? null) as EmailChatMeta | null;
    const to = meta?.counterpart ? [meta.counterpart] : [];
    if (to.length === 0) {
      throw new BadRequestException('Не удалось определить получателя');
    }

    const baseSubject = meta?.subject || chat.title;
    const subject = /^\s*re:/i.test(baseSubject)
      ? baseSubject
      : `Re: ${baseSubject}`;

    const result = await adapter.send({
      to,
      subject,
      text,
      inReplyTo: meta?.lastMessageId ?? null,
      references: meta?.references ?? [],
    });

    await this.ingest(chat.providerAccountId, userId, {
      externalId: result.messageId,
      chatExternalId: chat.externalId,
      chatTitle: chat.title,
      senderName: chat.account.label ?? 'Я',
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

  // ---------------------------------------------------------------- private

  private async upsertChat(
    accountId: string,
    userId: string,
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
        provider: 'EMAIL',
        externalId: raw.chatExternalId,
        title: raw.chatTitle || '(Без темы)',
        type: 'THREAD',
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
