import type { QueryClient } from '@tanstack/react-query';
import type { ChatDto, MessageDto } from '@chatagg/shared';
import { io, type Socket } from 'socket.io-client';
import { appendMessageToCache } from '../hooks/useChats';

let socket: Socket | null = null;

/**
 * WebSocket-клиент: real-time события от сервера.
 * message:new — аппендим сообщение в кэш ленты (с защитой от дублей):
 *   в ленту самого чата и, если чат входит в объединённый чат, — в его ленту тоже.
 * chat:updated — обновляем список чатов.
 */
export function initSocket(queryClient: QueryClient): Socket {
  if (socket) return socket;

  socket = io({ withCredentials: true });

  socket.on(
    'message:new',
    (payload: { chatId: string; message: MessageDto }) => {
      appendMessageToCache(
        queryClient,
        { kind: 'chat', id: payload.chatId },
        payload.message,
      );
      const chats = queryClient.getQueryData<ChatDto[]>(['chats']);
      const contactId = chats?.find((c) => c.id === payload.chatId)?.contactId;
      if (contactId) {
        appendMessageToCache(
          queryClient,
          { kind: 'contact', id: contactId },
          payload.message,
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  );

  socket.on('chat:updated', () => {
    void queryClient.invalidateQueries({ queryKey: ['chats'] });
  });

  return socket;
}

