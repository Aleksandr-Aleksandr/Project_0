import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateContactDto {
  @IsString()
  @MinLength(1, { message: 'Введите название' })
  @MaxLength(200)
  title!: string;
}
