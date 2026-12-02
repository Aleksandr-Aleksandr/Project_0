import { IsString, MaxLength, MinLength } from 'class-validator';

export class SendContactMessageDto {
  @IsString()
  @MinLength(1, { message: 'Сообщение не может быть пустым' })
  @MaxLength(20_000)
  text!: string;

  /** По какому каналу (чату) отправить ответ */
  @IsString()
  @MinLength(1, { message: 'Выберите канал для ответа' })
  chatId!: string;
}
