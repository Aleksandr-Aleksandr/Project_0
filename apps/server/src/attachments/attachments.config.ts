import { join } from 'node:path';

/** Каталог для сохранения вложений (относительно cwd сервера в dev). */
export const ATTACHMENTS_DIR =
  process.env.ATTACHMENTS_DIR ?? join(process.cwd(), 'uploads', 'attachments');

/** Лимит на один файл — больше сохраняется только метаданные. */
export const ATTACHMENT_MAX_BYTES =
  Number(process.env.ATTACHMENT_MAX_MB ?? '25') * 1024 * 1024;
