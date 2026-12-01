import type { QueryClient } from '@tanstack/react-query';
import type { MessageDto } from '@chatagg/shared';
import { io, type Socket } from 'socket.io-client';

interface InfiniteMessagesCache {
  pages: MessageDto[][];
  pageParams: (string | undefined)[];
}

let socket: Socket | null = null;

/**
 * WebSocket-клиент: real-time события от сервера.
 * message:new — аппендим сообщение в кэш ленты (с защитой от дублей),
 * chat:updated — обновляем список чатов.
 */
export function initSocket(queryClient: QueryClient): Socket {
  if (socket) return socket;
  socket = io({ withCredentials: true });

  socket.on(
    'message:new',
    (payload: { chatId: string; message: MessageDto }) => {
      queryClient.setQueryData<InfiniteMessagesCache>(
        ['messages', payload.chatId],
        (old) => {
          if (!old?.pages?.length) return old;
          const newest = old.pages[0] ?? [];
          if (newest.some((m) => m.id === payload.message.id)) return old;
          return {
            ...old,
            pages: [[...newest, payload.message], ...old.pages.slice(1)],
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  );

  socket.on('chat:updated', () => {
    void queryClient.invalidateQueries({ queryKey: ['chats'] });
  });

  return socket;
}
