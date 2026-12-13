import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AccountManagerStatus } from '../../../common/enums';

export class UpdateAccountManagerStatusDto {
  @ApiProperty({
    enum: AccountManagerStatus,
    example: AccountManagerStatus.INACTIVE,
  })
  @IsEnum(AccountManagerStatus, {
    message: 'Status must be ACTIVE or INACTIVE',
  })
  @IsNotEmpty({ message: 'Status is required' })
  status: AccountManagerStatus;

  @ApiPropertyOptional({ example: 'Extended medical leave / sabbatical' })
  @ValidateIf((o) => o.status === AccountManagerStatus.INACTIVE)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Reason must be a valid string' })
  @IsNotEmpty({ message: 'Reason is mandatory when deactivating' })
  @MinLength(5, { message: 'Reason must be at least 5 characters' })
  @MaxLength(500, { message: 'Reason cannot exceed 500 characters' })
  reason?: string;
}
