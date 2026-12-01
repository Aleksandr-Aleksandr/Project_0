import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { UserDto } from '@chatagg/shared';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
} as const;

export interface AuthResult {
  user: UserDto;
  token: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException(
        'Пользователь с таким email уже зарегистрирован',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        displayName: dto.displayName ?? null,
      },
      select: SAFE_USER_SELECT,
    });

    await this.audit(user.id, 'USER_REGISTERED');
    return { user, token: this.signToken(user.id, user.email) };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const record = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!record) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const passwordOk = await bcrypt.compare(dto.password, record.passwordHash);
    if (!passwordOk) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: record.id },
      select: SAFE_USER_SELECT,
    });

    await this.audit(user.id, 'USER_LOGIN');
    return { user, token: this.signToken(user.id, user.email) };
  }

  async me(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });
    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }
    return user;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true }> {
    const record = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!record) throw new NotFoundException('Пользователь не найден');

    const matches = await bcrypt.compare(
      currentPassword,
      record.passwordHash,
    );
    if (!matches) {
      throw new UnauthorizedException('Текущий пароль неверен');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await this.audit(userId, 'PASSWORD_CHANGED');
    return { ok: true };
  }

  private signToken(userId: string, email: string): string {
    const expiresIn = (
      process.env.JWT_EXPIRES_IN ?? '7d'
    ) as JwtSignOptions['expiresIn'];
    return this.jwtService.sign({ sub: userId, email }, { expiresIn });
  }

  private async audit(userId: string, action: string): Promise<void> {
    await this.prisma.auditLog.create({ data: { userId, action } });
  }
}
