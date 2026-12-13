import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  Max,
} from 'class-validator';
import { LeadPriority } from '../../../common/enums';

export class IngestLeadDto {
  @ApiProperty({ example: 'Apex Dental Care' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: '+91 98200 12345' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: '12th Main Rd, Koramangala, Bangalore' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ example: '560034' })
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Pincode must be a valid 6-digit Indian PIN code' })
  @IsOptional()
  pincode?: string;

  @ApiPropertyOptional({ example: 'Dental Clinics & Orthodontics' })
  @IsString()
  @IsOptional()
  categoryName?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({
    description: 'Commercial Category Master UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsString()
  @IsOptional()
  commercialCategoryId?: string;

  @ApiPropertyOptional({
    description: 'Commercial Niche Master UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsString()
  @IsOptional()
  commercialNicheId?: string;

  @ApiPropertyOptional({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })
  @IsString()
  @IsOptional()
  googlePlaceId?: string;

  @ApiPropertyOptional({ example: 4.8 })
  @IsNumber()
  @IsOptional()
  rating?: number;

  @ApiPropertyOptional({ example: 120 })
  @IsNumber()
  @IsOptional()
  reviewCount?: number;

  @ApiPropertyOptional({ example: 'https://apexdentalcare.in' })
  @IsString()
  @IsOptional()
  websiteUrl?: string;

  @ApiPropertyOptional({ example: 88 })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  score?: number;

  @ApiPropertyOptional({ enum: LeadPriority, default: LeadPriority.LOW })
  @IsEnum(LeadPriority)
  @IsOptional()
  priority?: LeadPriority;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  isDemo?: boolean;

  @ApiPropertyOptional({ example: 'TERRITORY_DISCOVERY' })
  @IsString()
  @IsOptional()
  source?: string;
}
