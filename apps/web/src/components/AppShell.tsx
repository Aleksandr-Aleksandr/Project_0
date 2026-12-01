import { useNavigate } from 'react-router-dom';
import { Provider } from '@chatagg/shared';
import { useAuth } from '../lib/auth';

const PROVIDER_LABELS: Record<Provider, string> = {
  [Provider.TELEGRAM]: 'Telegram',
  [Provider.DISCORD]: 'Discord',
  [Provider.EMAIL]: 'Почта',
};

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100">
      {/* Сайдбар: список чатов */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-slate-800 bg-slate-900">
        <div className="border-b border-slate-800 px-4 py-3">
          <span className="text-lg font-bold">ChatAgg</span>
        </div>

        <div className="flex gap-1 px-3 py-2">
          {Object.values(Provider).map((p) => (
            <span
              key={p}
              className="cursor-default rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400"
              title="Подключение аккаунтов появится в следующих фазах"
            >
              {PROVIDER_LABELS[p]}
            </span>
          ))}
        </div>

        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-slate-500">
          Чатов пока нет.
          <br />
          Подключите Telegram, Discord или почту —
          <br />
          фильтры по провайдерам заработают в Фазе 1.
        </div>
      </aside>

      {/* Основная область */}
      <main className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-800 px-6 py-3">
          <div className="text-sm text-slate-400">
            Вы вошли как{' '}
            <span className="text-slate-200">
              {user?.displayName ?? user?.email}
            </span>
          </div>
          <button
            onClick={onLogout}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          >
            Выйти
          </button>
        </header>

        <div className="flex flex-1 items-center justify-center">
          <div className="max-w-md text-center">
            <h2 className="mb-2 text-xl font-semibold">
              Каркас готов, чаты впереди
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              Регистрация, вход и tenant-изоляция работают. В Фазе 1 сюда
              появится лента сообщений Telegram с real-time обновлениями через
              WebSocket, а затем — Discord и почта.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
