import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  Max,
} from 'class-validator';

export class CreateSearchDto {
  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  categoryId?: string;

  @ApiProperty({ example: ['560038', '560008'], description: 'List of 6-digit pincodes' })
  @IsArray()
  @IsString({ each: true })
  @Matches(/^[1-9][0-9]{5}$/, { each: true, message: 'Each pincode must be exactly 6 numeric digits' })
  @IsNotEmpty()
  pincodes: string[];

  @ApiPropertyOptional({ example: 5 })
  @IsNumber()
  @IsOptional()
  radiusKm?: number;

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

  @ApiPropertyOptional({ example: 'WITHOUT_WEBSITE' })
  @IsString()
  @IsOptional()
  websiteFilter?: string;

  @ApiPropertyOptional({ example: 'WITH_PHONE' })
  @IsString()
  @IsOptional()
  phoneFilter?: string;

  @ApiPropertyOptional({ example: 50 })
  @IsNumber()
  @Min(1)
  @Max(200)
  @IsOptional()
  maxResults?: number;
}
