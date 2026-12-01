import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export interface DiscordGuildStatus {
  accountId: string;
  username: string;
  botReady: boolean;
  connected: Array<{ id: string; name: string }>;
  missing: Array<{ id: string; name: string; inviteUrl: string }>;
}

/** Кнопка «Подключить Discord»: получаем OAuth-ссылку и уходим на неё. */
export function useDiscordConnect() {
  return useMutation({
    mutationFn: async () => {
      const res = await api.get<{ url: string }>('/accounts/discord/auth-url');
      return res.data.url;
    },
    onSuccess: (url: string) => {
      window.location.href = url;
    },
  });
}

export function useDiscordGuilds(accountId: string | undefined) {
  return useQuery({
    queryKey: ['discord-guilds', accountId],
    enabled: Boolean(accountId),
    queryFn: async () =>
      (await api.get<DiscordGuildStatus>(`/accounts/discord/${accountId}/guilds`))
        .data,
  });
}

export function useDiscordRefresh(accountId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.post(`/accounts/discord/${accountId}/refresh`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['discord-guilds', accountId],
      });
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
    },
  });
}
