export const JWT_SECRET = 'JWT_SECRET';

export const AUTH_COOKIE_NAME = 'chatagg_token';

/** 7 дней в миллисекундах — синхронизировано с JWT_EXPIRES_IN по умолчанию. */
export const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
