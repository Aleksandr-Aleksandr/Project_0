/** Пресеты популярных почтовых провайдеров для формы подключения. */

export interface SmtpImapConfig {
  host: string;
  port: number;
  secure: boolean;
}

export interface EmailPreset {
  id: string;
  label: string;
  imap: SmtpImapConfig;
  smtp: SmtpImapConfig;
  /** Подсказка про пароль приложения и т.п. */
  hint?: string;
}

export const EMAIL_PRESETS: EmailPreset[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    hint: 'Нужен «пароль приложения» (2FA → Пароли приложений)',
  },
  {
    id: 'yandex',
    label: 'Яндекс.Почта',
    imap: { host: 'imap.yandex.ru', port: 993, secure: true },
    smtp: { host: 'smtp.yandex.ru', port: 465, secure: true },
    hint: 'Нужен «пароль приложения» в настройках безопасности',
  },
  {
    id: 'mailru',
    label: 'Mail.ru',
    imap: { host: 'imap.mail.ru', port: 993, secure: true },
    smtp: { host: 'smtp.mail.ru', port: 465, secure: true },
    hint: 'Нужен «пароль для внешних приложений» в настройках безопасности',
  },
  {
    id: 'outlook',
    label: 'Outlook / Office365',
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false },
    hint: 'Для личных аккаунтов может потребоваться вход по OAuth',
  },
];

export function presetById(id: string): EmailPreset | undefined {
  return EMAIL_PRESETS.find((p) => p.id === id);
}
