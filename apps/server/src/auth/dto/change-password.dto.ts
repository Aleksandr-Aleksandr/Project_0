import { IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: 'Введите текущий пароль' })
  currentPassword!: string;

  @IsString()
  @MinLength(8, { message: 'Новый пароль должен быть не короче 8 символов' })
  @MaxLength(72)
  newPassword!: string;
}
