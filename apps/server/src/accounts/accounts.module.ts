import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';

@Module({
  imports: [SyncModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
