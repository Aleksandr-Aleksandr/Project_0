import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';

/** Смена пароля текущего пользователя. */
export function PasswordSection() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [okMessage, setOkMessage] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: async (payload: {
      currentPassword: string;
      newPassword: string;
    }) => {
      await api.post('/auth/change-password', payload);
    },
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setOkMessage('Пароль изменён');
    },
  });

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    setOkMessage(null);
    if (newPassword !== confirm) {
      return;
    }
    change.mutate({ currentPassword, newPassword });
  }

  const errorMessage = (() => {
    const data = (
      change.error as {
        response?: { data?: { message?: unknown } };
      } | null
    )?.response?.data;
    const message = data?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string') return message;
    return null;
  })();

  const confirmMismatch =
    confirm.length > 0 && newPassword !== confirm;

  return (
    <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h2 className="mb-1 text-sm font-medium text-slate-300">
        Смена пароля
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Пароль аккаунта ChatAgg (не путать с паролями приложений почты).
      </p>

      <form onSubmit={onSubmit} className="space-y-3">
        <input
          type="password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder="Текущий пароль"
          autoComplete="current-password"
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
        />
        <input
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Новый пароль (минимум 8 символов)"
          autoComplete="new-password"
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
        />
        <input
          type="password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Повторите новый пароль"
          autoComplete="new-password"
          className={`w-full rounded-lg border bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500 ${
            confirmMismatch ? 'border-red-700' : 'border-slate-700'
          }`}
        />
        {confirmMismatch && (
          <div className="text-xs text-red-400">Пароли не совпадают</div>
        )}
        {errorMessage && (
          <div className="rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-300">
            {errorMessage}
          </div>
        )}
        {okMessage && (
          <div className="rounded-lg border border-emerald-800 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">
            {okMessage}
          </div>
        )}
        <button
          type="submit"
          disabled={change.isPending || confirmMismatch}
          className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
        >
          {change.isPending ? 'Сохраняем…' : 'Изменить пароль'}
        </button>
      </form>
    </section>
  );
}
