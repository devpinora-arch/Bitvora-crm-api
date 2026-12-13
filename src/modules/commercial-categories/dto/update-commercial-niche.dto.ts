import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateCommercialNicheDto {
  @ApiPropertyOptional({
    example: 'Updated description for this niche',
    description: 'Description only can be edited. Name, Code, and Parent Category are strictly immutable.',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;
}
