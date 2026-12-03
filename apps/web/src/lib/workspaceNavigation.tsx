import { createContext, useContext, useEffect, useReducer, useRef, type ReactNode, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const WorkspaceMemory = createContext<Map<string, unknown> | null>(null);

export function WorkspaceNavigation({ children }: { children: ReactNode }) {
  const memory = useRef(new Map<string, unknown>());
  const { back, showBack } = useWorkspaceBack();
  useEffect(() => {
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && showBack) {
        event.preventDefault();
        back();
      }
    }
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [back, showBack]);

  return <WorkspaceMemory.Provider value={memory.current}>{children}</WorkspaceMemory.Provider>;
}

export function useWorkspaceBack() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const showBack = pathname !== '/' || params.has('q') || params.has('answer');

  function back() {
    if (window.history.state?.idx > 0) void navigate(-1);
    else void navigate('/', { replace: true });
  }

  return { back, showBack };
}

export function useWorkspaceMemory() {
  const memory = useContext(WorkspaceMemory);
  if (!memory) throw new Error('Рабочая область недоступна');
  return memory;
}

export function useWorkspaceState<T>(key: string, initialValue: T): [T, (value: SetStateAction<T>) => void] {
  const memory = useWorkspaceMemory();
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  const value = (memory.get(key) as T | undefined) ?? initialValue;
  return [value, (next) => {
    const previous = (memory.get(key) as T | undefined) ?? initialValue;
    memory.set(key, typeof next === 'function' ? (next as (value: T) => T)(previous) : next);
    refresh();
  }];
}

export function useDismissOnEscape(open: boolean, dismiss: () => void) {
  useEffect(() => {
    if (!open) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        dismiss();
      }
    }
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [open, dismiss]);
}
