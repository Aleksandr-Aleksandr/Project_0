import type { ChatDto } from '@chatagg/shared';
import { NavLink } from 'react-router-dom';
import { useAccounts } from '../hooks/useAccounts';
import { useChats } from '../hooks/useChats';
import { PROVIDER_LABELS, formatChatTime } from '../lib/format';

export function ChatList() {
  const { data: chats, isLoading } = useChats();
  const { data: accounts } = useAccounts();

  if (isLoading) {
    return (
      <div className="px-4 py-6 text-sm text-slate-500">Загрузка чатов…</div>
    );
  }

  if (!chats?.length) {
    const hasAccounts = Boolean(accounts?.length);
    return (
      <div className="px-6 py-10 text-center text-sm leading-relaxed text-slate-500">
        {hasAccounts ? (
          <>
            Пока нет чатов.
            <br />
            Синхронизация почты могла ещё не завершиться — обновите страницу
            через минуту.
          </>
        ) : (
          <>
            Нет подключённых аккаунтов.
            <br />
            <NavLink to="/settings" className="text-sky-400 hover:underline">
              Подключите почту в настройках
            </NavLink>
          </>
        )}
      </div>
    );
  }

  return (
    <nav className="flex-1 overflow-y-auto">
      {chats.map((chat) => (
        <ChatRow key={chat.id} chat={chat} />
      ))}
    </nav>
  );
}

function ChatRow({ chat }: { chat: ChatDto }) {
  return (
    <NavLink
      to={`/chat/${chat.id}`}
      className={({ isActive }) =>
        `flex items-start gap-3 border-b border-slate-800/60 px-4 py-3 transition hover:bg-slate-800/50 ${
          isActive ? 'bg-slate-800/70' : ''
        }`
      }
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-400 bg-slate-800"
            title={PROVIDER_LABELS[chat.provider] ?? chat.provider}
          >
            {PROVIDER_LABELS[chat.provider] ?? chat.provider}
          </span>
          <span className="truncate text-sm font-medium text-slate-100">
            {chat.title}
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate">{formatChatTime(chat.lastMessageAt)}</span>
          {chat.unreadCount > 0 && (
            <span className="shrink-0 rounded-full bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {chat.unreadCount}
            </span>
          )}
        </div>
      </div>
    </NavLink>
  );
}
