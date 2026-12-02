import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

/** Понятный текст ошибки из ответа API (message от NestJS) или fallback. */
export function apiErrorMessage(
  err: unknown,
  fallback = 'Неизвестная ошибка',
): string {
  const message = (err as { response?: { data?: { message?: unknown } } })
    ?.response?.data?.message;
  if (Array.isArray(message)) {
    return typeof message[0] === 'string' ? message[0] : fallback;
  }
  return typeof message === 'string' && message ? message : fallback;
}
