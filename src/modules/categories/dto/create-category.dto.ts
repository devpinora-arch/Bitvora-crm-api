import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Preschool' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: 'Early childhood education and kindergarten centers' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: ['preschool', 'play school', 'nursery school', 'kindergarten', 'day care'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  searchKeywords?: string[];

  @ApiPropertyOptional({ example: true, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
