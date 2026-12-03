import {
  useMemo,
  useRef,
  useState,
} from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BackButton } from '../components/TopBar';
import { FloatingPanel } from '../components/FloatingPanel';
import { Icon } from '../components/Icon';
import { AssistantResponse } from '../components/AssistantResponse';
import { ChatList, ChatRowView } from '../components/ChatList';
import { CleanGlass } from '../components/CleanGlass';
import { ProviderIcon } from '../components/ProviderIcon';
import { UniversalInput } from '../components/UniversalInput';
import { Snippet } from '../components/Snippet';
import { requestAssistant, useAssistantEnabled, type AssistantAnswer } from '../hooks/useAssistant';
import { buildChatRows, useChats, useSearch } from '../hooks/useChats';
import { apiErrorMessage } from '../lib/api';
import { useScrollEdges } from '../hooks/useScrollEdges';
import { useDismissOnEscape, useWorkspaceState } from '../lib/workspaceNavigation';
import { formatMessageTime } from '../lib/format';

type SearchMode = 'all' | 'messages' | 'chats' | 'assistant';
type DrawerKind = 'chats' | 'history' | null;

const MODES: { id: SearchMode; label: string }[] = [
  { id: 'all', label: 'Везде' },
  { id: 'messages', label: 'Сообщения' },
  { id: 'chats', label: 'Чаты' },
  { id: 'assistant', label: 'Спросить ИИ' },
];
const MIN_QUERY = 2;
const HISTORY_KEY = 'chatagg:search-history';
const HISTORY_LIMIT = 10;

/** Кнопка-иконка внизу слева (светлое стекло). */
const ICON_BTN =
  'glass-tool';

function readHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed
          .filter((x): x is string => typeof x === 'string')
          .slice(0, HISTORY_LIMIT)
      : [];
  } catch {
    return [];
  }
}

function writeHistory(list: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // приватный режим браузера — не критично
  }
}

export function HomePage() {
  const location = useLocation();
  return <HomeWorkspace key={location.key} />;
}

