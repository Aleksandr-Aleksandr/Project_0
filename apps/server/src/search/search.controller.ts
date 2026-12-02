import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { toMessageDto, type MessageWithAttachments } from '../sync/mappers';

interface AuthenticatedUser {
  id: string;
}

/** Полнотекстовый поиск по сообщениям пользователя (нечувствителен к регистру). */
@Controller('search')
@UseGuards(AuthGuard('jwt'))
export class SearchController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') query?: string,
  ) {
    const q = query?.trim() ?? '';
    if (q.length < 2) return [];

    const messages = await this.prisma.message.findMany({
      where: {
        userId: user.id,
        text: { contains: q, mode: 'insensitive' },
      },
      include: {
        chat: {
          select: { id: true, title: true, provider: true, contactId: true },
        },
        attachments: true,
      },
      orderBy: { sentAt: 'desc' },
      take: 50,
    });

    return messages.map((m) => ({
      ...toMessageDto(m as MessageWithAttachments),
      chatTitle: m.chat.title,
      chatProvider: m.chat.provider,
      contactId: m.chat.contactId,
    }));
  }
}
