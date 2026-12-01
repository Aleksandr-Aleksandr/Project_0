import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Provider } from '@chatagg/shared';
import {
  verifyEmailCredentials,
  type EmailCredentials,
} from '../email/email.adapter';
import { presetById } from '../email/email.presets';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from '../sync/sync.service';
import type { ConnectEmailDto } from './dto/connect-email.dto';

export interface AccountPublicDto {
  id: string;
  provider: Provider;
  status: string;
  label: string | null;
  lastSyncedAt: string | null;
}

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly sync: SyncService,
  ) {}

  async list(userId: string): Promise<AccountPublicDto[]> {
    const accounts = await this.prisma.providerAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return accounts.map((a) => ({
      id: a.id,
      provider: a.provider as unknown as Provider,
      status: a.status,
      label: a.label,
      lastSyncedAt: a.lastSyncedAt?.toISOString() ?? null,
    }));
  }

  /**
   * Подключение почтового ящика: resolve серверов по пресету →
   * проверка IMAP+SMTP → шифрование кредов → сохранение → запуск синка.
   */
  async connectEmail(
    userId: string,
    dto: ConnectEmailDto,
  ): Promise<AccountPublicDto> {
    let imap = dto.imap;
    let smtp = dto.smtp;

    if (dto.preset) {
      const preset = presetById(dto.preset);
      if (!preset) throw new BadRequestException('Неизвестный пресет');
      imap = imap ?? preset.imap;
      smtp = smtp ?? preset.smtp;
    }
    if (!imap || !smtp) {
      throw new BadRequestException('Укажите серверы IMAP и SMTP');
    }

    const creds: EmailCredentials = {
      address: dto.email.trim(),
      password: dto.password,
      imap,
      smtp,
    };

    try {
      await verifyEmailCredentials(creds);
    } catch (err) {
      this.logger.warn(
        `Подключение почты не удалось (user ${userId}, ${creds.address}): ${(err as Error).message}`,
      );
      throw new BadRequestException(
        `Не удалось подключиться к почте. ${(err as Error).message}`,
      );
    }

    const encrypted = this.crypto.encryptJson(userId, creds);

    const existing = await this.prisma.providerAccount.findUnique({
      where: { userId_provider: { userId, provider: 'EMAIL' } },
    });
    const account =
      existing === null
        ? await this.prisma.providerAccount.create({
            data: {
              userId,
              provider: 'EMAIL',
              credentials: encrypted,
              label: creds.address,
              status: 'PENDING',
            },
          })
        : await this.prisma.providerAccount.update({
            where: { id: existing.id },
            data: {
              credentials: encrypted,
              label: creds.address,
              status: 'PENDING',
            },
          });

    try {
      await this.sync.startAccount(account.id);
    } catch (err) {
      throw new BadRequestException(
        `Подключение проверено, но синхронизация не запустилась: ${(err as Error).message}`,
      );
    }

    await this.prisma.auditLog.create({
      data: { userId, action: 'EMAIL_CONNECTED', meta: { label: creds.address } },
    });

    return {
      id: account.id,
      provider: Provider.EMAIL,
      status: 'CONNECTED',
      label: account.label,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  async disconnect(userId: string, accountId: string): Promise<{ ok: true }> {
    const account = await this.prisma.providerAccount.findFirst({
      where: { id: accountId, userId },
    });
    if (!account) throw new NotFoundException('Аккаунт не найден');

    await this.sync.stopAccount(account.id);
    await this.prisma.providerAccount.delete({ where: { id: account.id } });
    await this.prisma.auditLog.create({
      data: { userId, action: 'PROVIDER_DISCONNECTED', meta: { provider: account.provider } },
    });
    return { ok: true };
  }
}
