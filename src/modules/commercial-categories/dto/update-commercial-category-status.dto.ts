import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CommercialMasterStatus } from '../../../common/enums';

export class UpdateCommercialCategoryStatusDto {
  @ApiProperty({
    enum: CommercialMasterStatus,
    example: CommercialMasterStatus.INACTIVE,
  })
  @IsEnum(CommercialMasterStatus)
  @IsNotEmpty()
  status: CommercialMasterStatus;

  @ApiPropertyOptional({
    example: 'Strategic operational pause for market segment re-structuring',
    description: 'Mandatory when transitioning to INACTIVE status (minimum 5 characters)',
  })
  @ValidateIf((o) => o.status === CommercialMasterStatus.INACTIVE)
  @IsNotEmpty({ message: 'A mandatory reason is required for category deactivation' })
  @MinLength(5, { message: 'Deactivation reason must be at least 5 characters long' })
  @MaxLength(500)
  @IsOptional()
  reason?: string;
}
