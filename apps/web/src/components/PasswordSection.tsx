import { CleanGlass } from './CleanGlass';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';

const INPUT_CLASS = 'field w-full rounded-xl px-3 py-2.5 text-sm';
const OK_CLASS =
  'rounded-xl border material-success px-3 py-2 text-sm';
const ERROR_CLASS =
  'rounded-xl border border-danger-fg/20 bg-danger-bg px-3 py-2 text-sm text-danger-fg';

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
    <CleanGlass as="section" className="mb-6 rounded-3xl p-5">
      <h2 className="mb-1 text-sm font-semibold text-fg">
        Смена пароля
      </h2>
      <p className="mb-4 text-xs text-fg-muted">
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
          className={INPUT_CLASS}
        />
        <input
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Новый пароль (минимум 8 символов)"
          autoComplete="new-password"
          className={INPUT_CLASS}
        />
        <input
          type="password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Повторите новый пароль"
          autoComplete="new-password"
          className={`${INPUT_CLASS} ${confirmMismatch ? 'border-danger-fg' : ''}`}
        />
        {confirmMismatch && (
          <div className="text-xs text-danger-fg">Пароли не совпадают</div>
        )}
        {errorMessage && <div className={ERROR_CLASS}>{errorMessage}</div>}
        {okMessage && <div className={OK_CLASS}>{okMessage}</div>}
        <button
          type="submit"
          disabled={change.isPending || confirmMismatch}
          className="btn-primary w-full rounded-xl px-3 py-2.5 text-sm font-medium"
        >
          {change.isPending ? 'Сохраняем…' : 'Изменить пароль'}
        </button>
      </form>
    </CleanGlass>
  );
}
