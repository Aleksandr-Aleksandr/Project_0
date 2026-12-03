import { CleanGlass } from '../components/CleanGlass';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { DiscordSettings } from '../components/DiscordSettings';
import { PasswordSection } from '../components/PasswordSection';
import { ThemeSection } from '../components/ThemeSection';
import {
  useAccounts,
  useConnectEmail,
  useDisconnectAccount,
} from '../hooks/useAccounts';
import { useAuth } from '../lib/auth';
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

const INPUT_CLASS = 'field w-full rounded-xl px-3 py-2.5 text-sm';
const OK_CLASS =
  'rounded-xl border material-success px-3 py-2 text-sm ';
const ERROR_CLASS =
  'rounded-xl border border-danger-fg/20 bg-danger-bg px-3 py-2 text-sm text-danger-fg';

export function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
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

  async function onLogout(): Promise<void> {
    await logout();
    navigate('/login', { replace: true });
  }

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
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-24 sm:px-6">
        <h1 className="mb-6 text-2xl font-semibold text-fg">Настройки</h1>

        <PasswordSection />
        <ThemeSection />

        <section className="mb-6">
          <h2 className="mb-3 text-sm font-semibold text-fg">
            Подключённые аккаунты
          </h2>
          {isLoading ? (
            <div className="text-sm text-fg-muted">Загрузка…</div>
          ) : !accounts?.length ? (
            <CleanGlass className="rounded-3xl px-4 py-6 text-center text-sm text-fg-muted">
              Аккаунтов пока нет — подключите первый ниже.
            </CleanGlass>
          ) : (
            <div className="space-y-2">
              {accounts.map((account) => (
                <CleanGlass
                  key={account.id}
                  radius={16}
                  className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="pill">
                        {PROVIDER_LABELS[account.provider] ?? account.provider}
                      </span>
                      <span className="truncate text-sm font-medium text-fg">
                        {account.label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-fg-muted">
                      {STATUS_LABELS[account.status] ?? account.status}
                    </div>
                  </div>
                  <button
                    onClick={() => disconnect.mutate(account.id)}
                    disabled={disconnect.isPending}
                    className="btn-danger shrink-0 rounded-full px-3 py-1.5 text-xs font-medium"
                  >
                    Отключить
                  </button>
                </CleanGlass>
              ))}
            </div>
          )}
        </section>

        <div className="mb-6">
          <DiscordSettings />
        </div>

        <CleanGlass as="section" className="rounded-3xl p-5">
          <h2 className="mb-1 text-sm font-semibold text-fg">
            Подключить почту
          </h2>
          <p className="mb-4 text-xs text-fg-muted">
            Пароль шифруется (AES-256-GCM) и никогда не отображается обратно.
          </p>

          <form onSubmit={onConnect} className="space-y-4">
            <div>
              <label
                htmlFor="preset"
                className="mb-1 block text-sm text-fg"
              >
                Провайдер
              </label>
              <select
                id="preset"
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
                className={INPUT_CLASS}
              >
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              {activePreset?.hint && (
                <p className="mt-1 text-xs text-fg-muted">
                  {activePreset.hint}{' '}
                  {activePreset.helpUrl && (
                    <a
                      href={activePreset.helpUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-accent hover:underline"
                    >
                      {activePreset.helpLabel ?? 'Подробная инструкция'}
                    </a>
                  )}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="mb-1 block text-sm text-fg">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-sm text-fg"
              >
                Пароль / пароль приложения
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={INPUT_CLASS}
                placeholder="••••••••"
              />
            </div>

            {preset === 'custom' && (
              <CustomServers value={custom} onChange={setCustom} />
            )}

            {connectError && <div className={ERROR_CLASS}>{connectError}</div>}
            {okMessage && <div className={OK_CLASS}>{okMessage}</div>}

            <button
              type="submit"
              disabled={connect.isPending}
              className="btn-primary w-full rounded-xl px-3 py-2.5 text-sm font-medium"
            >
              {connect.isPending
                ? 'Проверяем и подключаем…'
                : 'Проверить и подключить'}
            </button>
          </form>
        </CleanGlass>

        {/* Аккаунт и выход — перенесено сюда из бывшего сайдбара */}
        <CleanGlass className="mt-6 flex items-center justify-between gap-3 rounded-3xl px-5 py-4">
          <div className="min-w-0">
            <div className="text-sm font-medium text-fg">
              {user?.displayName || 'Аккаунт'}
            </div>
            <div className="truncate text-xs text-fg-muted">{user?.email}</div>
          </div>
          <button
            onClick={() => void onLogout()}
            className="btn-danger shrink-0 rounded-full px-4 py-2 text-sm font-medium"
          >
            Выйти
          </button>
        </CleanGlass>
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
  const field = 'field w-full rounded-xl px-3 py-2 text-sm';
  return (
    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-divider bg-ghost p-3">
      <div>
        <label className="mb-1 block text-xs text-fg-muted">IMAP-хост</label>
        <input
          className={field}
          value={value.imapHost}
          onChange={(e) => onChange({ ...value, imapHost: e.target.value })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-fg-muted">IMAP-порт</label>
        <input
          type="number"
          className={field}
          value={value.imapPort}
          onChange={(e) => onChange({ ...value, imapPort: Number(e.target.value) })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-fg-muted">SMTP-хост</label>
        <input
          className={field}
          value={value.smtpHost}
          onChange={(e) => onChange({ ...value, smtpHost: e.target.value })}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-fg-muted">SMTP-порт</label>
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
