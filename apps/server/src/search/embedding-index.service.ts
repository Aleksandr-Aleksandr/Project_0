import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, type Message } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EMBEDDING_SIZE, LocalModelsService } from './local-models.service';

const CHUNK_SIZE = 1200;
const CHUNK_STEP = 1050;
const BATCH_SIZE = 8;

export function messageChunks(text: string): string[] {
  const characters = Array.from(text.trim());
  const chunks: string[] = [];
  for (let start = 0; start < characters.length; start += CHUNK_STEP) {
    chunks.push(characters.slice(start, start + CHUNK_SIZE).join(''));
    if (start + CHUNK_SIZE >= characters.length) break;
  }
  return chunks;
}

@Injectable()
export class EmbeddingIndexService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingIndexService.name);
  private readonly shutdown = new AbortController();
  private timer?: ReturnType<typeof setTimeout>;
  private failed = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly models: LocalModelsService,
  ) {}

  onModuleInit(): void {
    if (this.models.searchEnabled) this.schedule(0);
  }

  onModuleDestroy(): void {
    clearTimeout(this.timer);
    this.shutdown.abort();
  }

  async similar(
    userId: string,
    query: string,
    scope?: { chatId?: string; contactId?: string },
  ): Promise<{ id: string; chunk: number; score: number }[]> {
    if (!this.models.searchEnabled || !query) return [];
    try {
      const [queryVector] = await this.models.embed(
        [`Instruct: Retrieve chat messages and emails that answer the query.\nQuery: ${query}`],
        AbortSignal.timeout(4_000),
      );
      if (!queryVector) return [];
      const rows = await this.prisma.$queryRaw<{ messageId: string; vectors: number[] }[]>`
        SELECT e."messageId", e.vectors
        FROM "Message" m JOIN "MessageEmbedding" e ON e."messageId" = m.id
        WHERE m."userId" = ${userId} AND e.version = ${this.models.version}
          AND e."messageRevision" = m."updatedAt"
          ${scope?.chatId ? Prisma.sql`AND m."chatId" = ${scope.chatId}` : Prisma.empty}
          ${scope?.contactId ? Prisma.sql`AND EXISTS (
            SELECT 1 FROM "Chat" c WHERE c.id = m."chatId" AND c."contactId" = ${scope.contactId}
          )` : Prisma.empty}
      `;
      // Ollama возвращает нормализованные векторы. Скалярное произведение равно косинусной близости.
      const matches = rows.map(({ messageId, vectors }) => {
        let bestScore = -Infinity;
        let bestChunk = 0;
        for (let start = 0; start < vectors.length; start += EMBEDDING_SIZE) {
          let score = 0;
          for (let i = 0; i < EMBEDDING_SIZE; i++) {
            score += vectors[start + i]! * queryVector[i]!;
          }
          if (score > bestScore) {
            bestScore = score;
            bestChunk = start / EMBEDDING_SIZE;
          }
        }
        return { id: messageId, chunk: bestChunk, score: bestScore };
      });
      return matches.filter(({ score }) => score >= 0.4)
        .sort((a, b) => b.score - a.score).slice(0, 50);
    } catch {
      return [];
    }
  }

  private schedule(delay: number): void {
    if (this.shutdown.signal.aborted) return;
    this.timer = setTimeout(() => void this.indexBatch(), delay);
    this.timer.unref();
  }

  private async indexBatch(): Promise<void> {
    let delay = 15_000;
    try {
      const messages = await this.prisma.$queryRaw<Pick<Message, 'id' | 'text' | 'updatedAt'>[]>`
        SELECT m.id, m.text, m."updatedAt"
        FROM "Message" m LEFT JOIN "MessageEmbedding" e ON e."messageId" = m.id
        WHERE NULLIF(btrim(m.text), '') IS NOT NULL AND (
          e."messageId" IS NULL OR e.version <> ${this.models.version}
          OR e."messageRevision" <> m."updatedAt"
        )
        ORDER BY m."createdAt" DESC, m.id LIMIT ${BATCH_SIZE}
      `;
      for (const message of messages) {
        const chunks = messageChunks(message.text ?? '');
        const vectors: number[] = [];
        for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
          const batch = await this.models.embed(
            chunks.slice(start, start + BATCH_SIZE),
            AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(60_000)]),
          );
          for (const vector of batch) vectors.push(...vector);
        }
        // Записываем только если исходный текст не изменился во время расчёта.
        await this.prisma.$transaction(async (tx) => {
          const [current] = await tx.$queryRaw<Pick<Message, 'text' | 'updatedAt'>[]>`
            SELECT text, "updatedAt" FROM "Message" WHERE id = ${message.id} FOR UPDATE
          `;
          if (
            !current || current.text !== message.text ||
            current.updatedAt.getTime() !== message.updatedAt.getTime()
          ) return;
          const values = { vectors, version: this.models.version, messageRevision: message.updatedAt };
          await tx.messageEmbedding.upsert({
            where: { messageId: message.id },
            create: { messageId: message.id, ...values },
            update: values,
          });
        });
      }
      this.failed = false;
      if (messages.length === BATCH_SIZE) delay = 250;
    } catch {
      if (!this.failed && !this.shutdown.signal.aborted) {
        this.logger.warn('Индексация приостановлена. Проверьте миграции и локальную модель эмбеддингов.');
        this.failed = true;
      }
    } finally {
      this.schedule(delay);
    }
  }
}
