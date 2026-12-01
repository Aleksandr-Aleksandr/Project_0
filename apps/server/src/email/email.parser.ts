import { simpleParser, type AddressObject, type EmailAddress } from 'mailparser';
import { Direction } from '@chatagg/shared';

/** Распарсенное письмо — всё, что нужно для трединга и записи в БД. */
export interface ParsedEmail {
  /** Message-ID без угловых скобок */
  messageId: string;
  references: string[];
  inReplyTo: string | null;
  /** Оригинальная тема письма */
  subject: string;
  fromAddress: string;
  fromName: string;
  toAddresses: string[];
  date: Date;
  text: string | null;
  attachments: Array<{
    fileName: string;
    mimeType: string;
    size: number;
    content: Buffer;
  }>;
}

function stripAngle(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^<|>$/g, '');
  return cleaned || null;
}

function addressList(list: EmailAddress[] | undefined): string[] {
  return (list ?? [])
    .map((a) => a.address)
    .filter((a): a is string => Boolean(a));
}

/** mailparser отдаёт to/from/cc как объект или массив объектов — нормализуем. */
function addressObjectToList(
  obj: AddressObject | AddressObject[] | undefined,
): EmailAddress[] {
  if (!obj) return [];
  const arr = Array.isArray(obj) ? obj : [obj];
  return arr.flatMap((o) => o.value ?? []);
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Убирает Re:/Fwd:/Fw: префиксы и нормализует пробелы. */
export function normalizeSubject(subject: string): string {
  let s = subject.trim();
  // Убираем любые комбинации "Re:", "Fwd:", "Fw:" в начале (в т.ч. вложенные)
  for (let i = 0; i < 5; i += 1) {
    const next = s.replace(/^(re|fwd?|fw)\s*:\s*/i, '');
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\s+/g, ' ').trim();
  return s || '(Без темы)';
}

/** Тема, которую показываем в заголовке чата. */
export function chatTitleFor(subject: string): string {
  return normalizeSubject(subject);
}

/**
 * Ключ треда: по корню цепочки References, иначе — по нормализованной теме
 * + собеседнику (чтобы независимые письма одной темы не склеивались).
 */
export function threadKeyFor(
  parsed: Pick<ParsedEmail, 'references' | 'inReplyTo' | 'subject'>,
  counterpart: string,
): string {
  const root =
    parsed.references[0] ??
    stripAngle(parsed.inReplyTo) ??
    null;
  if (root) return `mid:${root}`;
  return `subj:${normalizeSubject(parsed.subject).toLowerCase()}|${counterpart.toLowerCase()}`;
}

/**
 * Адрес «другой стороны» переписки: для входящего — отправитель,
 * для исходящего — первый получатель.
 */
export function counterpartFor(
  parsed: Pick<ParsedEmail, 'fromAddress' | 'toAddresses'>,
  direction: Direction,
): string {
  if (direction === Direction.INCOMING) return parsed.fromAddress;
  return parsed.toAddresses[0] ?? parsed.fromAddress;
}

export async function parseRawEmail(source: Buffer): Promise<ParsedEmail> {
  const parsed = await simpleParser(source, { skipHtmlToText: false });
  const fromList = addressObjectToList(parsed.from);
  const from = fromList[0]?.address ?? '';
  const fromName = fromList[0]?.name || from;
  const messageId = stripAngle(parsed.messageId) ?? `noid-${Date.now()}-${Math.random()}`;
  const rawRefs = parsed.references;
  const refList = Array.isArray(rawRefs) ? rawRefs : rawRefs ? [rawRefs] : [];
  const references = refList
    .map((r) => stripAngle(r))
    .filter((r): r is string => Boolean(r));
  const text =
    (parsed.text && parsed.text.trim()) ||
    (parsed.html ? stripHtml(parsed.html) : null);
  return {
    messageId,
    references,
    inReplyTo: stripAngle(parsed.inReplyTo),
    subject: parsed.subject ?? '',
    fromAddress: from,
    fromName,
    toAddresses: addressList(addressObjectToList(parsed.to)),
    date: parsed.date ?? new Date(),
    text,
    attachments: (parsed.attachments ?? []).map((a) => ({
      fileName: a.filename ?? 'attachment',
      mimeType: a.contentType,
      size: a.size,
      content: Buffer.isBuffer(a.content) ? a.content : Buffer.alloc(0),
    })),
  };
}
