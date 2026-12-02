import type { MessageDto } from '@chatagg/shared';
import { formatMessageTime, PROVIDER_LABELS } from '../lib/format';

export function MessageThread({
  messages,
  /** Провайдер по chatId — бейдж на пузыре (для объединённых чатов) */
  providerByChatId,
}: {
  messages: MessageDto[] | undefined;
  providerByChatId?: Record<string, string>;
}) {
  if (!messages?.length) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
        В этом чате пока нет сообщений
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {messages.map((message) => (
        <MessageBubble
          key={message.id}
          message={message}
          provider={providerByChatId?.[message.chatId]}
        />
      ))}
    </div>
  );
}

function MessageBubble({
  message,
  provider,
}: {
  message: MessageDto;
  provider?: string;
}) {
  const isIncoming = message.direction === 'INCOMING';
  return (
    <div
      className={`flex ${isIncoming ? 'justify-start' : 'justify-end'}`}
    >
      <div
        className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
          isIncoming
            ? 'bg-slate-800 text-slate-100'
            : 'bg-sky-600 text-white'
        }`}
      >
        <div
          className={`mb-1 flex items-baseline gap-2 text-xs ${
            isIncoming ? 'text-slate-400' : 'text-sky-200'
          }`}
        >
          {provider && (
            <span
              className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-medium uppercase ${
                isIncoming
                  ? 'bg-slate-700 text-slate-300'
                  : 'bg-sky-700 text-sky-100'
              }`}
              title={PROVIDER_LABELS[provider] ?? provider}
            >
              {PROVIDER_LABELS[provider] ?? provider}
            </span>
          )}
          <span className="font-medium">
            {isIncoming ? message.senderName : 'Вы'}
          </span>
          <span>{formatMessageTime(message.sentAt)}</span>
        </div>
        <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
          {message.text ?? (
            <span className="italic opacity-60">Нет текста</span>
          )}
        </div>
        {message.attachments.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.attachments.map((a) =>
              a.downloadable ? (
                <a
                  key={a.id}
                  href={`/api/attachments/${a.id}`}
                  download={a.fileName}
                  title={`Скачать (${(a.size / 1024).toFixed(0)} КБ)`}
                  className="rounded-md border border-sky-800 bg-sky-950/40 px-2 py-1 text-xs text-sky-300 transition hover:border-sky-600 hover:bg-sky-900/50"
                >
                  📎 {a.fileName}
                </a>
              ) : (
                <span
                  key={a.id}
                  title={`${a.mimeType} • ${(a.size / 1024).toFixed(0)} КБ — файл недоступен (получен до включения скачивания)`}
                  className="cursor-not-allowed rounded-md border border-slate-600/60 bg-slate-900/40 px-2 py-1 text-xs text-slate-400 opacity-60"
                >
                  📎 {a.fileName}
                </span>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
