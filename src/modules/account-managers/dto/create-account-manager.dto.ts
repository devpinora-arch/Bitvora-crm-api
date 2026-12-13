import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  IsEmail,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AccountManagerStatus } from '../../../common/enums';

export class CreateAccountManagerDto {
  @ApiProperty({ example: 'Rohan Sharma' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Account Manager Name is required' })
  @MinLength(2, { message: 'Name must be at least 2 characters long' })
  @MaxLength(150, { message: 'Name cannot exceed 150 characters' })
  name: string;

  @ApiProperty({ example: 'rohan.sharma@example.com' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'A valid email ID is required' })
  @IsNotEmpty({ message: 'Email ID is required' })
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: '9876543210' })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim()
      : typeof value === 'number'
      ? String(value)
      : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Mobile Number is required' })
  @Matches(/^[6-9]\d{9}$/, {
    message: 'Mobile Number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9',
  })
  mobileNumber: string;

  @ApiProperty({ example: '2026-03-15' })
  @IsString()
  @IsNotEmpty({ message: 'Joining Date is required' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Joining Date must be a valid date in YYYY-MM-DD format',
  })
  joiningDate: string;

  @ApiPropertyOptional({
    enum: AccountManagerStatus,
    default: AccountManagerStatus.ACTIVE,
  })
  @IsEnum(AccountManagerStatus, {
    message: 'Status must be ACTIVE or INACTIVE',
  })
  @IsOptional()
  status?: AccountManagerStatus = AccountManagerStatus.ACTIVE;

  @ApiPropertyOptional({ example: 'Initial creation on leave' })
  @ValidateIf((o) => o.status === AccountManagerStatus.INACTIVE)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Inactive reason must be text' })
  @IsNotEmpty({ message: 'Inactive reason is required when status is INACTIVE' })
  @MinLength(5, { message: 'Inactive reason must be at least 5 characters' })
  @MaxLength(500, { message: 'Inactive reason cannot exceed 500 characters' })
  inactiveReason?: string;

  @ApiPropertyOptional({ example: 'SecurePassword123!', minLength: 8 })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  password?: string;
}
