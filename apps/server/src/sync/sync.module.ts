import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { SyncService } from './sync.service';

@Module({
  imports: [EventsModule],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
