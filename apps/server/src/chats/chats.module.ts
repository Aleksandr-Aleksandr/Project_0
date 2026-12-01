import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { SearchController } from '../search/search.controller';

@Module({
  imports: [EventsModule],
  controllers: [ChatsController, SearchController],
  providers: [ChatsService],
})
export class ChatsModule {}