function HomeWorkspace() {
  const { key, search: locationSearch, state } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = new URLSearchParams(locationSearch);
  const query = params.get('q') ?? '';
  const answerId = params.get('answer');
  const storedMode = MODES.find(({ id }) => id === params.get('mode'))?.id ?? 'all';
  const { data: chats } = useChats();
  const [selectedMode, setMode] = useWorkspaceState<SearchMode>(`${key}:mode`, storedMode);
  const [value, setValue] = useWorkspaceState(`${key}:query`, query);
  const [question, setQuestion] = useWorkspaceState(`${key}:question`, (state?.question as string | undefined) ?? '');
  const [scope, setScope] = useWorkspaceState(`${key}:scope`, (state?.scope as string | undefined) ?? '');
  const [answerVisible, setAnswerVisible] = useWorkspaceState(`${key}:answer-visible`, true);
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [history, setHistory] = useState<string[]>(readHistory);
  const [interacting, setInteracting] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  const assistantEnabled = useAssistantEnabled();
  const mode = !assistantEnabled && selectedMode === 'assistant' ? 'all' : selectedMode;
  const assistantMode = mode === 'assistant';
  const ask = useQuery<AssistantAnswer>({
    queryKey: ['workspace-answer', answerId],
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  const search = useSearch(mode === 'chats' || assistantMode ? '' : query);
  const draft = assistantMode ? question : value;
  const submitted = assistantMode ? Boolean(answerId && answerVisible && (ask.isFetching || ask.data || ask.isError)) : Boolean(query);
  const asking = Boolean(answerId && ask.isFetching);
  useScrollEdges(resultsRef, key, assistantMode ? !asking : !search.isLoading);
  const showTools = interacting || mode !== 'all';
  const rows = useMemo(() => buildChatRows(chats), [chats]);
  // Чаты фильтруются по названию на клиенте
  const chatMatches = useMemo(() => {
    if (!query || mode === 'messages' || mode === 'assistant') return [];
    const q = query.toLowerCase();
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.chats.some((c) => c.title.toLowerCase().includes(q)),
    );
  }, [rows, query, mode]);

  useDismissOnEscape(Boolean(drawer), () => setDrawer(null));

  function runSearch(raw: string, searchMode = mode): void {
    const q = raw.trim();
    if (q.length < MIN_QUERY) return;
    if (q === query && searchMode === mode && !answerId) {
      if (searchMode !== 'chats') void search.refetch();
      resultsRef.current?.scrollTo({ top: 0 });
    } else {
      const next = new URLSearchParams({ q, mode: searchMode });
      void navigate({ pathname: '/', search: next.toString() });
    }
    setDrawer(null);
    setHistory((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, HISTORY_LIMIT);
      writeHistory(next);
      return next;
    });
    resultsRef.current?.scrollTo({ top: 0 });
  }

  function submit(): void {
    if (!assistantMode) {
      runSearch(value);
      return;
    }
    const text = question.trim();
    if (text.length < MIN_QUERY || asking) return;
    const [kind, id] = scope.split(':');
    const requestId = crypto.randomUUID();
    const next = new URLSearchParams({ answer: requestId, mode: 'assistant' });
    void queryClient.fetchQuery({
      queryKey: ['workspace-answer', requestId],
      retry: false,
      gcTime: Infinity,
      queryFn: () => requestAssistant({
        question: text,
        chatId: kind === 'chat' ? id : undefined,
        contactId: kind === 'contact' ? id : undefined,
      }),
    }).catch(() => undefined);
    void navigate({ pathname: '/', search: next.toString() }, { state: { question: text, scope } });
  }

  function pickHistory(q: string): void {
    const searchMode = assistantMode ? 'all' : mode;
    setMode(searchMode);
    setValue(q);
    runSearch(q, searchMode);
  }

  function clearHistory(): void {
    setHistory([]);
    writeHistory([]);
  }

  const results = search.data;
  const pending = search.isLoading;
  const showChats = mode !== 'messages';
  const showMessages = mode !== 'chats';
  const searchFailed = showMessages && search.isError;
  const nothingFound =
    submitted && !pending && !searchFailed && chatMatches.length === 0 && (!showMessages || !results?.length);

  return (
    <div className={`relative flex min-h-0 flex-1 flex-col px-4 sm:px-8 ${submitted ? 'workspace-reading pt-20' : 'workspace-home-idle'}`}>
      <div
        role="region"
       
        ref={resultsRef}
        className={`scroll-edges mx-auto min-h-0 w-full max-w-[640px] flex-1 overflow-y-auto ${showTools ? (assistantMode ? 'mb-20 sm:mb-12' : 'mb-11') : ''}`}
        hidden={!submitted}
        aria-label={assistantMode ? 'Ответ ассистента' : 'Результаты поиска'}
        aria-hidden={!submitted}
      >
        {submitted && (
          <div className="px-1 pb-5 pt-2">
            {assistantMode ? (
              <CleanGlass as="section" radius={16} className="px-4 py-4 text-sm leading-relaxed text-fg sm:px-5">
                <AssistantResponse pending={asking} error={ask.error} data={ask.data} />
              </CleanGlass>
            ) : (
              <>
                {nothingFound ? (
                  <p className="py-6 text-sm text-fg-muted">Ничего не найдено</p>
                ) : (
                  <>
                    {showChats && chatMatches.length > 0 && (
                      <section className="mb-6">
                        <CleanGlass as="nav" radius={16} className="flex flex-col gap-0.5" aria-label="Найденные чаты">
                          {chatMatches.map((row) => (
                            <ChatRowView key={row.key} row={row} />
                          ))}
                        </CleanGlass>
                      </section>
                    )}
                    {showMessages && (
                      <section>
                        {pending ? (
                          <p className="py-3 text-sm text-fg-muted" role="status">Ищем…</p>
                        ) : searchFailed ? (
                          <p className="py-3 text-sm text-fg-muted" role="status">
                            {apiErrorMessage(search.error, 'Не удалось выполнить поиск.')}
                          </p>
                        ) : results?.length ? (
                          <ul className="space-y-2">
                            {results.map((r) => (
                              <CleanGlass as="li" radius={16} key={r.id}>
                                <Link
                                  to={
                                    r.contactId
                                      ? `/contact/${r.contactId}`
                                      : `/chat/${r.chatId}`
                                  }
                                  className="block rounded-2xl px-4 py-3 transition hover:bg-card-hover"
                                >
                                  <div className="mb-1 flex items-center gap-2 text-xs text-fg-muted">
                                    <span className="shrink-0"><ProviderIcon provider={r.chatProvider} /></span>
                                    <span className="truncate">{r.chatTitle}</span>
                                    <span className="ml-auto truncate">{r.senderName}</span>
                                    <span className="shrink-0">{formatMessageTime(r.sentAt)}</span>
                                  </div>
                                  <div className="line-clamp-2 text-sm leading-relaxed text-fg">
                                    {r.text ? (
                                      <Snippet text={r.text} query={query} />
                                    ) : (
                                      <span className="italic text-fg-muted">
                                        Нет текста
                                        {r.attachments.length ? ' (вложения)' : ''}
                                      </span>
                                    )}
                                  </div>
                                </Link>
                              </CleanGlass>
                            ))}
                          </ul>
                        ) : null}
                      </section>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <nav aria-label="Рабочая область" className="workspace-nav safe-top pointer-events-none absolute z-30 flex justify-between">
        <div className="pointer-events-auto flex gap-2">
          <BackButton />
          <CleanGlass radius={21}>
            <button
              type="button"
              title="Чаты"
              aria-label="Чаты"
              aria-expanded={drawer === 'chats'}
              data-panel-trigger
              onClick={() => setDrawer((d) => (d === 'chats' ? null : 'chats'))}
              className={ICON_BTN}
            >
              <Icon name="chats" />
            </button>
          </CleanGlass>
          <CleanGlass radius={21}>
            <button
              type="button"
              title="История поиска"
              aria-label="История поиска"
              aria-expanded={drawer === 'history'}
              data-panel-trigger
              onClick={() =>
                setDrawer((d) => (d === 'history' ? null : 'history'))
              }
              className={ICON_BTN}
            >
              <Icon name="history" />
            </button>
          </CleanGlass>
        </div>
        <CleanGlass radius={21} className="pointer-events-auto">
          <Link
            to="/settings"
            title="Настройки"
            aria-label="Настройки"
            className={ICON_BTN}
          >
            <Icon name="settings" />
          </Link>
        </CleanGlass>
      </nav>

      <div
        className="relative shrink-0"
        onFocus={() => setInteracting(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false);
        }}
      >
        <UniversalInput
          placement="home"
          value={draft}
          onChange={assistantMode ? setQuestion : setValue}
          onSubmit={submit}
          placeholder={assistantMode ? 'Задайте вопрос по переписке…' : 'Найти что угодно…'}
          submitLabel={assistantMode ? 'Отправить вопрос' : 'Искать'}
          disabled={draft.trim().length < MIN_QUERY || (assistantMode && asking)}
          maxLength={assistantMode ? 500 : undefined}
          tools={showTools && (
            <div className="absolute inset-x-0 bottom-full z-10 mb-2 flex flex-wrap items-end justify-center gap-2 text-xs text-fg">
              <CleanGlass radius={16} className="flex max-w-full flex-wrap justify-center gap-0.5 p-1">
                {MODES.filter((item) => item.id !== 'assistant' || assistantEnabled).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={mode === item.id}
                    onClick={() => {
                      setMode(item.id);
                      resultsRef.current?.scrollTo({ top: 0 });
                    }}
                    className={`rounded-xl px-2.5 py-1.5 ${mode === item.id ? 'bg-seg-active' : 'hover:bg-ghost-hover'}`}
                  >
                    {item.label}
                  </button>
                ))}
              </CleanGlass>
              {assistantMode && (
                <CleanGlass radius={15}>
                  <select
                    aria-label="Переписка"
                    className="max-w-[200px] rounded-[15px] bg-transparent px-2.5 py-2 text-fg"
                    value={scope}
                    disabled={asking}
                    onChange={(event) => {
                      setScope(event.target.value);
                      setAnswerVisible(false);
                    }}
                  >
                    <option value="">Все переписки</option>
                    {rows.map((row) => (
                      <option key={row.key} value={`${row.kind}:${row.id}`}>{row.title}</option>
                    ))}
                  </select>
                </CleanGlass>
              )}
            </div>
          )}
        />
      </div>

      {!submitted && rows.length > 0 && (
        <CleanGlass radius={23} className="mx-auto mt-7 w-full max-w-[640px]">
          <nav aria-label="Недавние переписки" className="workspace-recent overflow-y-auto px-2">
            {rows.slice(0, 4).map((row) => (
              <Link
                key={row.key}
                to={row.kind === 'contact' ? `/contact/${row.id}` : `/chat/${row.id}`}
                className="recent-row flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-fg"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex shrink-0 gap-1 text-fg-muted">
                    {[...new Set(row.chats.map((chat) => chat.provider))].map((provider) => (
                      <ProviderIcon key={provider} provider={provider} />
                    ))}
                  </span>
                  <span className="truncate">{row.title}</span>
                </span>
                {row.lastMessageAt && <span className="recent-time shrink-0 text-xs">{formatMessageTime(row.lastMessageAt)}</span>}
              </Link>
            ))}
          </nav>
        </CleanGlass>
      )}

      {drawer && (
        <FloatingPanel
          className="floating-panel-nav"
          title={drawer === 'chats' ? 'Чаты' : 'История поиска'}
          onClose={() => setDrawer(null)}
          action={drawer === 'history' && history.length > 0 && (
            <details className="relative">
              <summary className="floating-action cursor-pointer list-none" aria-label="Действия с историей">
                <Icon name="more" />
              </summary>
              <button type="button" onClick={(event) => {
                clearHistory();
                event.currentTarget.closest('details')?.removeAttribute('open');
              }} className="absolute right-0 z-10 mt-1 whitespace-nowrap rounded-xl bg-seg-active px-3 py-2 text-xs text-fg">
                Очистить историю
              </button>
            </details>
          )}
        >
          {drawer === 'chats' ? <ChatList /> : history.length === 0 ? (
            <p className="px-4 py-6 text-sm text-fg-muted">
              Вы ещё ничего не искали
            </p>
          ) : (
            <div className="flex flex-col p-2">
              {history.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => pickHistory(q)}
                  className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-sm text-fg transition hover:bg-card-hover hover:text-fg"
                >
                  <Icon name="history" />
                  <span className="truncate">{q}</span>
                </button>
              ))}
            </div>
          )}
        </FloatingPanel>
      )}
    </div>
  );
}
