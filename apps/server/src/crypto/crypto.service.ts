import {
  createDecipheriv,
  createCipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';

/**
 * Шифрование креденшелов провайдеров (AES-256-GCM).
 * Ключ выводится per-user: HKDF(masterKey, salt=userId) — компрометация
 * одной записи не даёт расшифровать остальные.
 * Формат хранимой строки: base64(iv) . base64(authTag) . base64(ciphertext)
 */
@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly masterKey: Buffer;

  constructor() {
    const hex = process.env.CREDENTIALS_MASTER_KEY;
    if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) {
      this.masterKey = Buffer.from(hex, 'hex');
    } else {
      this.logger.warn(
        'CREDENTIALS_MASTER_KEY не задан — используется небезопасный dev-ключ. ' +
          'Сгенерируйте: openssl rand -hex 32',
      );
      this.masterKey = createHash('sha256')
        .update('chatagg-dev-master-key')
        .digest();
    }
  }

  encryptJson(userId: string, data: unknown): string {
    const key = this.keyFor(userId);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(data);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
  }

  decryptJson<T>(userId: string, payload: string): T {
    const [ivB64, tagB64, ctB64] = payload.split('.');
    if (!ivB64 || !tagB64 || !ctB64) {
      throw new Error('Некорректный формат зашифрованных данных');
    }
    const key = this.keyFor(userId);
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ctB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plaintext) as T;
  }

  private keyFor(userId: string): Buffer {
    return Buffer.from(
      hkdfSync(
        'sha256',
        this.masterKey,
        Buffer.from(userId, 'utf8'),
        Buffer.from('chatagg-credentials-v1', 'utf8'),
        32,
      ),
    );
  }
}
