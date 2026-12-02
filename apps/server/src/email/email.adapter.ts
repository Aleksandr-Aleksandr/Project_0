import { Logger } from '@nestjs/common';
import { AccountStatus, Direction } from '@chatagg/shared';
import { ImapFlow } from 'imapflow';
import { createTransport, type Transporter } from 'nodemailer';
import { randomUUID } from 'node:crypto';
import type { SmtpImapConfig } from './email.presets';
import { describeImapError, describeSmtpError } from './email.errors';
import {
  counterKey,
  counterpartFor,
  emailChatTitle,
  normalizeSubject,
  parseRawEmail,
} from './email.parser';
import type {
  AdapterCallbacks,
  ChatProviderAdapter,
  RawIncomingMessage,
  SendContext,
  SendResult,
} from '../sync/adapter.interface';

export interface EmailCredentials {
  address: string;
  password: string;
  imap: SmtpImapConfig;
  smtp: SmtpImapConfig;
}

const BACKFILL_DAYS = 30;
const BACKFILL_LIMIT_PER_FOLDER = 200;
const SENT_SYNC_INTERVAL_MS = 120_000;
const RECONNECT_DELAY_MS = 5_000;
const MAX_SYNC_FOLDERS = 15;

/** Папки, которые не синхронизируем (мусор, черновики, спам). */
const EXCLUDED_SPECIAL_USE = new Set([
  '\\Trash',
  '\\Junk',
  '\\Spam',
  '\\Bulk',
  '\\Drafts',
  '\\Nsjunk',
  '\\Nsdrafts',
]);

/**
 * Проверка креденшелов перед сохранением: короткие таймауты,
 * понятные ошибки (IMAP/SMTP).
 */
