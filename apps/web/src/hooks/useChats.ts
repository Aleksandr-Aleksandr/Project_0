import type { ChatDto, MessageDto } from '@chatagg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function useChats() {
  return useQuery({
    queryKey: ['chats'],
    queryFn: async () => (await api.get<ChatDto[]>('/chats')).data,
  });
}

export function useMessages(chatId: string | undefined) {
  return useQuery({
    queryKey: ['messages', chatId],
    enabled: Boolean(chatId),
    queryFn: async () =>
      (await api.get<MessageDto[]>(`/chats/${chatId}/messages?limit=50`)).data,
  });
}

export function useSendMessage(chatId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => {
      // Сообщение придёт через WebSocket (message:new) — не аппендим вручную
      await api.post(`/chats/${chatId}/messages`, { text });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}
