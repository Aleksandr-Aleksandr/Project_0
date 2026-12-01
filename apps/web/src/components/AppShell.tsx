import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useState, type FormEvent } from 'react';
import { ChatList } from '../components/ChatList';
import { useAuth } from '../lib/auth';

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  function onSearch(e: FormEvent): void {
    e.preventDefault();
    const q = search.trim();
    if (q.length >= 2) {
      navigate(`/search?q=${encodeURIComponent(q)}`);
    }
  }

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100">
      <aside className="flex w-80 shrink-0 flex-col border-r border-slate-800 bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <Link to="/" className="text-lg font-bold">
            ChatAgg
          </Link>
          <Link
            to="/settings"
            title="Настройки"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
            </svg>
          </Link>
        </div>

        <form onSubmit={onSearch} className="border-b border-slate-800 px-3 py-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по сообщениям…"
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
          />
        </form>

        <ChatList />

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-2">
          <span className="truncate text-xs text-slate-500">
            {user?.displayName ?? user?.email}
          </span>
          <button
            onClick={onLogout}
            className="shrink-0 text-xs text-slate-400 transition hover:text-slate-100"
          >
            Выйти
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  );
}