export async function verifyEmailCredentials(
  creds: EmailCredentials,
): Promise<void> {
  const client = new ImapFlow({
    host: creds.imap.host,
    port: creds.imap.port,
    secure: creds.imap.secure,
    auth: { user: creds.address, pass: creds.password },
    logger: false,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  // Без слушателя 'error' таймаут сокета роняет процесс (unhandled 'error')
  client.on('error', () => {
    // ошибка проявится как reject в connect()/logout() ниже
  });
  try {
    await client.connect();
    await client.mailboxOpen('INBOX');
    await client.logout();
  } catch (err) {
    throw new Error(describeImapError(err));
  }

  const transporter = createTransport({
    host: creds.smtp.host,
    port: creds.smtp.port,
    secure: creds.smtp.secure,
    connectionTimeout: 15_000,
    auth: { user: creds.address, pass: creds.password },
  });
  try {
    await transporter.verify();
  } catch (err) {
    throw new Error(describeSmtpError(err));
  } finally {
    transporter.close();
  }
}

/**
 * Адаптер почты: backfill INBOX+Sent, real-time через IMAP IDLE,
 * отправка через SMTP. Реализует общий ChatProviderAdapter.
 */
export class EmailAdapter implements ChatProviderAdapter {
  private readonly logger = new Logger(EmailAdapter.name);
  private client: ImapFlow | null = null;
  private transport: Transporter | null = null;
  private stopped = false;
  private socketOpen = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnecting = false;
  private consecutiveFailures = 0;
  private sentTimer: NodeJS.Timeout | null = null;
  private idleGeneration = 0;
  private sentPath: string | null | undefined; // undefined = ещё не искали
  private syncFolders: string[] = [];
  private readonly lastUid = new Map<string, number>();

  constructor(
    private readonly creds: EmailCredentials,
    private readonly cb: AdapterCallbacks,
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    this.transport = createTransport({
      host: this.creds.smtp.host,
      port: this.creds.smtp.port,
      secure: this.creds.smtp.secure,
      auth: { user: this.creds.address, pass: this.creds.password },
    });

    await this.connect();
    this.sentPath = await this.resolveSentFolder();
    this.syncFolders = await this.resolveSyncFolders();
    for (const folder of this.syncFolders) {
      try {
        await this.backfill(folder);
      } catch (err) {
        this.logger.warn(
          `Backfill папки ${folder} не удался: ${(err as Error).message}`,
        );
      }
    }
    this.startIdle();
    this.sentTimer = setInterval(() => {
      void this.syncAllFolders();
    }, SENT_SYNC_INTERVAL_MS);

    await this.cb.setStatus(AccountStatus.CONNECTED);
    this.logger.log(`Почта ${this.creds.address}: синхронизация запущена`);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.idleGeneration += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sentTimer) {
      clearInterval(this.sentTimer);
      this.sentTimer = null;
    }
    const client = this.client;
    this.client = null;
    if (client) {
      try {
        client.close();
      } catch {
        // соединение уже могло быть закрыто
      }
    }
    if (this.transport) {
      this.transport.close();
      this.transport = null;
    }
    this.logger.log(`Почта ${this.creds.address}: адаптер остановлен`);
  }

  async send(ctx: SendContext): Promise<SendResult> {
    if (!this.transport) {
      throw new Error('SMTP-транспорт не инициализирован');
    }
    const messageId = `<${randomUUID()}@chatagg>`;
    const info = await this.transport.sendMail({
      from: this.creds.address,
      to: ctx.to,
      subject: ctx.subject,
      text: ctx.text,
      inReplyTo: ctx.inReplyTo ?? undefined,
      references: ctx.references.length ? ctx.references.join(' ') : undefined,
      messageId,
    });
    return { messageId: (info.messageId || messageId).replace(/^<|>$/g, '') };
  }

  // ---------------------------------------------------------------- private

  private async connect(): Promise<void> {
    const client = new ImapFlow({
      host: this.creds.imap.host,
      port: this.creds.imap.port,
      secure: this.creds.imap.secure,
      auth: { user: this.creds.address, pass: this.creds.password },
      logger: false,
      greetingTimeout: 20_000,
      socketTimeout: 300_000,
    });
    client.on('error', (err: Error) => {
      this.logger.warn(
        `IMAP (${this.creds.address}): ${describeImapError(err)}`,
      );
    });
    client.on('close', () => {
      this.socketOpen = false;
      if (!this.stopped) this.scheduleReconnect();
    });
    client.on('exists', (event: { path: string }) => {
      void this.onExists(event.path);
    });
    this.client = client;
    await client.connect();
    this.socketOpen = true;
  }

  private requireClient(): ImapFlow {
    if (!this.client || this.stopped) {
      throw new Error('IMAP-клиент не подключён');
    }
    return this.client;
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer || this.reconnecting) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnect();
    }, RECONNECT_DELAY_MS);
  }

  private async reconnect(): Promise<void> {
    if (this.stopped) return;
    this.reconnecting = true;
    try {
      await this.cb.setStatus(AccountStatus.PENDING);
      await this.connect();
      await this.syncAllFolders();
      this.startIdle();
      this.consecutiveFailures = 0;
      await this.cb.setStatus(AccountStatus.CONNECTED);
      this.logger.log('Переподключение к почте успешно');
    } catch (err) {
      this.consecutiveFailures += 1;
      this.logger.warn(`Переподключение не удалось: ${(err as Error).message}`);
      // Первый-второй сбой сети — ещё не «Ошибка»: остаёмся в PENDING.
      // ERROR ставим только после 3 неудач подряд — чтобы не пугать
      // пользователя при кратковременных сетевых колебаниях.
      const status =
        this.consecutiveFailures >= 3
          ? AccountStatus.ERROR
          : AccountStatus.PENDING;
      await this.cb
        .setStatus(status, (err as Error).message)
        .catch(() => undefined);
      this.scheduleReconnect();
    } finally {
      this.reconnecting = false;
    }
  }

  /** Первичная загрузка: последние N дней, не больше лимита на папку. */
  private async backfill(folder: string): Promise<void> {
    const client = this.requireClient();
    const lock = await client.getMailboxLock(folder);
    try {
      const box = await client.mailboxOpen(folder);
      const since = new Date(Date.now() - BACKFILL_DAYS * 86_400_000);
      const found = await client.search({ since }, { uid: true });
      const uids = (Array.isArray(found) ? found : []).slice(
        -BACKFILL_LIMIT_PER_FOLDER,
      );
      const maxUid = uids.length
        ? (uids[uids.length - 1] as number)
        : Math.max(0, box.uidNext - 1);
      this.lastUid.set(folder, Math.max(this.lastUid.get(folder) ?? 0, maxUid));
      if (uids.length) {
        await this.fetchAndIngest(uids, folder);
      }
      this.logger.log(`Backfill ${folder}: обработано ${uids.length} писем`);
    } finally {
      lock.release();
    }
  }

  private async fetchAndIngest(
    uids: number[],
    folder: string,
  ): Promise<void> {
    const client = this.requireClient();
    for await (const msg of client.fetch(uids, { source: true }, { uid: true })) {
      if (!msg.source) continue;
      try {
        await this.ingestSource(msg.source, folder);
      } catch (err) {
        this.logger.warn(
          `Не удалось обработать письмо uid=${msg.uid}: ${(err as Error).message}`,
        );
      }
    }
  }

  private async ingestSource(
    source: Buffer,
    folder: string,
  ): Promise<void> {
    const parsed = await parseRawEmail(source);
    const fromSelf =
      parsed.fromAddress.toLowerCase() === this.creds.address.toLowerCase();
    // Направление: в Sent — исходящее; в остальных — по отправителю
    const direction =
      folder === this.sentPath || fromSelf
        ? Direction.OUTGOING
        : Direction.INCOMING;

    const counterpart = counterpartFor(parsed, direction);
    const isSelfChat =
      counterpart.toLowerCase() === this.creds.address.toLowerCase();

    const raw: RawIncomingMessage = {
      externalId: parsed.messageId,
      chatExternalId: counterKey(counterpart),
      chatTitle: isSelfChat
        ? 'Мои письма'
        : emailChatTitle(parsed, direction),
      senderName: parsed.fromName,
      senderExternalId: parsed.fromAddress,
      text: parsed.text,
      direction,
      sentAt: parsed.date,
      attachments: parsed.attachments,
      references: parsed.references,
      recipients: parsed.toAddresses,
      subject: normalizeSubject(parsed.subject),
    };
    await this.cb.ingest(raw);
  }

  /** Real-time: IMAP IDLE на INBOX (переподключение — через close-событие). */
  private startIdle(): void {
    this.idleGeneration += 1;
    const generation = this.idleGeneration;
    void (async () => {
      while (!this.stopped && generation === this.idleGeneration) {
        const client = this.client;
        if (!client || !this.socketOpen) return;
        try {
          await client.mailboxOpen('INBOX');
          await client.idle(); // резолвится, когда сервер завершает IDLE
          if (!this.socketOpen) return;
          // IDLE завершён по таймауту сервера (~29 мин) — перезапускаем
        } catch {
          return; // разрыв соединения — reconnect через close-событие
        }
      }
    })();
  }

  private async onExists(path: string): Promise<void> {
    if (path.toUpperCase() !== 'INBOX') return;
    try {
      await this.syncFolder('INBOX');
    } catch (err) {
      this.logger.warn(
        `Ошибка обработки нового письма: ${(err as Error).message}`,
      );
    }
  }

  /** Догоняем новые письма в папке с прошлого известного UID. */
  private async syncFolder(folder: string): Promise<void> {
    const client = this.requireClient();
    const found = await client.search({}, { uid: true });
    const uids = Array.isArray(found) ? found : [];
    const last = this.lastUid.get(folder) ?? 0;
    const fresh = uids.filter((uid) => uid > last);
    if (!fresh.length) return;
    this.lastUid.set(folder, fresh[fresh.length - 1] as number);
    await this.fetchAndIngest(fresh, folder);
    this.logger.log(`${folder}: новых писем ${fresh.length}`);
  }

  /** Периодический синк всех отслеживаемых папок (кроме INBOX — он под IDLE). */
  private async syncAllFolders(): Promise<void> {
    for (const folder of this.syncFolders) {
      if (folder.toUpperCase() === 'INBOX') continue;
      try {
        await this.syncFolder(folder);
      } catch (err) {
        this.logger.warn(
          `Синк папки ${folder} не удался: ${(err as Error).message}`,
        );
      }
    }
  }

  /** Папки для синка: все, кроме мусорных (черновики/спам/корзина). */
  private async resolveSyncFolders(): Promise<string[]> {
    const client = this.requireClient();
    const boxes = await client.list();
    if (!Array.isArray(boxes)) return ['INBOX'];
    const folders = boxes
      .filter((box) => {
        const specialUse = (box.specialUse ?? '').split(' ');
        return !specialUse.some((use) => EXCLUDED_SPECIAL_USE.has(use));
      })
      .map((box) => box.path)
      .slice(0, MAX_SYNC_FOLDERS);
    if (!folders.some((f) => f.toUpperCase() === 'INBOX')) {
      folders.unshift('INBOX');
    }
    this.logger.log(`Папки для синка: ${folders.join(', ')}`);
    return folders;
  }

  /** Папка «Отправленные» через special-use атрибут (локали различаются). */
  private async resolveSentFolder(): Promise<string | null> {
    const client = this.requireClient();
    const boxes = await client.list();
    if (!Array.isArray(boxes)) return null;
    const sent = boxes.find((box) =>
      (box.specialUse ?? '').split(' ').includes('\\Sent'),
    );
    this.sentPath = sent?.path ?? null;
    return this.sentPath;
  }
}
