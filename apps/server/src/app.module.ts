import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountsModule } from './accounts/accounts.module';
import { AuthModule } from './auth/auth.module';
import { ChatsModule } from './chats/chats.module';
import { ContactsModule } from './contacts/contacts.module';
import { CryptoModule } from './crypto/crypto.module';
import { DiscordModule } from './discord/discord.module';
import { EventsModule } from './events/events.module';
import { MessagesModule } from './messages/messages.module';
import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { SearchModule } from './search/search.module';
import { SyncModule } from './sync/sync.module';

@Module({
  imports: [
    // Глобальный rate limit: 100 запросов в минуту с одного IP.
    // Auth-эндпоинты имеют более строгий лимит (см. AuthController).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    CryptoModule,
    DiscordModule,
    EventsModule,
    SyncModule,
    AuthModule,
    AccountsModule,
    ChatsModule,
    ContactsModule,
    MessagesModule,
    SearchModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
