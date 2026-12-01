import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ChatsService } from './chats.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EventsGateway } from '../events/events.gateway';

interface AuthenticatedUser {
  id: string;
}

@Controller('chats')
@UseGuards(AuthGuard('jwt'))
export class ChatsController {
  constructor(
    private readonly chatsService: ChatsService,
    private readonly events: EventsGateway,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.chatsService.list(user.id);
  }

  @Post(':id/read')
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') chatId: string,
  ) {
    const chat = await this.chatsService.markRead(user.id, chatId);
    this.events.emitToUser(user.id, 'chat:updated', { chat });
    return { chat };
  }
}
