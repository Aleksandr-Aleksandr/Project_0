import type { ChatDto } from '@chatagg/shared';
import { useMemo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAccounts } from '../hooks/useAccounts';
import {
  buildChatRows,
  useChats,
  useMergeRows,
  type ChatRow,
} from '../hooks/useChats';
import { apiErrorMessage } from '../lib/api';
import { PROVIDER_LABELS, formatChatTime } from '../lib/format';

export function ChatList() {
  const { data: chats, isLoading } = useChats();
  const { data: accounts } = useAccounts();
  const navigate = useNavigate();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const merge = useMergeRows();

  const rows = useMemo(() => buildChatRows(chats), [chats]);
  const selectedRows = rows.filter((r) => selected.has(r.key));
  const pickedChats = selectedRows.filter((r) => r.kind === 'chat').length;
  const pickedContacts = selectedRows.filter((r) => r.kind === 'contact')
    .length;
  // 2+ обычных чатов → новый контакт; 1 контакт + 1+ чатов → добавить в него
  const canMerge =
    pickedContacts <= 1 &&
    (pickedContacts === 1 ? pickedChats >= 1 : pickedChats >= 2);

  function toggle(key: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function exitSelectMode(): void {
    setSelectMode(false);
    setSelected(new Set());
    merge.reset();
  }

  async function onMerge(): Promise<void> {
    if (!canMerge || merge.isPending) return;
    try {
      const contactId = await merge.mutateAsync(selectedRows);
      exitSelectMode();
      navigate(`/contact/${contactId}`);
    } catch {
      // текст ошибки показываем в тулбаре
    }
  }

  if (isLoading) {
    return (
      <div className="px-4 py-6 text-sm text-slate-500">Загрузка чатов…</div>
    );
  }

  if (!rows.length) {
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
    <>
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5 text-xs">
        {selectMode ? (
          <>
            <span className="text-slate-400">
              Выбрано: {selectedRows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={exitSelectMode}
                className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
              >
                Отмена
              </button>
              <button
                onClick={() => void onMerge()}
                disabled={!canMerge || merge.isPending}
                title={
                  canMerge
                    ? undefined
                    : 'Отметите минимум два чата либо один объединённый чат и ещё чат'
                }
                className="rounded-lg bg-sky-600 px-2.5 py-1 font-medium text-white transition hover:bg-sky-500 disabled:opacity-40"
              >
                {merge.isPending ? '…' : 'Объединить'}
              </button>
            </div>
          </>
        ) : (
          <button
            onClick={() => setSelectMode(true)}
            title="Показать несколько чатов (почта, Discord…) как одну переписку"
            className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            🔗 Объединить чаты
          </button>
        )}
      </div>
      {selectMode && (
        <p className="border-b border-slate-800 px-3 py-1.5 text-[11px] leading-relaxed text-slate-500">
          Отметите два и больше чатов — они будут показаны как одна переписка.
          Можно выбрать один объединённый чат и добавить в него ещё каналы.
        </p>
      )}
      {merge.isError && (
        <p className="border-b border-slate-800 px-3 py-1.5 text-[11px] text-red-400">
          Не удалось объединить: {apiErrorMessage(merge.error)}
        </p>
      )}
      <nav className="flex-1 overflow-y-auto">
        {rows.map((row) => (
          <ChatRowView
            key={row.key}
            row={row}
            selectable={selectMode}
            selected={selected.has(row.key)}
            onToggle={() => toggle(row.key)}
          />
        ))}
      </nav>
    </>
  );
}

function ProviderBadge({ provider }: { provider: string }) {
  return (
    <span
      className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-400"
      title={PROVIDER_LABELS[provider] ?? provider}
    >
      {PROVIDER_LABELS[provider] ?? provider}
    </span>
  );
}

/** Провайдеры строки без повторов (в порядке каналов). */
function uniqueProviders(chats: ChatDto[]): string[] {
  const seen: string[] = [];
  for (const c of chats) {
    if (!seen.includes(c.provider)) seen.push(c.provider);
  }
  return seen;
}

function ChatRowView({
  row,
  selectable,
  selected,
  onToggle,
}: {
  row: ChatRow;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const inner = (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2">
        {selectable && (
          <input
            type="checkbox"
            checked={selected}
            readOnly
            tabIndex={-1}
            className="shrink-0 accent-sky-600"
          />
        )}
        {row.kind === 'contact' && (
          <span className="shrink-0 text-xs" title="Объединённый чат">
            🔗
          </span>
        )}
        {uniqueProviders(row.chats).map((p) => (
          <ProviderBadge key={p} provider={p} />
        ))}
        <span className="truncate text-sm font-medium text-slate-100">
          {row.title}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="truncate">{formatChatTime(row.lastMessageAt)}</span>
        {row.unreadCount > 0 && (
          <span className="shrink-0 rounded-full bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {row.unreadCount}
          </span>
        )}
      </div>
    </div>
  );

  const base =
    'flex w-full items-start gap-3 border-b border-slate-800/60 px-4 py-3 text-left transition hover:bg-slate-800/50';

  if (selectable) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        className={`${base} ${selected ? 'bg-sky-950/50' : ''}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <NavLink
      to={row.kind === 'contact' ? `/contact/${row.id}` : `/chat/${row.id}`}
      className={({ isActive }) =>
        `${base} ${isActive ? 'bg-slate-800/70' : ''}`
      }
    >
      {inner}
    </NavLink>
  );
}
