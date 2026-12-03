import { Link, useLocation } from 'react-router-dom';
import { useWorkspaceBack } from '../lib/workspaceNavigation';
import { Icon } from './Icon';
import { CleanGlass } from './CleanGlass';
import { useAuth } from '../lib/auth';

/** Логотип: плоская иконка + название. */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-seg-active text-fg">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
        </svg>
      </span>
      <span className="text-lg font-semibold tracking-tight text-fg">
        ChatAgg
      </span>
    </span>
  );
}

/** Инициалы пользователя для кнопки аккаунта (имя → две буквы, email → первые две). */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase();
}

export function BackButton() {
  const { back, showBack } = useWorkspaceBack();
  if (!showBack) return null;
  return (
    <CleanGlass as="button" type="button" radius={21}
      title="Назад" aria-label="Назад" onClick={back} className="glass-tool pointer-events-auto">
      <Icon name="back" />
    </CleanGlass>
  );
}

/** Навигация в углах рабочей области. */
export function TopBar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (pathname === '/') return null;

  const name = user?.displayName ?? user?.email ?? '';
  return (
    <nav aria-label="Рабочая область" className="workspace-nav safe-top pointer-events-none absolute z-30 flex justify-between">
      <BackButton />
      {pathname !== '/settings' && (
        <CleanGlass radius={21} className="pointer-events-auto">
          <Link to="/settings" title="Настройки" aria-label="Настройки" className="glass-tool text-sm font-semibold">
            {initials(name) || '•'}
          </Link>
        </CleanGlass>
      )}
    </nav>
  );
}
