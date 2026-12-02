import type { ChatDto } from '@chatagg/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MessageThread } from '../components/MessageThread';
import { useAccounts } from '../hooks/useAccounts';
import {
  flattenMessagePages,
  scopeKey,
  useChats,
  useDeleteContact,
  useMessages,
  useRemoveChatFromContact,
  useRenameContact,
  useSendMessage,
  type MessageScope,
} from '../hooks/useChats';
import { api, apiErrorMessage } from '../lib/api';
import { PROVIDER_LABELS } from '../lib/format';

export type ChatPageKind = 'chat' | 'contact';

const REPLY_CHANNEL_STORAGE_PREFIX = 'chatagg:reply-channel:';

/** Запомненный канал ответа для объединённого чата (между сессиями). */
function readStoredChannel(contactId: string): string | null {
  try {
    return localStorage.getItem(REPLY_CHANNEL_STORAGE_PREFIX + contactId);
  } catch {
    return null;
  }
}

function storeChannel(contactId: string, chatId: string): void {
  try {
    localStorage.setItem(REPLY_CHANNEL_STORAGE_PREFIX + contactId, chatId);
  } catch {
    // приватный режим браузера — не критично
  }
}

const MENU_ITEM_CLASS =
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-slate-200 transition hover:bg-slate-800';

/**
 * Страница переписки: один чат (/chat/:id) или объединённый (/contact/:id) —
 * общая лента всех каналов с выбором канала для ответа.
 */
