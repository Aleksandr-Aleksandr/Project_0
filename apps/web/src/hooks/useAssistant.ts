import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export function useAssistantEnabled() {
  const { data } = useQuery({
    queryKey: ['search-capabilities'],
    queryFn: async () => (await api.get<{ assistant: boolean }>('/search/capabilities')).data,
    staleTime: 60_000,
  });
  return data?.assistant ?? false;
}

export interface AssistantAnswer {
  answer: string;
  sources: { number: number; id: string; chatTitle: string; sentAt: string }[];
}

export function requestAssistant(body: { question: string; chatId?: string; contactId?: string }) {
  return api.post<AssistantAnswer>('/search/ask', body, { timeout: 100_000 }).then(({ data }) => data);
}

export function useAskAssistant() {
  return useMutation({
    mutationFn: requestAssistant,
  });
}
