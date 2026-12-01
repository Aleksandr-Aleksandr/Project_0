import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from '../sync/sync.service';
import { toMessageDto, type MessageWithAttachments } from '../sync/mappers';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
  ) {}

  async list(
    userId: string,
    chatId: string,
    limit: number,
    before?: string,
  ) {
    const chat = await this.prisma.chat.findFirst({
      where: { id: chatId, userId },
    });
    if (!chat) throw new NotFoundException('Чат не найден');

    const messages = await this.prisma.message.findMany({
      where: {
        chatId: chat.id,
        ...(before ? { sentAt: { lt: new Date(before) } } : {}),
      },
      orderBy: { sentAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
      include: { attachments: true },
    });
    // Возвращаем по возрастанию времени — как в чате
    return messages
      .reverse()
      .map((m) => toMessageDto(m as MessageWithAttachments));
  }

  send(userId: string, chatId: string, text: string) {
    return this.sync.send(userId, chatId, text);
  }
}