export function ChatPage({ kind }: { kind: ChatPageKind }) {
  const params = useParams<{ chatId: string; contactId: string }>();
  const scope = useMemo<MessageScope | undefined>(() => {
    if (kind === 'contact') {
      return params.contactId ? { kind, id: params.contactId } : undefined;
    }
    return params.chatId ? { kind, id: params.chatId } : undefined;
  }, [kind, params.chatId, params.contactId]);
  const currentScopeKey = scopeKey(scope);
  const isContact = kind === 'contact';
  const navigate = useNavigate();
  const { data: chats } = useChats();
  const { data: accounts } = useAccounts();
  const {
    data: messagesData,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useMessages(scope);
  const messages = useMemo(
    () => flattenMessagePages(messagesData?.pages),
    [messagesData],
  );
  const send = useSendMessage(scope);
  const rename = useRenameContact();
  const removeChat = useRemoveChatFromContact();
  const deleteContact = useDeleteContact();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  // Канал ответа, выбранный вручную в этой сессии
  const [manualChannel, setManualChannel] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const firstRenderRef = useRef(true);

  // Чаты, входящие в открытую переписку (для контакта — все его каналы)
  const scopeChats = useMemo<ChatDto[]>(() => {
    if (!chats || !scope) return [];
    return scope.kind === 'contact'
      ? chats.filter((c) => c.contactId === scope.id)
      : chats.filter((c) => c.id === scope.id);
  }, [chats, scope]);
  const title =
    (isContact ? scopeChats[0]?.contactTitle : null) ??
    scopeChats[0]?.title ??
    'Загрузка…';

  // Сброс состояния интерфейса при переходе на другую переписку
  useEffect(() => {
    setManualChannel(null);
    setEditingTitle(false);
    setMenuOpen(false);
  }, [currentScopeKey]);

  // Пометить чат (или все чаты контакта) прочитанным при открытии
  useEffect(() => {
    if (!scope) return;
    const path =
      scope.kind === 'contact'
        ? `/contacts/${scope.id}/read`
        : `/chats/${scope.id}/read`;
    api
      .post(path)
      .then(() => {
        queryClient.setQueryData<ChatDto[]>(['chats'], (old) =>
          old?.map((c) =>
            scope.kind === 'contact'
              ? c.contactId === scope.id
                ? { ...c, unreadCount: 0 }
                : c
              : c.id === scope.id
                ? { ...c, unreadCount: 0 }
                : c,
          ),
        );
      })
      .catch(() => undefined);
  }, [scope, queryClient]);

  // Автоскролл: к последнему сообщению при первом открытии и новых сообщениях
  useEffect(() => {
    if (firstRenderRef.current && messages.length) {
      firstRenderRef.current = false;
      bottomRef.current?.scrollIntoView();
      return;
    }
    const last = messages[messages.length - 1];
    if (last?.direction === 'OUTGOING') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, messages]);

  // Отвечать можно только по каналам аккаунтов с активным подключением
  const connectedProviders = new Set(
    (accounts ?? [])
      .filter((a) => a.status === 'CONNECTED')
      .map((a) => a.provider),
  );
  const sendableChats = scopeChats.filter((c) =>
    connectedProviders.has(c.provider),
  );
  // Приоритет канала ответа: ручной выбор → запомненный → чат последнего
  // сообщения → первый доступный → первый попавшийся
  const lastChatId = messages[messages.length - 1]?.chatId ?? null;
  const storedChannel =
    isContact && scope?.kind === 'contact' ? readStoredChannel(scope.id) : null;
  const replyChatId = ((): string | null => {
    const isSendable = (id: string) => sendableChats.some((c) => c.id === id);
    for (const id of [manualChannel, storedChannel, lastChatId]) {
      if (id && isSendable(id)) return id;
    }
    return sendableChats[0]?.id ?? scopeChats[0]?.id ?? null;
  })();
  const replyChat = scopeChats.find((c) => c.id === replyChatId) ?? null;
  // Бейдж провайдера на пузырях — только в объединённой переписке
  const providerByChatId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of scopeChats) map[c.id] = c.provider;
    return map;
  }, [scopeChats]);
  const scopeProviders = [...new Set(scopeChats.map((c) => c.provider))];

  function handleSend(): void {
    const text = draft.trim();
    if (!text || send.isPending) return;
    if (isContact) {
      if (!replyChatId) return;
      // Запоминаем канал — в следующий раз ответ уйдёт туда же
      if (scope?.kind === 'contact') storeChannel(scope.id, replyChatId);
    }
    send.mutate(
      { text, chatId: replyChatId ?? undefined },
      { onSuccess: () => setDraft('') },
    );
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function startRename(): void {
    setTitleDraft(title);
    setEditingTitle(true);
    setMenuOpen(false);
  }

  function submitTitle(): void {
    const next = titleDraft.trim();
    setEditingTitle(false);
    if (!next || next === title) return;
    if (scope?.kind === 'contact') {
      rename.mutate({ contactId: scope.id, title: next });
    }
  }

  /** Исключить канал; если в контакте было два чата — он распадается. */
  function excludeChat(chatId: string): void {
    if (scope?.kind !== 'contact') return;
    setMenuOpen(false);
    const remaining = scopeChats.filter((c) => c.id !== chatId);
    removeChat.mutate(
      { contactId: scope.id, chatId },
      {
        onSuccess: () => {
          if (remaining.length === 1) {
            navigate(`/chat/${remaining[0]?.id ?? ''}`);
          }
        },
      },
    );
  }

  /** Разъединить чаты: переписка открывается в первом из них. */
  function splitContact(): void {
    if (scope?.kind !== 'contact') return;
    setMenuOpen(false);
    const first = scopeChats[0];
    deleteContact.mutate(scope.id, {
      onSuccess: () => navigate(first ? `/chat/${first.id}` : '/'),
    });
  }

  return (
    <div className="flex h-full flex-col">
      <header className="relative flex items-center gap-3 border-b border-slate-800 px-6 py-3">
        {scopeProviders.map((p) => (
          <span
            key={p}
            className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-xs uppercase text-slate-400"
          >
            {PROVIDER_LABELS[p] ?? p}
          </span>
        ))}
        {isContact ? (
          editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={submitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitTitle();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              maxLength={200}
              placeholder="Название переписки"
              className="min-w-0 flex-1 rounded-lg border border-sky-700 bg-slate-900 px-2 py-1 font-semibold text-slate-100 outline-none"
            />
          ) : (
            <button
              onClick={startRename}
              title="Переименовать"
              className="truncate font-semibold transition hover:text-sky-300"
            >
              {title}
            </button>
          )
        ) : (
          <h2 className="truncate font-semibold">{title}</h2>
        )}
        {!isContact && scopeChats[0]?.provider === 'DISCORD' && (
          <span className="ml-auto text-xs text-slate-500">
            Ответ отправится от имени бота ChatAgg
          </span>
        )}
        {isContact && (
          <div className="relative ml-auto shrink-0">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              title="Управление объединённым чатом"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="rounded-lg px-2.5 py-1 text-lg leading-none text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            >
              ⋯
            </button>
            {menuOpen && (
              <>
                <button
                  type="button"
                  aria-label="Закрыть меню"
                  onClick={() => setMenuOpen(false)}
                  className="fixed inset-0 z-10 cursor-default"
                />
                <div
                  role="menu"
                  className="absolute right-0 top-full z-20 mt-1 w-80 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl"
                >
                  <button onClick={startRename} className={MENU_ITEM_CLASS}>
                    ✎ Переименовать
                  </button>
                  <div className="mt-1 border-t border-slate-800 px-2 pb-1 pt-2 text-[11px] uppercase tracking-wide text-slate-500">
                    Исключить канал
                  </div>
                  {scopeChats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => excludeChat(c.id)}
                      disabled={removeChat.isPending}
                      className={`${MENU_ITEM_CLASS} justify-between disabled:opacity-50`}
                    >
                      <span className="truncate">
                        <span className="text-slate-500">
                          {PROVIDER_LABELS[c.provider] ?? c.provider} ·
                        </span>{' '}
                        {c.title}
                      </span>
                      <span className="shrink-0 text-slate-500">✕</span>
                    </button>
                  ))}
                  <div className="mt-1 border-t border-slate-800 pt-1">
                    <button
                      onClick={splitContact}
                      disabled={deleteContact.isPending}
                      className={`${MENU_ITEM_CLASS} text-red-300 disabled:opacity-50`}
                    >
                      ⤿ Разъединить чаты
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {hasNextPage && (
          <div className="mb-3 flex justify-center">
            <button
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-400 transition hover:border-slate-500 hover:text-slate-200 disabled:opacity-50"
            >
              {isFetchingNextPage
                ? 'Загружаем…'
                : 'Загрузить ещё предыдущие'}
            </button>
          </div>
        )}
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Загрузка сообщений…
          </div>
        ) : (
          <MessageThread
            messages={messages}
            providerByChatId={isContact ? providerByChatId : undefined}
          />
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-800 px-6 py-3">
        {isContact && (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="shrink-0">Ответить через:</span>
            <select
              value={replyChatId ?? ''}
              onChange={(e) => setManualChannel(e.target.value)}
              aria-label="Канал для ответа"
              className="max-w-[300px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              {scopeChats.map((c) => {
                const sendable = connectedProviders.has(c.provider);
                return (
                  <option key={c.id} value={c.id} disabled={!sendable}>
                    {PROVIDER_LABELS[c.provider] ?? c.provider} · {c.title}
                    {sendable ? '' : ' — аккаунт отключён'}
                  </option>
                );
              })}
            </select>
            {replyChat?.provider === 'DISCORD' && (
              <span className="text-slate-500">
                ответ отправится от имени бота ChatAgg
              </span>
            )}
          </div>
        )}
        <div className="flex items-end gap-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="Написать ответ…"
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
          />
          <button
            onClick={handleSend}
            disabled={
              send.isPending || !draft.trim() || (isContact && !replyChatId)
            }
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
          >
            {send.isPending ? '…' : 'Отправить'}
          </button>
        </div>
        {send.isError && (
          <div className="mt-2 text-xs text-red-400">
            {apiErrorMessage(
              send.error,
              'Не удалось отправить. Попробуйте ещё раз.',
            )}
          </div>
        )}
      </div>
    </div>
  );
}
