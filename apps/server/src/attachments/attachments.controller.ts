import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { ATTACHMENTS_DIR } from './attachments.config';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

interface AuthenticatedUser {
  id: string;
}

/** Скачивание вложений с проверкой владельца через цепочку чат → пользователь. */
@Controller('attachments')
@UseGuards(AuthGuard('jwt'))
export class AttachmentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') attachmentId: string,
    @Res() res: Response,
  ): Promise<void> {
    const attachment = await this.prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: { message: { select: { chat: { select: { userId: true } } } } },
    });
    if (!attachment || attachment.message.chat.userId !== user.id) {
      throw new NotFoundException('Вложение не найдено');
    }
    if (!attachment.storagePath) {
      throw new NotFoundException(
        'Файл недоступен: сообщение получено до включения скачивания вложений',
      );
    }
    const filePath = join(ATTACHMENTS_DIR, attachment.storagePath);
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('Файл не найден на диске');
    }
    res.download(filePath, attachment.fileName);
  }
}
