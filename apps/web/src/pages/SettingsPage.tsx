import { useState, type FormEvent } from 'react';
import { DiscordSettings } from '../components/DiscordSettings';
import { PasswordSection } from '../components/PasswordSection';
import {
  useAccounts,
  useConnectEmail,
  useDisconnectAccount,
} from '../hooks/useAccounts';
import { PROVIDER_LABELS } from '../lib/format';

interface PresetOption {
  id: string;
  label: string;
  hint: string;
  helpUrl?: string;
  helpLabel?: string;
}

const PRESETS: PresetOption[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    hint: 'Обычный пароль не подойдёт — создайте пароль приложения.',
    helpUrl: 'https://myaccount.google.com/apppasswords',
    helpLabel: 'Создать пароль приложения Google',
  },
  {
    id: 'yandex',
    label: 'Яндекс.Почта',
    hint: 'Нужен пароль приложения + включённый IMAP в настройках почты.',
    helpUrl: 'https://id.yandex.ru/security/app-passwords',
    helpLabel: 'Пароли приложений Яндекса',
  },
  {
    id: 'mailru',
    label: 'Mail.ru',
    hint: 'Нужен пароль для внешних приложений в настройках безопасности.',
    helpUrl: 'https://account.mail.ru/user/2-step-auth/passwords/',
    helpLabel: 'Пароли для внешних приложений Mail.ru',
  },
  {
    id: 'outlook',
    label: 'Outlook / Office365',
    hint: 'Может потребовать вход по OAuth (в разработке).',
  },
  { id: 'custom', label: 'Другой (вручную)', hint: '' },
];

const STATUS_LABELS: Record<string, string> = {
  CONNECTED: 'Подключён',
  PENDING: 'Подключение…',
  DISCONNECTED: 'Отключён',
  ERROR: 'Ошибка',
};

export function SettingsPage() {
  const { data: accounts, isLoading } = useAccounts();
  const connect = useConnectEmail();
  const disconnect = useDisconnectAccount();
  const [preset, setPreset] = useState('gmail');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [custom, setCustom] = useState({
    imapHost: '',
    imapPort: 993,
    imapSecure: true,
    smtpHost: '',
    smtpPort: 465,
    smtpSecure: true,
  });
  const [okMessage, setOkMessage] = useState<string | null>(null);

  const activePreset = PRESETS.find((p) => p.id === preset);

  async function onConnect(e: FormEvent): Promise<void> {
    e.preventDefault();
    setOkMessage(null);
    connect.mutate(
      {
        preset: preset === 'custom' ? undefined : preset,
        email,
        password,
        ...(preset === 'custom'
          ? {
              imap: {
                host: custom.imapHost,
                port: Number(custom.imapPort),
                secure: custom.imapSecure,
              },
              smtp: {
                host: custom.smtpHost,
                port: Number(custom.smtpPort),
                secure: custom.smtpSecure,
              },
            }
          : {}),
      },
      {
        onSuccess: () => {
          setPassword('');
          setOkMessage('Почта подключена, синхронизация запущена');
        },
      },
    );
  }

  const connectError = (() => {
    const data = (
      connect.error as {
        response?: { data?: { message?: unknown } };
      } | null
    )?.response?.data;
    const message = data?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string') return message;
    return null;
  })();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-8">
        <h1 className="mb-6 text-xl font-semibold">Настройки</h1>

        <PasswordSection />

        <section className="mb-8">
          <h2 className="mb-3 text-sm font-medium text-slate-400">
            Подключённые аккаунты
          </h2>
          {isLoading ? (
            <div className="text-sm text-slate-500">Загрузка…</div>
          ) : !accounts?.length ? (
            <div className="rounded-xl border border-dashed border-slate-700 px-4 py-6 text-center text-sm text-slate-500">
              Аккаунтов пока нет — подключите первый ниже.
            </div>
          ) : (
            <div className="space-y-2">
              {accounts.map((account) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                        {PROVIDER_LABELS[account.provider] ?? account.provider}
                      </span>
                      <span className="text-sm text-slate-100">
                        {account.label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {STATUS_LABELS[account.status] ?? account.status}
                    </div>
                  </div>
                  <button
                    onClick={() => disconnect.mutate(account.id)}
                    disabled={disconnect.isPending}
                    className="rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-400 transition hover:bg-red-950/50"
                  >
                    Отключить
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="mb-8">
          <DiscordSettings />
        </div>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="mb-1 text-sm font-medium text-slate-300">
            Подключить почту
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Пароль шифруется (AES-256-GCM) и никогда не отображается обратно.
          </p>

          <form onSubmit={onConnect} className="space-y-4">
            <div>
              <label
                htmlFor="preset"
                className="mb-1 block text-sm text-slate-300"
              >
                Провайдер
              </label>
              <select
                id="preset"
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
              >
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              {activePreset?.hint && (
                <p className="mt-1 text-xs text-slate-500">
                  {activePreset.hint}{' '}
                  {activePreset.helpUrl && (
                    <a
                      href={activePreset.helpUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-400 hover:underline"
                    >
                      {activePreset.helpLabel ?? 'Подробная инструкция'}
                    </a>
                  )}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="mb-1 block text-sm text-slate-300">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-sm text-slate-300"
              >
                Пароль / пароль приложения
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
                placeholder="••••••••"
              />
            </div>

            {preset === 'custom' && (
              <CustomServers value={custom} onChange={setCustom} />
            )}

            {connectError && (
              <div className="rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-300">
                {connectError}
              </div>
            )}
            {okMessage && (
              <div className="rounded-lg border border-emerald-800 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">
                {okMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={connect.isPending}
              className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
            >
              {connect.isPending
                ? 'Проверяем и подключаем…'
                : 'Проверить и подключить'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

interface CustomServersValue {
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
}

function CustomServers({
  value,
  onChange,
}: {
  value: CustomServersValue;
  onChange: (next: CustomServersValue) => void;
}) {
  const field =
    'w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-100';
  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 p-3">
      <div>
        <label className="mb-1 block text-xs text-slate-400">IMAP-хост</label>
        <input
          className={field}
          value={value.imapHost}
          onChange={(e) => onChange({ ...value, imapHost: e.target.value })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-slate-400">IMAP-порт</label>
        <input
          type="number"
          className={field}
          value={value.imapPort}
          onChange={(e) => onChange({ ...value, imapPort: Number(e.target.value) })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-slate-400">SMTP-хост</label>
        <input
          className={field}
          value={value.smtpHost}
          onChange={(e) => onChange({ ...value, smtpHost: e.target.value })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-slate-400">SMTP-порт</label>
        <input
          type="number"
          className={field}
          value={value.smtpPort}
          onChange={(e) => onChange({ ...value, smtpPort: Number(e.target.value) })}
          required
        />
      </div>
    </div>
  );
}
