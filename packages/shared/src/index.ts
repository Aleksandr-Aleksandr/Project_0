/**
 * Общие типы и контракты между сервером и клиентом.
 * Значения enum'ов должны совпадать с enum'ами Prisma-схемы
 * (apps/server/prisma/schema.prisma).
 */

export enum Provider {
  TELEGRAM = 'TELEGRAM',
  DISCORD = 'DISCORD',
  EMAIL = 'EMAIL',
}

export enum AccountStatus {
  PENDING = 'PENDING',
  CONNECTED = 'CONNECTED',
  DISCONNECTED = 'DISCONNECTED',
  ERROR = 'ERROR',
}

export enum ChatType {
  DM = 'DM',
  GROUP = 'GROUP',
  CHANNEL = 'CHANNEL',
  THREAD = 'THREAD',
}

export enum Direction {
  INCOMING = 'INCOMING',
  OUTGOING = 'OUTGOING',
}

export interface UserDto {
  id: string;
  email: string;
  displayName: string | null;
}

export interface AccountDto {
  id: string;
  provider: Provider;
  status: AccountStatus;
  label: string | null;
  lastSyncedAt: string | null;
}

export interface AttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  /** Файл сохранён на сервере и доступен для скачивания */
  downloadable: boolean;
}

export interface ChatDto {
  id: string;
  provider: Provider;
  externalId: string;
  title: string;
  type: ChatType;
  lastMessageAt: string | null;
  unreadCount: number;
  /** Если чат объединён с другими в один «контакт» — id и название этой группы */
  contactId: string | null;
  contactTitle: string | null;
}

/**
 * Объединённый чат: несколько чатов (каналов) разных провайдеров,
 * показываемых как одна переписка. Отвечать можно по любому из каналов.
 */
export interface ContactDto {
  id: string;
  title: string;
  chats: ChatDto[];
}

/**
 * Единый формат сообщения для всех провайдеров
 * (Telegram / Discord / Email) — главный контракт агрегатора.
 */
export interface UnifiedMessage {
  id: string;
  chatId: string;
  externalId: string;
  senderName: string;
  senderExternalId: string | null;
  text: string | null;
  direction: Direction;
  sentAt: string;
  attachments: AttachmentDto[];
}

export type { UnifiedMessage as MessageDto };

/** События, которые сервер рассылает клиентам по WebSocket (Фаза 1+). */
export type ServerEvent =
  | { type: 'message:new'; chatId: string; message: UnifiedMessage }
  | { type: 'chat:updated'; chat: ChatDto };
