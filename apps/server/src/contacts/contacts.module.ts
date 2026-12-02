import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { SyncModule } from '../sync/sync.module';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';

@Module({
  imports: [EventsModule, SyncModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ContactsModule {}
