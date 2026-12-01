import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [SyncModule],
  controllers: [MessagesController],
  providers: [MessagesService],
})
export class MessagesModule {}
