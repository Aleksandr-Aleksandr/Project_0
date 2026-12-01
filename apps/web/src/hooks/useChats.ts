import type { ChatDto, MessageDto } from '@chatagg/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '../lib/api';

export function useChats() {
  return useQuery({
    queryKey: ['chats'],
    queryFn: async () => (await api.get<ChatDto[]>('/chats')).data,
  });
}

export const MESSAGES_PAGE_SIZE = 50;

/** История сообщений страницами по 50 (кнопка «Загрузить ещё»). */
export function useMessages(chatId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['messages', chatId],
    enabled: Boolean(chatId),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const before = pageParam
        ? `&before=${encodeURIComponent(pageParam)}`
        : '';
      const res = await api.get<MessageDto[]>(
        `/chats/${chatId}/messages?limit=${MESSAGES_PAGE_SIZE}${before}`,
      );
      return res.data;
    },
    // следующая страница — если пришла полная, курсор = самое старое сообщение
    getNextPageParam: (lastPage) =>
      lastPage.length >= MESSAGES_PAGE_SIZE
        ? lastPage[0]?.sentAt
        : undefined,
  });
}

/** Плоский список страниц: старые → новые (для ленты). */
export function flattenMessagePages(
  pages: MessageDto[][] | undefined,
): MessageDto[] {
  if (!pages?.length) return [];
  return [...pages].reverse().flatMap((page) => page);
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

export interface SearchResult extends MessageDto {
  chatTitle: string;
  chatProvider: string;
}

export function useSearch(query: string) {
  return useQuery({
    queryKey: ['search', query],
    enabled: query.trim().length >= 2,
    queryFn: async () =>
      (await api.get<SearchResult[]>('/search', { params: { q: query } }))
        .data,
  });
}
