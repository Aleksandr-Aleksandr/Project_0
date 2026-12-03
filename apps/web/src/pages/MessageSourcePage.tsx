import { CleanGlass } from '../components/CleanGlass';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { MessageThread } from '../components/MessageThread';
import type { SearchResult } from '../hooks/useChats';
import { api, apiErrorMessage } from '../lib/api';

export function MessageSourcePage() {
  const { messageId } = useParams();
  const source = useQuery({
    queryKey: ['message-source', messageId],
    enabled: Boolean(messageId),
    queryFn: async () => (await api.get<SearchResult>(`/search/source/${messageId}`)).data,
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-20 sm:px-6">
      <CleanGlass as="section" className="mx-auto max-w-3xl space-y-4 rounded-3xl p-4 text-fg sm:p-6">
        {source.isPending && <p>Загрузка сообщения…</p>}
        {source.isError && <p>{apiErrorMessage(source.error, 'Не удалось загрузить сообщение.')}</p>}
        {source.data && (
          <>
            <h1 className="break-words text-xl font-semibold">{source.data.chatTitle}</h1>
            <MessageThread messages={[source.data]} />
            <Link
              className="btn-ghost inline-flex"
              to={source.data.contactId ? `/contact/${source.data.contactId}` : `/chat/${source.data.chatId}`}
            >
              Открыть переписку
            </Link>
          </>
        )}
      </CleanGlass>
    </div>
  );
}
