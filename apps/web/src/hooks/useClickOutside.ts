import { useEffect, type RefObject } from 'react';

/**
 * Вызывает onOutside при нажатии вне элемента (pointerdown по документу) —
 * для закрытия всплывающих панелей. Активен только при active=true.
 */
export function useClickOutside(
  ref: RefObject<HTMLElement | null>,
  onOutside: () => void,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return;
    function onPointerDown(e: PointerEvent): void {
      const el = ref.current;
      if (el && e.target instanceof Node && !el.contains(e.target)) {
        onOutside();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [ref, onOutside, active]);
}
