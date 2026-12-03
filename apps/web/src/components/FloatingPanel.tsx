import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { CleanGlass } from './CleanGlass';

export function FloatingPanel({ title, children, onClose, className = '', action }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  action?: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('[data-panel-trigger]') &&
          !panel.current?.contains(event.target)) onClose();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [onClose]);

  return (
    <CleanGlass radius={24} role="dialog" aria-label={title}
      className={`floating-panel glass-overlay ${className}`}>
      <div ref={panel} className="flex min-h-0 flex-col">
        <header className="flex shrink-0 items-center gap-1 px-1 pb-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{title}</h2>
          {action}
          <button type="button" className="floating-action" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
    </CleanGlass>
  );
}
