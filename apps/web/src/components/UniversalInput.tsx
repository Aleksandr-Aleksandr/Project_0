import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { CleanGlass } from './CleanGlass';

interface UniversalInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  submitLabel: string;
  disabled: boolean;
  maxLength?: number;
  tools?: ReactNode;
  placement: 'home' | 'conversation';
}

let previousPosition: { rect: DOMRect; time: number } | undefined;

export function UniversalInput({
  value, onChange, onSubmit, placeholder, submitLabel, disabled, maxLength, tools, placement,
}: UniversalInputProps) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const previous = previousPosition;
    const rect = element.getBoundingClientRect();
    const distance = previous ? previous.rect.top - rect.top : 0;
    const animation = previous && Math.abs(distance) > 1 &&
      performance.now() - previous.time < 300 && !matchMedia('(prefers-reduced-motion: reduce)').matches
      ? element.animate(
        [{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
        { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
      )
      : undefined;
    return () => {
      previousPosition = { rect: element.getBoundingClientRect(), time: performance.now() };
      animation?.cancel();
    };
  }, [placement]);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = `${Math.min(element.scrollHeight, 128)}px`;
  }, [value]);

  return (
    <div ref={box} className="relative mx-auto w-full max-w-[720px]">
      <CleanGlass className="glass-input">
        <form
          className="flex min-h-16 items-center gap-2 py-2 pl-5 pr-2.5 sm:pl-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled) onSubmit();
          }}
        >
          <textarea
            ref={input}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (!disabled) onSubmit();
              }
            }}
            rows={1}
            maxLength={maxLength}
            autoComplete="off"
            aria-label={placeholder}
            placeholder={placeholder}
            className="max-h-32 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-6 text-fg outline-none transition-none placeholder:text-fg-muted"
          />
          <button
            type="submit"
            disabled={disabled}
            title={submitLabel}
            aria-label={submitLabel}
            className="flex size-10 shrink-0 items-center justify-center glass-submit disabled:opacity-55"
          >
            <Icon name="send" />
          </button>
        </form>
      </CleanGlass>
      {tools}
    </div>
  );
}
