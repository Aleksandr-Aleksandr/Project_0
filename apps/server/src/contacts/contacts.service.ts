import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type ContactDto } from '@chatagg/shared';
import type { Prisma } from '@prisma/client';
import { EventsGateway } from '../events/events.gateway';
import { PrismaService } from '../prisma/prisma.service';
import {
  toChatDto,
  toMessageDto,
  type MessageWithAttachments,
} from '../sync/mappers';
import { SyncService } from '../sync/sync.service';

/** Контакт со всеми чатами (у чатов подгружен контакт — для toChatDto). */
export type ContactWithChats = Prisma.ContactGetPayload<{
  include: { chats: { include: { contact: true } } };
}>;

/**
 * Объединённые чаты («контакты»): группа чатов разных провайдеров,
 * показываемая как одна переписка. Сообщения остаются в своих чатах,
 * поэтому отвечать можно по любому из каналов группы.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
    private readonly events: EventsGateway,
  ) {}

  /** Создание объединённого чата из нескольких чатов пользователя. */
  async create(
    userId: string,
    chatIds: string[],
    title?: string,
  ): Promise<ContactDto> {
    const ids = [...new Set(chatIds)];
    if (ids.length < 2) {
      throw new BadRequestException('Для объединения нужно минимум два чата');
    }
    const chats = await this.prisma.chat.findMany({
      where: { id: { in: ids }, userId },
      orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
    });
    if (chats.length !== ids.length) {
      throw new NotFoundException('Один из чатов не найден');
    }
    const merged = chats.find((c) => c.contactId !== null);
    if (merged) {
      throw new BadRequestException(
        `Чат «${merged.title}» уже входит в объединённый чат — сначала исключите его оттуда`,
      );
    }
    const contact = await this.prisma.contact.create({
      data: {
        userId,
        // По умолчанию — заголовок самого свежего чата
        title: title?.trim() || chats[0]?.title || 'Объединённый чат',
        chats: { connect: ids.map((id) => ({ id })) },
      },
      include: { chats: { include: { contact: true } } },
    });
    await this.notifyChats(
      userId,
      contact.chats.map((c) => c.id),
    );
    return this.toDto(contact);
  }

  async rename(userId: string, contactId: string, title: string) {
    const contact = await this.findOwned(userId, contactId);
    const updated = await this.prisma.contact.update({
      where: { id: contact.id },
      data: { title: title.trim() },
      include: { chats: { include: { contact: true } } },
    });
    await this.notifyChats(
      userId,
      updated.chats.map((c) => c.id),
    );
    return this.toDto(updated);
  }

  /** Добавить ещё один канал (чат) в существующий объединённый чат. */
  async addChat(userId: string, contactId: string, chatId: string) {
    const contact = await this.findOwned(userId, contactId);
    const chat = await this.prisma.chat.findFirst({
      where: { id: chatId, userId },
    });
    if (!chat) throw new NotFoundException('Чат не найден');
    if (chat.contactId && chat.contactId !== contact.id) {
      throw new BadRequestException('Чат уже входит в другой объединённый чат');
    }
    if (chat.contactId !== contact.id) {
      await this.prisma.chat.update({
        where: { id: chat.id },
        data: { contactId: contact.id },
      });
      await this.notifyChats(userId, [chat.id]);
    }
    return this.toDto(await this.findOwned(userId, contact.id));
  }

  /**
   * Исключить канал из объединённого чата. Если в нём остаётся один чат,
   * объединение теряет смысл — удаляем контакт (чаты остаются).
   */
  async removeChat(userId: string, contactId: string, chatId: string) {
    const contact = await this.findOwned(userId, contactId);
    if (!contact.chats.some((c) => c.id === chatId)) {
      throw new NotFoundException('Чат не входит в этот объединённый чат');
    }
    const chatIds = contact.chats.map((c) => c.id);
    if (contact.chats.length <= 2) {
      await this.prisma.contact.delete({ where: { id: contact.id } });
    } else {
      await this.prisma.chat.update({
        where: { id: chatId },
        data: { contactId: null },
      });
    }
    await this.notifyChats(userId, chatIds);
  }

  /** Разъединить: контакт удаляется, чаты и сообщения остаются на месте. */
  async remove(userId: string, contactId: string) {
    const contact = await this.findOwned(userId, contactId);
    const chatIds = contact.chats.map((c) => c.id);
    await this.prisma.contact.delete({ where: { id: contact.id } });
    await this.notifyChats(userId, chatIds);
  }

  /** Сброс счётчиков непрочитанных во всех чатах контакта. */
  async markRead(userId: string, contactId: string) {
    const contact = await this.findOwned(userId, contactId);
    const ids = contact.chats
      .filter((c) => c.unreadCount > 0)
      .map((c) => c.id);
    if (!ids.length) return;
    await this.prisma.chat.updateMany({
      where: { id: { in: ids } },
      data: { unreadCount: 0 },
    });
    await this.notifyChats(userId, ids);
  }

  /** Общая лента: сообщения всех чатов контакта, старые → новые. */
  async listMessages(
    userId: string,
    contactId: string,
    limit: number,
    before?: string,
  ) {
    const contact = await this.findOwned(userId, contactId);
    const messages = await this.prisma.message.findMany({
      where: {
        chatId: { in: contact.chats.map((c) => c.id) },
        ...(before ? { sentAt: { lt: new Date(before) } } : {}),
      },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(limit, 1), 100),
      include: { attachments: true },
    });
    return messages
      .reverse()
      .map((m) => toMessageDto(m as MessageWithAttachments));
  }

  /** Ответ по выбранному каналу — делегируем в общий механизм отправки. */
  async send(userId: string, contactId: string, chatId: string, text: string) {
    const contact = await this.findOwned(userId, contactId);
    if (!contact.chats.some((c) => c.id === chatId)) {
      throw new BadRequestException(
        'Выбранный канал не входит в этот объединённый чат',
      );
    }
    return this.sync.send(userId, chatId, text);
  }

  // ---------------------------------------------------------------- private

  private async findOwned(
    userId: string,
    contactId: string,
  ): Promise<ContactWithChats> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      include: { chats: { include: { contact: true } } },
    });
    if (!contact) throw new NotFoundException('Объединённый чат не найден');
    return contact;
  }

  /**
   * Рассылка chat:updated по чатам после изменения состава контакта —
   * клиент узнаёт новый contactId/contactTitle без перезагрузки.
   */
  private async notifyChats(userId: string, chatIds: string[]) {
    if (!chatIds.length) return;
    const chats = await this.prisma.chat.findMany({
      where: { id: { in: chatIds } },
      include: { contact: true },
    });
    for (const chat of chats) {
      this.events.emitToUser(userId, 'chat:updated', {
        chat: toChatDto(chat),
      });
    }
  }

  private toDto(contact: ContactWithChats): ContactDto {
    const chats = [...contact.chats].sort((a, b) => {
      const ta = a.lastMessageAt?.getTime() ?? 0;
      const tb = b.lastMessageAt?.getTime() ?? 0;
      return tb - ta;
    });
    return { id: contact.id, title: contact.title, chats: chats.map(toChatDto) };
  }
}
