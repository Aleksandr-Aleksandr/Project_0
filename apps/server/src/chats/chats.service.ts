import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toChatDto } from '../sync/mappers';

@Injectable()
export class ChatsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const chats = await this.prisma.chat.findMany({
      where: { userId },
      orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
      take: 200,
      include: { contact: true },
    });
    return chats.map(toChatDto);
  }

  /** Сброс счётчика непрочитанных при открытии чата. */
  async markRead(userId: string, chatId: string) {
    const chat = await this.prisma.chat.findFirst({
      where: { id: chatId, userId },
      include: { contact: true },
    });
    if (!chat) throw new NotFoundException('Чат не найден');
    if (chat.unreadCount === 0) return toChatDto(chat);
    const updated = await this.prisma.chat.update({
      where: { id: chat.id },
      data: { unreadCount: 0 },
      include: { contact: true },
    });
    return toChatDto(updated);
  }
}
