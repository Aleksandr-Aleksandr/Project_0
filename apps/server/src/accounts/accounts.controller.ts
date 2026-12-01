import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { AccountsService } from './accounts.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ConnectEmailDto } from './dto/connect-email.dto';

interface AuthenticatedUser {
  id: string;
}

@Controller('accounts')
@UseGuards(AuthGuard('jwt'))
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.accountsService.list(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  connectEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConnectEmailDto,
  ) {
    return this.accountsService.connectEmail(user.id, dto);
  }

  @Delete(':id')
  async disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') accountId: string,
  ) {
    return this.accountsService.disconnect(user.id, accountId);
  }
}
