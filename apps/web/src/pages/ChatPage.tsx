import type { ChatDto } from '@chatagg/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useParams } from 'react-router-dom';
import { MessageThread } from '../components/MessageThread';
import {
  flattenMessagePages,
  useChats,
  useMessages,
  useSendMessage,
} from '../hooks/useChats';
import { api } from '../lib/api';
import { PROVIDER_LABELS } from '../lib/format';

export function ChatPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const { data: chats } = useChats();
  const chat = chats?.find((c) => c.id === chatId);
  const {
    data: messagesData,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useMessages(chatId);
  const messages = flattenMessagePages(messagesData?.pages);
  const send = useSendMessage(chatId);
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const firstRenderRef = useRef(true);

  // Пометить чат прочитанным при открытии
  useEffect(() => {
    if (!chatId) return;
    api
      .post(`/chats/${chatId}/read`)
      .then(() => {
        queryClient.setQueryData<ChatDto[]>(['chats'], (old) =>
          old?.map((c) =>
            c.id === chatId ? { ...c, unreadCount: 0 } : c,
          ),
        );
      })
      .catch(() => undefined);
  }, [chatId, queryClient]);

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

  function handleSend(): void {
    const text = draft.trim();
    if (!text || send.isPending) return;
    send.mutate(text, { onSuccess: () => setDraft('') });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-slate-800 px-6 py-3">
        <span className="rounded bg-slate-800 px-2 py-0.5 text-xs uppercase text-slate-400">
          {PROVIDER_LABELS[chat?.provider ?? ''] ?? chat?.provider}
        </span>
        <h2 className="truncate font-semibold">
          {chat?.title ?? 'Загрузка…'}
        </h2>
        {chat?.provider === 'DISCORD' && (
          <span className="ml-auto text-xs text-slate-500">
            Ответ отправится от имени бота ChatAgg
          </span>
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
          <MessageThread messages={messages} />
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-800 px-6 py-3">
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
            disabled={send.isPending || !draft.trim()}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
          >
            {send.isPending ? '…' : 'Отправить'}
          </button>
        </div>
        {send.isError && (
          <div className="mt-2 text-xs text-red-400">
            Не удалось отправить. Попробуйте ещё раз.
          </div>
        )}
      </div>
    </div>
  );
}
