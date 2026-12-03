import { FloatingPanel } from '../components/FloatingPanel';
import { Icon } from '../components/Icon';
import { useScrollEdges } from '../hooks/useScrollEdges';
import { useDismissOnEscape, useWorkspaceMemory, useWorkspaceState } from '../lib/workspaceNavigation';
import type { ChatDto } from '@chatagg/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AssistantResponse } from '../components/AssistantResponse';
import { CleanGlass } from '../components/CleanGlass';
import { UniversalInput } from '../components/UniversalInput';
import { MessageThread } from '../components/MessageThread';
import { useAskAssistant, useAssistantEnabled } from '../hooks/useAssistant';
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
import { useClickOutside } from '../hooks/useClickOutside';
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
  'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-fg transition hover:bg-ghost-hover disabled:opacity-50';
const MENU_SECTION_CLASS =
  'mt-1 border-t border-divider px-3 pb-1 pt-2 text-[11px] uppercase tracking-wide text-fg-muted';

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
  const assistantEnabled = useAssistantEnabled();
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
  const { key: entryKey } = useLocation();
  const memory = useWorkspaceMemory();
  const [draft, setDraft] = useWorkspaceState(`draft:${currentScopeKey}`, '');
  const [question, setQuestion] = useWorkspaceState(`question:${currentScopeKey}`, '');
  const [asking, setAsking] = useState(false);
  const assistantMode = assistantEnabled && asking;
  const ask = useAskAssistant();
  const { reset: resetAnswer } = ask;
  // Канал ответа, выбранный вручную в этой сессии
  const [manualChannel, setManualChannel] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const scrollKey = `chat:${entryKey}`;
  const hasSavedHistory = useMemo(() => memory.has(`scroll:${scrollKey}`), [memory, scrollKey]);
  useScrollEdges(historyRef, scrollKey, !isLoading);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstRenderRef = useRef(true);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismissOnEscape(menuOpen, closeMenu);
  useClickOutside(menuRef, closeMenu, menuOpen);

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
    firstRenderRef.current = true;
    setManualChannel(null);
    setAsking(false);
    resetAnswer();
    setEditingTitle(false);
    setMenuOpen(false);
  }, [currentScopeKey, resetAnswer]);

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
      if (!hasSavedHistory) bottomRef.current?.scrollIntoView();
      return;
    }
    const last = messages[messages.length - 1];
    if (last?.direction === 'OUTGOING') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, messages, hasSavedHistory]);

  useEffect(() => {
    if (assistantMode && !ask.isIdle) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [assistantMode, ask.isIdle, ask.status]);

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
  // Бейдж провайдера на пузырях — только в объединённой переписке
  const providerByChatId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of scopeChats) map[c.id] = c.provider;
    return map;
  }, [scopeChats]);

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
      { onSuccess: () => setDraft((current) => current.trim() === text ? '' : current) },
    );
  }

  function handleAsk(): void {
    const text = question.trim();
    if (!scope || text.length < 2 || ask.isPending) return;
    ask.mutate({
      question: text,
      chatId: scope.kind === 'chat' ? scope.id : undefined,
      contactId: scope.kind === 'contact' ? scope.id : undefined,
    });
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
    <div className="flex min-h-0 flex-1 justify-center px-4 workspace-reading pt-20 sm:px-8">
      <section className="flex min-h-0 w-full max-w-[720px] flex-col">
        {/* Шапка переписки: название, провайдеры, меню объединённого чата */}
        <header className="flex items-center gap-2 px-1 pb-2 text-fg">
          {isContact ? (
            editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={submitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitTitle();
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingTitle(false);
                  }
                }}
                maxLength={200}
                placeholder="Название переписки"
                className="field min-w-0 flex-1 rounded-xl px-3 py-1 font-semibold"
              />
            ) : (
              <button
                onClick={startRename}
                title="Переименовать"
                className="min-w-0 truncate rounded-lg font-semibold text-fg transition hover:text-accent"
              >
                {title}
              </button>
            )
          ) : (
            <h2 className="min-w-0 truncate font-semibold text-fg">
              {title}
            </h2>
          )}
          {assistantEnabled && scope && (
            <button
              type="button"
              aria-pressed={assistantMode}
              onClick={() => setAsking((current) => !current)}
              className={`ml-auto shrink-0 rounded-full px-3 py-1.5 text-xs text-fg ${assistantMode ? 'bg-seg-active' : 'hover:bg-ghost-hover'}`}
            >
              Спросить ИИ
            </button>
          )}
          {isContact && (
            <div ref={menuRef} className="relative shrink-0">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                title="Управление объединённым чатом"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="glass-tool"
                data-panel-trigger
              >
                <Icon name="more" />
              </button>
              {menuOpen && (
                <FloatingPanel title="Управление чатом" onClose={closeMenu}
                  className="absolute right-0 top-full z-20 mt-3">
                  <button onClick={startRename} className={MENU_ITEM_CLASS}>
                    ✎ Переименовать
                  </button>
                  <div className={MENU_SECTION_CLASS}>Исключить канал</div>
                  {scopeChats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => excludeChat(c.id)}
                      disabled={removeChat.isPending}
                      className={`${MENU_ITEM_CLASS} justify-between`}
                    >
                      <span className="truncate">
                        <span className="text-fg-muted">
                          {PROVIDER_LABELS[c.provider] ?? c.provider} ·
                        </span>{' '}
                        {c.title}
                      </span>
                      <span className="shrink-0 text-fg-muted">✕</span>
                    </button>
                  ))}
                  <div className="mt-1 border-t border-divider pt-1">
                    <button
                      onClick={splitContact}
                      disabled={deleteContact.isPending}
                      className={`${MENU_ITEM_CLASS} text-danger-fg`}
                    >
                      ⤿ Разъединить чаты
                    </button>
                  </div>
                </FloatingPanel>
              )}
            </div>
          )}
        </header>

        {/* Лента сообщений */}
        <div ref={historyRef} className={`scroll-edges min-h-0 flex-1 overflow-y-auto px-1 py-4 ${isContact && !assistantMode ? 'mb-7' : ''}`}>
          <div>
          {hasNextPage && (
            <div className="mb-3 flex justify-center">
              <button
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage}
                className="rounded-full px-4 py-1.5 text-xs text-fg hover:bg-ghost-hover disabled:opacity-50"
              >
                {isFetchingNextPage
                  ? 'Загружаем…'
                  : 'Загрузить ещё предыдущие'}
              </button>
            </div>
          )}
          {isLoading ? (
            <div className="flex h-full items-center justify-center text-sm text-fg-muted">
              Загрузка сообщений…
            </div>
          ) : (
            <MessageThread
              messages={messages}
              providerByChatId={isContact ? providerByChatId : undefined}
            />
          )}
          {assistantMode && !ask.isIdle && (
            <section aria-label="Ответ ассистента" className="mt-4 border-t border-divider px-3 py-4 text-sm leading-relaxed text-fg">
              <AssistantResponse pending={ask.isPending} error={ask.error} data={ask.data} />
            </section>
          )}
          <div ref={bottomRef} />
          </div>
        </div>

        <div className="relative z-10 shrink-0 pt-4">
          <UniversalInput
            placement="conversation"
            value={assistantMode ? question : draft}
            onChange={assistantMode ? setQuestion : setDraft}
            onSubmit={assistantMode ? handleAsk : handleSend}
            placeholder={assistantMode ? 'Задайте вопрос по переписке…' : 'Написать сообщение…'}
            submitLabel={assistantMode ? 'Отправить вопрос' : 'Отправить'}
            maxLength={assistantMode ? 500 : 20_000}
            disabled={assistantMode
              ? ask.isPending || question.trim().length < 2
              : send.isPending || !draft.trim() || (isContact && !replyChatId)}
            tools={isContact && !assistantMode && (
              <div className="absolute bottom-full left-0 mb-2">
                <CleanGlass radius={16}>
                  <select
                    value={replyChatId ?? ''}
                    onChange={(event) => setManualChannel(event.target.value)}
                    aria-label="Канал для ответа"
                    className="max-w-[min(74vw,300px)] rounded-2xl bg-transparent px-3 py-1.5 text-xs text-fg"
                  >
                    {scopeChats.map((chat) => {
                      const sendable = connectedProviders.has(chat.provider);
                      return (
                        <option key={chat.id} value={chat.id} disabled={!sendable}>
                          {PROVIDER_LABELS[chat.provider] ?? chat.provider} · {chat.title}
                          {sendable ? '' : ' — аккаунт отключён'}
                        </option>
                      );
                    })}
                  </select>
                </CleanGlass>
              </div>
            )}
          />
          {!assistantMode && send.isError && (
            <p className="mt-2 text-center text-xs text-danger-fg" role="status">
              {apiErrorMessage(send.error, 'Не удалось отправить. Попробуйте ещё раз.')}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
