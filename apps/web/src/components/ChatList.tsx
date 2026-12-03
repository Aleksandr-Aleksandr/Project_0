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
import { formatChatTime } from '../lib/format';
import { Icon } from './Icon';
import { ProviderIcon } from './ProviderIcon';

/** Светлая палитра: список показывается в светлой панели на главной и в её результатах. */
const TOOLBAR_BUTTON = 'rounded-full px-3 py-1 text-xs font-medium transition';
const BTN_GHOST =
  'border border-ghost-border bg-ghost text-fg hover:bg-ghost-hover';
const BTN_PRIMARY =
  'bg-send text-send-fg hover:bg-send-hover disabled:opacity-40';

/** Список чатов (строки-контакты) с режимом объединения. */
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
      <div className="px-4 py-6 text-sm text-fg-muted">Загрузка чатов…</div>
    );
  }

  if (!rows.length) {
    const hasAccounts = Boolean(accounts?.length);
    return (
      <div className="px-6 py-10 text-center text-sm leading-relaxed text-fg-muted">
        {hasAccounts ? (
          'Пока нет чатов'
        ) : (
          <>
            Нет подключённых аккаунтов.
            <br />
            <NavLink
              to="/settings"
              className="font-medium text-accent hover:underline"
            >
              Подключить аккаунт
            </NavLink>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="p-2">
      <div className="flex items-center justify-between gap-2 px-2 py-2 text-xs">
        {selectMode ? (
          <>
            <span className="text-fg">
              Выбрано: {selectedRows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={exitSelectMode}
                className={`${BTN_GHOST} ${TOOLBAR_BUTTON}`}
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
                className={`${BTN_PRIMARY} ${TOOLBAR_BUTTON}`}
              >
                {merge.isPending ? '…' : 'Объединить'}
              </button>
            </div>
          </>
        ) : (
          <details className="relative ml-auto">
            <summary className="floating-action cursor-pointer list-none" aria-label="Действия с чатами">
              <Icon name="more" size={18} />
            </summary>
            <button type="button" className="recent-row rounded-xl px-2 py-1.5 text-xs text-fg"
              onClick={() => setSelectMode(true)}>
              Объединить чаты
            </button>
          </details>
        )}
      </div>
      {selectMode && (
        <p className="px-2 pb-2 text-[11px] leading-relaxed text-fg-muted">
          Отметите два и больше чатов — они будут показаны как одна переписка.
          Можно выбрать один объединённый чат и добавить в него ещё каналы.
        </p>
      )}
      {merge.isError && (
        <p className="mx-2 mb-2 rounded-xl bg-danger-bg px-3 py-2 text-[11px] text-danger-fg">
          Не удалось объединить: {apiErrorMessage(merge.error)}
        </p>
      )}
      <nav className="flex flex-col gap-0.5">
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
    </div>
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

export function ChatRowView({
  row,
  selectable = false,
  selected = false,
  onToggle,
}: {
  row: ChatRow;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const inner = (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {selectable && (
        <input type="checkbox" checked={selected} readOnly tabIndex={-1} className="shrink-0 accent-fg" />
      )}
      {uniqueProviders(row.chats).map((provider) => (
        <span key={provider} className="shrink-0 text-fg-muted"><ProviderIcon provider={provider} /></span>
      ))}
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{row.title}</span>
      <span className="recent-time shrink-0 text-xs">{formatChatTime(row.lastMessageAt)}</span>
      {row.unreadCount > 0 && (
        <span className="shrink-0 rounded-full bg-send px-1.5 py-0.5 text-[10px] font-semibold text-send-fg">
          {row.unreadCount}
        </span>
      )}
    </div>
  );

  const base =
    'flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition hover:bg-card-hover active:bg-card-hover';

  if (selectable) {
    return (
      <button
        type="button"
        onClick={() => onToggle?.()}
        aria-pressed={selected}
        className={`${base} ${selected ? 'bg-accent-soft ring-1 ring-inset ring-accent-ring' : ''}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <NavLink
      to={row.kind === 'contact' ? `/contact/${row.id}` : `/chat/${row.id}`}
      className={({ isActive }) => `${base} ${isActive ? 'bg-card-hover' : ''}`}
    >
      {inner}
    </NavLink>
  );
}
