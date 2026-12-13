import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  Max,
} from 'class-validator';

export class DiscoverLeadsDto {
  @ApiProperty({
    example: ['600013'],
    description: 'Array of 6-digit Indian PIN codes to discover businesses in',
  })
  @IsArray()
  @IsString({ each: true })
  @Matches(/^[1-9][0-9]{5}$/, { each: true, message: 'Each pincode must be a valid 6-digit Indian PIN code' })
  @IsNotEmpty()
  pincodes: string[];

  @ApiPropertyOptional({ example: 'Commercial Enterprises' })
  @IsString()
  @IsOptional()
  categoryName?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsString()
  @IsOptional()
  commercialCategoryId?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174001' })
  @IsString()
  @IsOptional()
  commercialNicheId?: string;

  @ApiPropertyOptional({ example: 'Textile' })
  @IsString()
  @IsOptional()
  keyword?: string;

  @ApiPropertyOptional({ example: 4.0 })
  @IsNumber()
  @Min(0)
  @Max(5)
  @IsOptional()
  minimumRating?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  minimumReviews?: number;

  @ApiPropertyOptional({ example: 'all', enum: ['all', 'with_website', 'without_website'] })
  @IsString()
  @IsOptional()
  websiteFilter?: string;

  @ApiPropertyOptional({ example: 20 })
  @IsNumber()
  @Min(1)
  @Max(60)
  @IsOptional()
  maxResults?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Allow mock candidates when Google Places API credentials are not yet configured',
  })
  @IsBoolean()
  @IsOptional()
  allowMockIfUnconfigured?: boolean;
}
