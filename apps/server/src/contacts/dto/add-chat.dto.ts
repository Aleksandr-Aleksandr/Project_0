import { IsString, MinLength } from 'class-validator';

export class AddChatDto {
  /** Чат (канал), добавляемый в объединённый чат */
  @IsString()
  @MinLength(1, { message: 'Не выбран чат' })
  chatId!: string;
}
