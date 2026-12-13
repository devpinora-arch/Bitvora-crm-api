import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CommercialMasterStatus } from '../../../common/enums';

export class CreateCommercialNicheDto {
  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Parent Commercial Category UUID (must be active)',
  })
  @IsUUID('4', { message: 'Parent Category ID must be a valid UUID' })
  @IsNotEmpty()
  categoryId: string;

  @ApiProperty({
    example: 'Dental Clinics & Orthodontics',
    description: 'Niche name (max 150 characters, unique within parent category, immutable)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({
    example: 'DENTAL_CLINICS',
    description: 'Niche code (max 50 characters, unique within parent category, immutable)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @ApiPropertyOptional({
    example: 'Independent and multispecialty dental clinics and orthodontists',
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
    example: 'Temporarily disabled niche pending compliance guidelines',
    description: 'Required if status is INACTIVE (min 5 characters)',
  })
  @ValidateIf((o) => o.status === CommercialMasterStatus.INACTIVE)
  @IsNotEmpty({ message: 'Inactive reason is required when status is INACTIVE' })
  @MinLength(5, { message: 'Inactive reason must be at least 5 characters long' })
  @MaxLength(500)
  @IsOptional()
  inactiveReason?: string;
}
