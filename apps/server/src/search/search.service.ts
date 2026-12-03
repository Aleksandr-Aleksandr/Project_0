import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toMessageDto } from '../sync/mappers';
import { EmbeddingIndexService, messageChunks } from './embedding-index.service';
import { LocalModelsService } from './local-models.service';

export interface SearchScope {
  chatId?: string;
  contactId?: string;
}

const messageInclude = {
  chat: { select: { id: true, title: true, provider: true, contactId: true } },
  attachments: true,
} satisfies Prisma.MessageInclude;

type SearchMessage = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;
const NO_ANSWER = 'В переписке недостаточно данных для ответа.';

function toSearchResult(message: SearchMessage) {
  return {
    ...toMessageDto(message),
    chatTitle: message.chat.title,
    chatProvider: message.chat.provider,
    contactId: message.chat.contactId,
  };
}

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly index: EmbeddingIndexService,
    private readonly models: LocalModelsService,
  ) {}

  async search(userId: string, query: string) {
    if (query.length < 2) return [];
    const { matches } = await this.retrieve(userId, query);
    return matches.map(toSearchResult);
  }

  async source(userId: string, id: string) {
    const message = await this.prisma.message.findFirst({
      where: { userId, id },
      include: messageInclude,
    });
    if (!message) throw new NotFoundException('Сообщение не найдено.');
    return toSearchResult(message);
  }

  async ask(userId: string, question: string, scope: SearchScope) {
    if (!this.models.assistantEnabled) throw new NotFoundException('Ассистент отключён.');
    const { where, matches, chunks } = await this.retrieve(userId, question, scope);
    const candidates = matches.filter((message) => message.text?.trim()).slice(0, 5);
    const nearby = await Promise.all(candidates.slice(0, 3).map((message) =>
      this.prisma.message.findFirst({
        where: {
          ...where,
          chatId: message.chatId,
          text: { not: null },
          sentAt: { lt: message.sentAt, gte: new Date(message.sentAt.getTime() - 3_600_000) },
        },
        orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
        include: messageInclude,
      }),
    ));
    const sources = [...new Map(
      [...candidates, ...nearby.filter((message) => message !== null)]
        .filter((message) => message.text?.trim()).map((message) => [message.id, message]),
    ).values()];
    if (!sources.length) return { answer: NO_ANSWER, sources: [] };

    const context = sources.map((message, index) => {
      const excerpts = messageChunks(message.text ?? '');
      const exact = excerpts.find((text) => text.toLowerCase().includes(question.toLowerCase()));
      return {
        number: index + 1,
        chat: message.chat.title.slice(0, 200),
        sender: message.senderName.slice(0, 160),
        sentAt: message.sentAt.toISOString(),
        text: exact ?? excerpts[chunks.get(message.id) ?? 0],
      };
    });
    const answer = await this.models.answer(question, context);
    const numbers = [...new Set(Array.from(answer.matchAll(/\[(\d+)\]/g), (match) => Number(match[1])))];
    if (!numbers.length || numbers.some((number) => !sources[number - 1])) {
      return { answer: NO_ANSWER, sources: [] };
    }
    return {
      answer,
      sources: numbers.map((number) => {
        const message = sources[number - 1]!;
        return { number, id: message.id, chatTitle: message.chat.title, sentAt: message.sentAt };
      }),
    };
  }

  private async retrieve(userId: string, query: string, scope: SearchScope = {}) {
    const where: Prisma.MessageWhereInput = {
      userId,
      chatId: scope.chatId,
      chat: scope.contactId ? { contactId: scope.contactId } : undefined,
    };
    const [exact, semantic] = await Promise.all([
      this.prisma.message.findMany({
        where: { ...where, text: { contains: query, mode: 'insensitive' } },
        include: messageInclude,
        orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      this.index.similar(userId, query.slice(0, 500), scope),
    ]);
    const exactIds = new Set(exact.map(({ id }) => id));
    const semanticIds = semantic.map(({ id }) => id).filter((id) => !exactIds.has(id))
      .slice(0, 50 - exact.length);
    const byId = new Map(semanticIds.length ? (await this.prisma.message.findMany({
      where: { ...where, id: { in: semanticIds } },
      include: messageInclude,
    })).map((message) => [message.id, message]) : []);
    const matches = [...exact];
    for (const id of semanticIds) {
      const message = byId.get(id);
      if (message) matches.push(message);
    }
    return { matches, where, chunks: new Map(semantic.map(({ id, chunk }) => [id, chunk])) };
  }
}
