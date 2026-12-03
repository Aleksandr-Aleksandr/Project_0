import { Link } from 'react-router-dom';
import type { AssistantAnswer } from '../hooks/useAssistant';
import { apiErrorMessage } from '../lib/api';
import { formatMessageTime } from '../lib/format';

export function AssistantResponse({ pending, error, data }: {
  pending: boolean;
  error: Error | null;
  data?: AssistantAnswer;
}) {
  return (
    <div aria-live="polite">
      {pending && <p>Ищем сообщения и готовим ответ…</p>}
      {error && <p>{apiErrorMessage(error, 'Не удалось получить ответ.')}</p>}
      {data && (
        <>
          <p className="whitespace-pre-wrap break-words">{data.answer}</p>
          {data.sources.length > 0 && (
            <ul className="mt-4 space-y-2 text-sm">
              {data.sources.map((source) => (
                <li key={source.id}>
                  <Link
                    className="break-words underline underline-offset-2"
                    to={`/message/${source.id}`}
                  >
                    [{source.number}] {source.chatTitle} · {formatMessageTime(source.sentAt)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
