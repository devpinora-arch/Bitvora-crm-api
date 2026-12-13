import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsUUID,
  Matches,
  Min,
  Max,
} from 'class-validator';

export class CreateBusinessDto {
  @ApiPropertyOptional({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })
  @IsString()
  @IsOptional()
  googlePlaceId?: string;

  @ApiProperty({ example: 'Bright Spark Kindergarten' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ example: '+91 9876543210' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: '42 MG Road, Indiranagar, Bangalore' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ example: '560038' })
  @IsString()
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Pincode must be exactly 6 numeric digits' })
  @IsOptional()
  pincode?: string;

  @ApiPropertyOptional({ example: 12.9716 })
  @IsNumber()
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({ example: 77.5946 })
  @IsNumber()
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({ example: 4.5 })
  @IsNumber()
  @Min(0)
  @Max(5)
  @IsOptional()
  rating?: number;

  @ApiPropertyOptional({ example: 42 })
  @IsNumber()
  @IsOptional()
  reviewCount?: number;

  @ApiPropertyOptional({ example: 'https://example.com' })
  @IsString()
  @IsOptional()
  websiteUrl?: string;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?cid=12345' })
  @IsString()
  @IsOptional()
  googleMapsUrl?: string;

  @ApiPropertyOptional({ example: 'OPERATIONAL' })
  @IsString()
  @IsOptional()
  businessStatus?: string;

  @ApiPropertyOptional({ example: 'GOOGLE_PLACES' })
  @IsString()
  @IsOptional()
  source?: string;
}
