import {
  AccountStatus,
  ChatType,
  Direction,
  Provider,
  type AttachmentDto,
  type ChatDto,
  type MessageDto,
} from '@chatagg/shared';
import type { Chat, Message } from '@prisma/client';

export type MessageWithAttachments = Message & {
  attachments: Array<{
    id: string;
    messageId: string;
    fileName: string;
    mimeType: string;
    size: number;
    storagePath: string | null;
  }>;
};

export function toAttachmentDto(a: MessageWithAttachments['attachments'][number]): AttachmentDto {
  return {
    id: a.id,
    fileName: a.fileName,
    mimeType: a.mimeType,
    size: a.size,
    downloadable: Boolean(a.storagePath),
  };
}

/** Чат с подгруженным контактом (если входит в объединённый чат). */
export type ChatWithContact = Chat & {
  contact: { id: string; title: string } | null;
};

export function toChatDto(chat: ChatWithContact): ChatDto {
  return {
    id: chat.id,
    provider: chat.provider as unknown as Provider,
    externalId: chat.externalId,
    title: chat.title,
    type: chat.type as unknown as ChatType,
    lastMessageAt: chat.lastMessageAt?.toISOString() ?? null,
    unreadCount: chat.unreadCount,
    contactId: chat.contact?.id ?? null,
    contactTitle: chat.contact?.title ?? null,
  };
}

export function toMessageDto(message: MessageWithAttachments): MessageDto {
  return {
    id: message.id,
    chatId: message.chatId,
    externalId: message.externalId,
    senderName: message.senderName,
    senderExternalId: message.senderExternalId,
    text: message.text,
    direction: message.direction as unknown as Direction,
    sentAt: message.sentAt.toISOString(),
    attachments: message.attachments.map(toAttachmentDto),
  };
}

export function toPrismaAccountStatus(
  status: AccountStatus,
): 'PENDING' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR' {
  switch (status) {
    case AccountStatus.PENDING:
      return 'PENDING';
    case AccountStatus.CONNECTED:
      return 'CONNECTED';
    case AccountStatus.DISCONNECTED:
      return 'DISCONNECTED';
    case AccountStatus.ERROR:
      return 'ERROR';
  }
}
