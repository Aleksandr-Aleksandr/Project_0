/** Вырезка текста вокруг первого вхождения запроса + подсветка. */
export function Snippet({ text, query }: { text: string; query: string }) {
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) {
    return <span>{text.slice(0, 160)}</span>;
  }
  const start = Math.max(0, idx - 60);
  const end = Math.min(text.length, idx + query.length + 60);
  return (
    <span>
      {start > 0 && '…'}
      {text.slice(start, idx)}
      <mark className="rounded bg-accent-soft px-0.5 text-[color:var(--mark-fg)]">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length, end)}
      {end < text.length && '…'}
    </span>
  );
}
