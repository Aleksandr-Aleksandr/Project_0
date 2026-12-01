import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class MailServerDto {
  @IsString()
  @MinLength(1)
  host!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsBoolean()
  secure!: boolean;
}

export class ConnectEmailDto {
  /** id пресета (gmail/yandex/mailru/outlook) — подставляет серверы */
  @IsOptional()
  @IsString()
  preset?: string;

  @IsEmail({}, { message: 'Некорректный email' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Введите пароль' })
  @MaxLength(200)
  password!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MailServerDto)
  imap?: MailServerDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MailServerDto)
  smtp?: MailServerDto;
}
