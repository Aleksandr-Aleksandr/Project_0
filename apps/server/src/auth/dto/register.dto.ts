import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: 'Некорректный email' })
  email!: string;

  @IsString()
  @MinLength(8, { message: 'Пароль должен быть не короче 8 символов' })
  @MaxLength(72, { message: 'Пароль не может быть длиннее 72 символов' })
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50, { message: 'Имя не может быть длиннее 50 символов' })
  displayName?: string;
}
