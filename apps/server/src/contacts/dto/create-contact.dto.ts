import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateContactDto {
  /** Чаты (каналы), которые нужно показать как одну переписку */
  @IsArray({ message: 'Выберите чаты для объединения' })
  @ArrayMinSize(2, { message: 'Для объединения нужно минимум два чата' })
  @ArrayMaxSize(20)
  @IsString({ each: true })
  chatIds!: string[];

  /** Название объединённого чата; по умолчанию — заголовок самого свежего чата */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}
