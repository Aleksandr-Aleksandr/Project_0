import { useEffect, useRef } from 'react';
import { createLiquidBackground } from './liquidBackground';

/**
 * Полноэкранный «жидкий» WebGL-фон под всем контентом (z-index: -1).
 * Если WebGL2 недоступен — остаётся статичный CSS-градиент на body.
 */
export function LiquidBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    return createLiquidBackground(canvas);
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="liquid-canvas" aria-hidden="true" />
      <div className="atmosphere-grain" aria-hidden="true" />
    </>
  );
}
