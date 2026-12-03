import { useLayoutEffect, type RefObject } from 'react';
import { useWorkspaceMemory } from '../lib/workspaceNavigation';

export function useScrollEdges(
  ref: RefObject<HTMLDivElement | null>,
  key: string,
  ready = true,
) {
  const memory = useWorkspaceMemory();
  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const id = 'scroll:' + key;
    const target = (memory.get(id) as number | undefined) ?? 0;
    let restoring = target > 0 && !ready;

    function sync() {
      if (!viewport) return;
      const available = viewport.scrollHeight - viewport.clientHeight;
      if (restoring && available >= target && viewport.clientHeight > 0) {
        viewport.scrollTop = target;
        restoring = false;
      }
      viewport.toggleAttribute('data-fade-top', viewport.scrollTop > 1);
      viewport.toggleAttribute('data-fade-bottom', available - viewport.scrollTop > 1);
    }

    function onScroll() {
      sync();
      if (viewport && !restoring && viewport.clientHeight > 0) memory.set(id, viewport.scrollTop);
    }

    if (ready && target > 0 && viewport.clientHeight > 0) viewport.scrollTop = target;
    const observer = new ResizeObserver(sync);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    viewport.addEventListener('scroll', onScroll, { passive: true });
    sync();
    return () => {
      if (!restoring && viewport.clientHeight > 0 && (ready || viewport.scrollTop > 0)) memory.set(id, viewport.scrollTop);
      observer.disconnect();
      viewport.removeEventListener('scroll', onScroll);
    };
  }, [ref, key, ready, memory]);
}
