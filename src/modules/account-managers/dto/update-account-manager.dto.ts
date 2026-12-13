import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdateAccountManagerDto {
  @ApiPropertyOptional({ example: 'rohan.new@example.com' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'A valid email ID is required' })
  @IsOptional()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '9876543211' })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim()
      : typeof value === 'number'
      ? String(value)
      : value,
  )
  @IsString()
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, {
    message: 'Mobile Number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9',
  })
  mobileNumber?: string;
}
