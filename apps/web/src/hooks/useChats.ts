import type { ChatDto, ContactDto, MessageDto } from '@chatagg/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '../lib/api';

export function useChats() {
  return useQuery({
    queryKey: ['chats'],
    queryFn: async () => (await api.get<ChatDto[]>('/chats')).data,
  });
}

/** Строка списка чатов: обычный чат либо объединённый («контакт»). */
export interface ChatRow {
  key: string;
  kind: 'chat' | 'contact';
  id: string;
  title: string;
  lastMessageAt: string | null;
  unreadCount: number;
  /** Чаты строки: один — для обычного чата, все каналы — для контакта */
  chats: ChatDto[];
  contactId: string | null;
}

/** ISO-строки одного формата сравниваются лексикографически. */
function compareIsoDesc(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (!a) return 1; // без сообщений — в конец
  if (!b) return -1;
  return a < b ? 1 : -1;
}

/**
 * Группирует плоский список чатов в строки списка: чаты одного контакта
 * схлопываются в одну строку с суммарным числом непрочитанных.
 */
export function buildChatRows(chats: ChatDto[] | undefined): ChatRow[] {
  if (!chats?.length) return [];
  const contacts = new Map<string, ChatRow>();
  const rows: ChatRow[] = [];
  for (const chat of chats) {
    if (chat.contactId) {
      let row = contacts.get(chat.contactId);
      if (!row) {
        row = {
          key: `contact:${chat.contactId}`,
          kind: 'contact',
          id: chat.contactId,
          title: chat.contactTitle ?? chat.title,
          lastMessageAt: null,
          unreadCount: 0,
          chats: [],
          contactId: chat.contactId,
        };
        contacts.set(chat.contactId, row);
        rows.push(row);
      }
      row.chats.push(chat);
      row.unreadCount += chat.unreadCount;
      if (compareIsoDesc(row.lastMessageAt, chat.lastMessageAt) > 0) {
        row.lastMessageAt = chat.lastMessageAt;
      }
    } else {
      rows.push({
        key: `chat:${chat.id}`,
        kind: 'chat',
        id: chat.id,
        title: chat.title,
        lastMessageAt: chat.lastMessageAt,
        unreadCount: chat.unreadCount,
        chats: [chat],
        contactId: null,
      });
    }
  }
  for (const row of rows) {
    row.chats.sort((a, b) => compareIsoDesc(a.lastMessageAt, b.lastMessageAt));
  }
  rows.sort((a, b) => compareIsoDesc(a.lastMessageAt, b.lastMessageAt));
  return rows;
}

/** Лента сообщений: либо один чат, либо объединённый (все его каналы). */
export type MessageScope =
  | { kind: 'chat'; id: string }
  | { kind: 'contact'; id: string };

/** Стабильный строковый ключ scope — для зависимостей эффектов. */
export function scopeKey(scope: MessageScope | undefined): string | null {
  return scope ? `${scope.kind}:${scope.id}` : null;
}

function messagesQueryKey(scope: MessageScope) {
  return ['messages', scope.kind, scope.id] as const;
}

export const MESSAGES_PAGE_SIZE = 50;

/** История сообщений страницами по 50 (кнопка «Загрузить ещё»). */
export function useMessages(scope: MessageScope | undefined) {
  return useInfiniteQuery({
    queryKey: scope
      ? messagesQueryKey(scope)
      : (['messages', 'none'] as const),
    enabled: Boolean(scope),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const before = pageParam
        ? `&before=${encodeURIComponent(pageParam)}`
        : '';
      const base =
        scope?.kind === 'contact'
          ? `/contacts/${scope.id}/messages`
          : `/chats/${scope?.id}/messages`;
      const res = await api.get<MessageDto[]>(
        `${base}?limit=${MESSAGES_PAGE_SIZE}${before}`,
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

interface InfiniteMessagesCache {
  pages: MessageDto[][];
  pageParams: (string | undefined)[];
}

/** Добавить сообщение в конец кэша ленты (с защитой от дублей). */
export function appendMessageToCache(
  queryClient: QueryClient,
  scope: MessageScope,
  message: MessageDto,
): void {
  queryClient.setQueryData<InfiniteMessagesCache>(
    messagesQueryKey(scope),
    (old) => {
      if (!old?.pages?.length) return old;
      const newest = old.pages[0] ?? [];
      if (newest.some((m) => m.id === message.id)) return old;
      return {
        ...old,
        pages: [[...newest, message], ...old.pages.slice(1)],
      };
    },
  );
}

export interface SendMessagePayload {
  text: string;
  /** Для объединённого чата — по какому каналу (чату) отвечать */
  chatId?: string;
}

export function useSendMessage(scope: MessageScope | undefined) {
  return useMutation({
    mutationFn: async (payload: SendMessagePayload) => {
      // Сообщение придёт через WebSocket (message:new) — не аппендим вручную
      if (scope?.kind === 'contact') {
        await api.post(`/contacts/${scope.id}/messages`, {
          text: payload.text,
          chatId: payload.chatId,
        });
      } else {
        await api.post(`/chats/${scope?.id}/messages`, { text: payload.text });
      }
    },
  });
}

// ------------------------------------------------------------------ контакты

export function useCreateContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { chatIds: string[]; title?: string }) =>
      (await api.post<ContactDto>('/contacts', payload)).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

export function useRemoveChatFromContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { contactId: string; chatId: string }) => {
      await api.delete(`/contacts/${payload.contactId}/chats/${payload.chatId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

export function useRenameContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { contactId: string; title: string }) => {
      await api.patch(`/contacts/${payload.contactId}`, {
        title: payload.title,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

export function useDeleteContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (contactId: string) => {
      await api.delete(`/contacts/${contactId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

/**
 * Объединение выбранных строк списка:
 * - 2+ обычных чатов → новый контакт;
 * - 1 контакт + 1+ обычных чатов → чаты добавляются в этот контакт.
 * Возвращает id контакта для перехода.
 */
export function useMergeRows() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rows: ChatRow[]): Promise<string> => {
      const contactRows = rows.filter((r) => r.kind === 'contact');
      const chatRows = rows.filter((r) => r.kind === 'chat');
      const chatIds = chatRows
        .map((r) => r.chats[0]?.id)
        .filter((id): id is string => Boolean(id));
      if (contactRows.length === 1 && chatIds.length >= 1) {
        const target = contactRows[0];
        if (!target) throw new Error('Не выбран объединённый чат');
        for (const chatId of chatIds) {
          await api.post(`/contacts/${target.id}/chats`, { chatId });
        }
        return target.id;
      }
      const created = await api.post<ContactDto>('/contacts', {
        chatIds: chatIds,
      });
      return created.data.id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

export interface SearchResult extends MessageDto {
  chatTitle: string;
  chatProvider: string;
  /** Чат входит в объединённый чат — ведём на общую переписку */
  contactId: string | null;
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
