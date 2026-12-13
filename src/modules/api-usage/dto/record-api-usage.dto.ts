import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class RecordApiUsageDto {
  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  searchId?: string;

  @ApiProperty({ example: 'GOOGLE_PLACES' })
  @IsString()
  @IsNotEmpty()
  provider: string;

  @ApiProperty({ example: 'TEXT_SEARCH' })
  @IsString()
  @IsNotEmpty()
  operation: string;

  @ApiPropertyOptional({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })
  @IsString()
  @IsOptional()
  placeId?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  requestCount?: number = 1;

  @ApiPropertyOptional({ example: 0.032 })
  @IsNumber()
  @IsOptional()
  estimatedCost?: number;

  @ApiPropertyOptional({ example: 'SUCCESS' })
  @IsString()
  @IsOptional()
  status?: string;
}
