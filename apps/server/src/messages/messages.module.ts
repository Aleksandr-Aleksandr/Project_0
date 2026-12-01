import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { AttachmentsController } from '../attachments/attachments.controller';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [SyncModule],
  controllers: [MessagesController, AttachmentsController],
  providers: [MessagesService],
})
export class MessagesModule {}
