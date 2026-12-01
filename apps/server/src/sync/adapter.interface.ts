import { AccountStatus, Direction } from '@chatagg/shared';

/** Вложение письма/сообщения (метаданные; содержимое — в следующих фазах). */
export interface RawAttachment {
  fileName: string;
  mimeType: string;
  size: number;
  /** Байты файла, если адаптер смог их получить (для сохранения на диск) */
  content?: Buffer;
}

/**
 * Сообщение от адаптера провайдера в едином формате — до записи в БД.
 * SyncService мапит его в Chat + Message.
 */
export interface RawIncomingMessage {
  /** Message-ID письма / id сообщения в мессенджере */
  externalId: string;
  /** Ключ чата (треда): `mid:<root>` или `subj:...` */
  chatExternalId: string;
  chatTitle: string;
  senderName: string;
  senderExternalId: string | null;
  text: string | null;
  direction: Direction;
  sentAt: Date;
  attachments: RawAttachment[];
  /** Для почты: цепочка References (для reply-заголовков) */
  references?: string[];
  /** Для почты: адреса получателей (для определения собеседника) */
  recipients?: string[];
  /** Для почты: тема письма (для reply-заголовков) */
  subject?: string;
  /** Провайдер-специфичный контекст чата (сохраняется в Chat.meta) */
  chatMeta?: Record<string, unknown>;
}

/** Контекст отправки — SyncService собирает его из meta чата. */
export interface SendContext {
  to: string[];
  subject: string;
  text: string;
  inReplyTo: string | null;
  references: string[];
  /** Для Discord: id текстового канала */
  channelId?: string;
}

export interface SendResult {
  messageId: string;
}

export interface AdapterCallbacks {
  /** Адаптер отдаёт каждое новое сообщение в SyncService */
  ingest(message: RawIncomingMessage): Promise<void>;
  /** Адаптер сообщает об изменении статуса подключения */
  setStatus(status: AccountStatus, error?: string): Promise<void>;
}

/**
 * Единый интерфейс адаптера провайдера (Telegram, Discord, Email).
 * SyncService управляет жизненным циклом через start/stop.
 */
export interface ChatProviderAdapter {
  /** Подключение + первичный backfill + запуск realtime-листенеров */
  start(): Promise<void>;
  /** Остановка листенеров, закрытие соединений */
  stop(): Promise<void>;
  /** Отправка сообщения в тред/чат */
  send(ctx: SendContext): Promise<SendResult>;
}
