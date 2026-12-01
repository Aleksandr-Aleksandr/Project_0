/**
 * Человекочитаемые описания ошибок почтовых серверов.
 * ImapFlow и Nodemailer упаковывают реальную причину (AUTHENTICATIONFAILED и т.п.)
 * в поля responseText/code — здесь достаём её и добавляем подсказку.
 */

interface ImapErrorLike {
  message?: string;
  code?: string;
  response?: string;
  responseText?: string;
}

const IMAP_HINTS: Array<{ pattern: RegExp; hint: string }> = [
  {
    pattern:
      /AUTHENTICATIONFAILED|AUTHENTICATION FAILED|INVALIDLOGIN|INVALID LOGIN|LOGIN FAILED|Wrong password|Invalid credentials/i,
    hint:
      'Сервер отклонил логин или пароль. Для Gmail, Яндекса и Mail.ru нужен «пароль приложения», а не обычный пароль аккаунта.',
  },
  {
    pattern: /ECONNREFUSED|EHOSTUNREACH|ENOTFOUND/i,
    hint: 'Не удалось подключиться к серверу — проверьте хост и порт.',
  },
  {
    pattern: /ETIMEOUT|ETIMEDOUT|timeout/i,
    hint:
      'Сервер не ответил вовремя — проверьте хост, порт и доступность сети.',
  },
  {
    pattern: /CERT|SSL|TLS/i,
    hint:
      'Проблема защищённого соединения — проверьте порт и флаг SSL для вашего провайдера.',
  },
];

export function describeImapError(err: unknown): string {
  const e = (err ?? {}) as ImapErrorLike;
  const detail = (e.responseText ?? e.response ?? '').trim();
  const parts = [detail, e.code].filter((v): v is string => Boolean(v));
  const raw = parts.length ? ` [${parts.join(' · ')}]` : '';
  const haystack = `${e.message ?? ''} ${detail} ${e.code ?? ''}`;
  const hint = IMAP_HINTS.find((h) => h.pattern.test(haystack))?.hint;
  const base = `IMAP${raw}: ${e.message ?? 'неизвестная ошибка'}.`;
  return hint ? `${base} ${hint}` : base;
}

const SMTP_HINTS: Record<string, string> = {
  EAUTH: 'SMTP отклонил логин или пароль — используйте пароль приложения.',
  ECONNECTION: 'Не удалось подключиться к SMTP — проверьте хост и порт.',
  ETIMEDOUT: 'SMTP не ответил вовремя — проверьте хост и порт.',
  ESOCKET: 'Соединение с SMTP оборвалось — проверьте хост, порт и SSL.',
  EENVELOPE: 'Некорректный адрес отправителя или получателя.',
};

interface SmtpErrorLike {
  message?: string;
  code?: string;
  response?: string;
}

export function describeSmtpError(err: unknown): string {
  const e = (err ?? {}) as SmtpErrorLike;
  const raw = [e.code, e.response].filter(Boolean).join(' · ');
  const hint = e.code ? SMTP_HINTS[e.code] : undefined;
  const base = `SMTP${raw ? ` [${raw}]` : ''}: ${e.message ?? 'неизвестная ошибка'}.`;
  return hint ? `${base} ${hint}` : base;
}
