import type { CSSProperties } from 'react';

const paths = {
  back: 'M19 12H5m6-6-6 6 6 6',
  send: 'M12 19V5m-7 7 7-7 7 7',
  chats: 'M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z',
  history: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  settings: 'M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2M12 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0m-6 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0m8 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  close: 'm6 6 12 12M6 18 18 6',
  more: 'M5 12h.01m6.99 0h.01m6.99 0h.01',
  email: 'M3 5h18v14H3z M3 6l9 7 9-7',
  discord: 'M8 6 5 7a15 15 0 0 0-2 9l4 2 1-2m8-10 3 1a15 15 0 0 1 2 9l-4 2-1-2M7 15a12 12 0 0 0 10 0M9 11v1m6-1v1',
  telegram: 'm3 11 18-7-4 16-6-5 5-6-7 5z',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 5 5',
};

export function Icon({ name, size = 18, title }: { name: keyof typeof paths; size?: number; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
      className="interface-icon" style={{ '--icon-size': `${size}px` } as CSSProperties} aria-hidden="true">
      {title && <title>{title}</title>}
      <path d={paths[name]} />
    </svg>
  );
}
