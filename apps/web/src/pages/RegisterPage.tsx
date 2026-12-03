import { CleanGlass } from '../components/CleanGlass';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wordmark } from '../components/TopBar';
import { useAuth } from '../lib/auth';

const INPUT_CLASS = 'field w-full rounded-xl px-3 py-2.5 text-sm';
const ERROR_CLASS =
  'rounded-xl border border-danger-fg/20 bg-danger-bg px-3 py-2 text-sm text-danger-fg';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register(email, password, displayName || undefined);
      navigate('/', { replace: true });
    } catch (err) {
      const data = (err as { response?: { data?: { message?: unknown } } })
        .response?.data;
      const message = Array.isArray(data?.message)
        ? data.message.join('. ')
        : (data?.message as string | undefined);
      setError(message ?? 'Не удалось зарегистрироваться. Попробуйте позже.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      <CleanGlass className="animate-fade-in relative w-full max-w-sm rounded-3xl p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <Wordmark />
          <p className="mt-2 text-sm text-fg-muted">Создание аккаунта</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="mb-1 block text-sm text-fg">
              Имя (необязательно)
            </label>
            <input
              id="name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={INPUT_CLASS}
              placeholder="Александр"
              maxLength={50}
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-sm text-fg">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm text-fg"
            >
              Пароль
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={INPUT_CLASS}
              placeholder="Минимум 8 символов"
              autoComplete="new-password"
            />
          </div>

          {error && <div className={ERROR_CLASS}>{error}</div>}

          <button
            type="submit"
            disabled={busy}
            className="btn-primary w-full rounded-xl px-3 py-2.5 font-medium"
          >
            {busy ? 'Создание…' : 'Создать аккаунт'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-fg-muted">
          Уже есть аккаунт?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Войти
          </Link>
        </p>
      </CleanGlass>
    </div>
  );
}
