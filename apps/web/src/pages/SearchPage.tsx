import type { SearchResult } from '../hooks/useChats';
import { useSearch } from '../hooks/useChats';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { PROVIDER_LABELS, formatMessageTime } from '../lib/format';

/** Вырезка текста вокруг первого вхождения запроса + подсветка. */
function Snippet({ text, query }: { text: string; query: string }) {
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) {
    return <span>{text.slice(0, 160)}</span>;
  }
  const start = Math.max(0, idx - 60);
  const end = Math.min(text.length, idx + query.length + 60);
  return (
    <span>
      {start > 0 && '…'}
      {text.slice(start, idx)}
      <mark className="rounded-sm bg-sky-700/60 px-0.5 text-slate-100">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length, end)}
      {end < text.length && '…'}
    </span>
  );
}

export function SearchPage() {
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') ?? '';
  const { data: results, isLoading, isFetching } = useSearch(query);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-slate-800 px-6 py-3">
        <h2 className="font-semibold">Поиск</h2>
        <p className="text-xs text-slate-500">
          {query
            ? `По запросу «${query}»${results ? ` — найдено: ${results.length}` : ''}`
            : 'Введите минимум 2 символа в строке слева'}
        </p>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {!query.trim() ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500" />
        ) : isLoading || isFetching ? (
          <div className="text-sm text-slate-500">Ищем…</div>
        ) : !results?.length ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Ничего не найдено
          </div>
        ) : (
          <ul className="space-y-2">
            {results.map((r: SearchResult) => (
              <li key={r.id}>
                <RouterLink
                  to={r.contactId ? `/contact/${r.contactId}` : `/chat/${r.chatId}`}
                  className="block rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 transition hover:border-slate-600"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs text-slate-400">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 uppercase">
                      {PROVIDER_LABELS[r.chatProvider] ?? r.chatProvider}
                    </span>
                    <span className="truncate">{r.chatTitle}</span>
                    <span className="ml-auto shrink-0">
                      {r.senderName} · {formatMessageTime(r.sentAt)}
                    </span>
                  </div>
                  <div className="text-sm leading-relaxed text-slate-200">
                    {r.text ? (
                      <Snippet text={r.text} query={query} />
                    ) : (
                      <span className="italic text-slate-500">
                        Нет текста{r.attachments.length ? ' (вложения)' : ''}
                      </span>
                    )}
                  </div>
                </RouterLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
