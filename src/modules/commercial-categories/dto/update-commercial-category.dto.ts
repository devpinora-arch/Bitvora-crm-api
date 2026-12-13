import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateCommercialCategoryDto {
  @ApiPropertyOptional({
    example: 'Updated description for this commercial category',
    description: 'Description only can be edited. Name and Code are strictly immutable.',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;
}
