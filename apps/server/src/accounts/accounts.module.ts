import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { DiscordAccountService } from './discord-account.service';
import { DiscordController } from './discord.controller';

@Module({
  imports: [SyncModule],
  controllers: [AccountsController, DiscordController],
  providers: [AccountsService, DiscordAccountService],
})
export class AccountsModule {}
