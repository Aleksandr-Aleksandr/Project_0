import type { AccountDto } from '@chatagg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export interface ConnectEmailPayload {
  preset?: string;
  email: string;
  password: string;
  imap?: { host: string; port: number; secure: boolean };
  smtp?: { host: string; port: number; secure: boolean };
}

export function useAccounts() {
  return useQuery({
    queryKey: ['accounts'],
    queryFn: async () => (await api.get<AccountDto[]>('/accounts')).data,
    // Статус аккаунта меняется на сервере (сетевые сбои/восстановления) —
    // опрашиваем, чтобы UI не показывал устаревшую «Ошибку»
    refetchInterval: 15_000,
  });
}

export function useConnectEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ConnectEmailPayload) => {
      await api.post('/accounts', payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

export function useDisconnectAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (accountId: string) => {
      await api.delete(`/accounts/${accountId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}
