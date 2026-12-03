import { Icon } from '../components/Icon';
import { useScrollEdges } from '../hooks/useScrollEdges';
import { CleanGlass } from '../components/CleanGlass';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link as RouterLink, useLocation, useSearchParams } from 'react-router-dom';
import { Snippet } from '../components/Snippet';
import { useSearch, type SearchResult } from '../hooks/useChats';
import { PROVIDER_LABELS, formatMessageTime } from '../lib/format';

const MIN_QUERY = 2;

/** Страница результатов поиска по сообщениям (полный список). */
export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = (searchParams.get('q') ?? '').trim();
  const [draft, setDraft] = useState(query);
  const { data: results, isLoading, isFetching, refetch } = useSearch(query);

  // Если q в адресе изменился (назад/вперёд) — обновляем поле
  useEffect(() => {
    setDraft(query);
  }, [query]);

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    const q = draft.trim();
    if (q.length < MIN_QUERY) return;
    if (q === query) void refetch();
    else setSearchParams({ q });
  }

  const busy = isLoading || (isFetching && !results);
  const resultsRef = useRef<HTMLDivElement>(null);
  const { key } = useLocation();
  useScrollEdges(resultsRef, key, !busy);

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center px-4 pb-6 pt-20 sm:px-6">
      <div className="w-full max-w-2xl">
        <CleanGlass as="form" radius={26}
          onSubmit={onSubmit}
          className="glass-input flex items-center gap-2 rounded-full p-1.5 pl-4"
        >
          <span className="text-fg-muted"><Icon name="search" /></span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Поиск по сообщениям…"
            autoComplete="off"
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted"
          />
          <button
            type="submit"
            disabled={draft.trim().length < MIN_QUERY}
            className="btn-primary shrink-0 rounded-full px-4 py-1.5 text-xs font-medium"
          >
            Найти
          </button>
        </CleanGlass>
        <p className="mt-3 px-2 text-xs text-fg-muted">
          {query ? (
            <>
              По запросу «<span className="text-fg">{query}</span>»
              {results ? ` — найдено: ${results.length}` : ''}
            </>
          ) : (
            'Введите минимум 2 символа'
          )}
        </p>
      </div>

      <div ref={resultsRef} className="scroll-edges mt-4 w-full max-w-2xl min-h-0 flex-1 overflow-y-auto">
        {!query ? (
          <div className="flex h-full items-center justify-center text-sm text-fg-muted" />
        ) : busy ? (
          <div className="px-2 text-sm text-fg-muted">Ищем…</div>
        ) : !results?.length ? (
          <div className="flex h-full items-center justify-center py-10 text-center text-sm text-fg-muted">
            Ничего не найдено
          </div>
        ) : (
          <ul className="space-y-2">
            {results.map((r: SearchResult) => (
              <CleanGlass as="li" radius={16} key={r.id}>
                <RouterLink
                  to={r.contactId ? `/contact/${r.contactId}` : `/chat/${r.chatId}`}
                  className="block rounded-2xl px-4 py-3 transition hover:bg-ghost-hover"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs text-fg-muted">
                    <span className="pill">
                      {PROVIDER_LABELS[r.chatProvider] ?? r.chatProvider}
                    </span>
                    <span className="truncate">{r.chatTitle}</span>
                    <span className="ml-auto shrink-0">
                      {r.senderName} · {formatMessageTime(r.sentAt)}
                    </span>
                  </div>
                  <div className="text-sm leading-relaxed text-fg">
                    {r.text ? (
                      <Snippet text={r.text} query={query} />
                    ) : (
                      <span className="italic text-fg-muted">
                        Нет текста{r.attachments.length ? ' (вложения)' : ''}
                      </span>
                    )}
                  </div>
                </RouterLink>
              </CleanGlass>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
