import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class AddLeadNoteDto {
  @ApiProperty({ example: 'Discussed budget constraints, proposed flexible payment schedule.' })
  @IsString()
  @IsNotEmpty()
  note: string;
}
