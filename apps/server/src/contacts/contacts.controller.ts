import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ContactsService } from './contacts.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AddChatDto } from './dto/add-chat.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { SendContactMessageDto } from './dto/send-contact-message.dto';
import { UpdateContactDto } from './dto/update-contact.dto';

interface AuthenticatedUser {
  id: string;
}

export class ListContactMessagesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  /** Курсор пагинации: ISO-время самого старого загруженного сообщения */
  @IsOptional()
  @IsString()
  before?: string;
}

/**
 * Объединённые чаты: несколько чатов (почта, Discord, …) как одна переписка
 * с выбором канала для ответа.
 */
@Controller('contacts')
@UseGuards(AuthGuard('jwt'))
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContactDto,
  ) {
    return this.contactsService.create(user.id, dto.chatIds, dto.title);
  }

  @Patch(':id')
  rename(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contactsService.rename(user.id, contactId, dto.title);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
  ) {
    await this.contactsService.remove(user.id, contactId);
    return { ok: true as const };
  }

  @Post(':id/chats')
  addChat(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
    @Body() dto: AddChatDto,
  ) {
    return this.contactsService.addChat(user.id, contactId, dto.chatId);
  }

  @Delete(':id/chats/:chatId')
  async removeChat(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
    @Param('chatId') chatId: string,
  ) {
    await this.contactsService.removeChat(user.id, contactId, chatId);
    return { ok: true as const };
  }

  @Post(':id/read')
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
  ) {
    await this.contactsService.markRead(user.id, contactId);
    return { ok: true as const };
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
    @Query() query: ListContactMessagesQueryDto,
  ) {
    return this.contactsService.listMessages(
      user.id,
      contactId,
      query.limit ?? 50,
      query.before,
    );
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') contactId: string,
    @Body() dto: SendContactMessageDto,
  ) {
    return this.contactsService.send(
      user.id,
      contactId,
      dto.chatId,
      dto.text,
    );
  }
}
