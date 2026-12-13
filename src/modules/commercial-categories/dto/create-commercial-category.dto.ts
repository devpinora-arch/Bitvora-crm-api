import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CommercialMasterStatus } from '../../../common/enums';

export class CreateCommercialCategoryDto {
  @ApiProperty({
    example: 'Healthcare & Medical Clinics',
    description: 'Category name (max 150 characters, immutable after creation)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({
    example: 'HEALTHCARE',
    description: 'Category unique code (max 50 characters, alphanumeric/dash, immutable)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @ApiPropertyOptional({
    example: 'Licensed medical, clinical, and health practitioner businesses',
    description: 'Optional description up to 500 characters',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    enum: CommercialMasterStatus,
    default: CommercialMasterStatus.ACTIVE,
  })
  @IsEnum(CommercialMasterStatus)
  @IsOptional()
  status?: CommercialMasterStatus;

  @ApiPropertyOptional({
    example: 'Temporarily disabled due to territory realignment',
    description: 'Required if status is INACTIVE (min 5 characters)',
  })
  @ValidateIf((o) => o.status === CommercialMasterStatus.INACTIVE)
  @IsNotEmpty({ message: 'Inactive reason is required when status is INACTIVE' })
  @MinLength(5, { message: 'Inactive reason must be at least 5 characters long' })
  @MaxLength(500)
  @IsOptional()
  inactiveReason?: string;
}
