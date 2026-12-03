import { CleanGlass } from './CleanGlass';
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
      <div className="flex flex-1 items-center justify-center py-10 text-sm text-fg-muted">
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
    <div className={`flex ${isIncoming ? 'justify-start' : 'justify-end'}`}>
      <CleanGlass
        radius={22}
        className="max-w-[78%] px-4 py-2.5 text-fg sm:max-w-[75%]"
      >
        <div className="mb-1 flex items-baseline gap-2 text-xs text-fg-muted">
          {provider && (
            <span
              className="pill shrink-0"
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
                  className="btn-ghost rounded-xl px-2.5 py-1 text-xs transition"
                >
                  📎 {a.fileName}
                </a>
              ) : (
                <span
                  key={a.id}
                  title={`${a.mimeType} • ${(a.size / 1024).toFixed(0)} КБ — файл недоступен (получен до включения скачивания)`}
                  className="cursor-not-allowed rounded-xl border border-divider bg-ghost px-2.5 py-1 text-xs text-fg-muted opacity-70"
                >
                  📎 {a.fileName}
                </span>
              ),
            )}
          </div>
        )}
      </CleanGlass>
    </div>
  );
}
