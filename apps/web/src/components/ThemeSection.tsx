import { CleanGlass } from './CleanGlass';
import { THEME_LABELS, useThemeMode, type ThemeMode } from '../lib/theme';

const MODES: ThemeMode[] = ['system', 'light', 'dark'];

/** Секция «Оформление» в настройках: системная / светлая / тёмная тема. */
export function ThemeSection() {
  const [mode, setTheme] = useThemeMode();
  return (
    <CleanGlass as="section" className="mb-6 rounded-3xl p-5">
      <h2 className="mb-1 text-sm font-semibold text-fg">
        Оформление
      </h2>
      <p className="mb-4 text-xs text-fg-muted">
        По умолчанию — как в системе. Выбор сохраняется в браузере.
      </p>
      <div
        role="radiogroup"
        aria-label="Тема оформления"
        className="inline-flex rounded-[12px] bg-seg p-0.5"
      >
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setTheme(m)}
            className={`rounded-[10px] px-3 py-1.5 text-xs transition-colors ${
              mode === m
                ? 'bg-seg-active text-fg'
                : 'text-fg-muted hover:bg-ghost-hover hover:text-fg'
            }`}
          >
            {THEME_LABELS[m]}
          </button>
        ))}
      </div>
    </CleanGlass>
  );
}
