import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsDateString,
  IsNumber,
  IsEmail,
  IsUUID,
} from 'class-validator';
import { LeadCallOutcome } from '../../../common/enums';
import { IsIndianMobile } from '../../../common/decorators/is-indian-mobile.decorator';
import { IsValidEmail } from '../../../common/decorators/is-valid-email.decorator';

export class RecordCallDto {
  @ApiProperty({ enum: LeadCallOutcome, example: LeadCallOutcome.BUSY })
  @IsEnum(LeadCallOutcome)
  @IsNotEmpty()
  outcome: LeadCallOutcome;

  @ApiPropertyOptional({ example: 'Requested callback in the evening' })
  @IsString()
  @IsOptional()
  remarks?: string;

  @ApiPropertyOptional({
    example: '2026-10-09T10:00:00.000Z',
    description: 'Scheduled follow-up date for BUSY or NOT_ATTEND outcomes',
  })
  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  // Optional fields for INTERESTED conversion into Client
  @ApiPropertyOptional({ example: 'Dr. Ramesh Kumar' })
  @IsString()
  @IsOptional()
  contactPerson?: string;

  @ApiPropertyOptional({ example: 'contact@brightspark.com' })
  @IsOptional()
  @IsValidEmail({ message: 'Email must be a valid email address' })
  email?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsString()
  @IsOptional()
  @IsIndianMobile({ message: 'Phone must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9' })
  phone?: string;

  @ApiPropertyOptional({ example: 'Website Redesign & SEO' })
  @IsString()
  @IsOptional()
  interestedService?: string;

  @ApiPropertyOptional({ example: 'Requires responsive website and local SEO optimization' })
  @IsString()
  @IsOptional()
  requirement?: string;

  @ApiPropertyOptional({ example: 45000 })
  @IsNumber()
  @IsOptional()
  quotedAmount?: number;

  @ApiPropertyOptional({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Account Manager ID for INTERESTED conversion into Client',
  })
  @IsUUID('4')
  @IsOptional()
  accountManagerId?: string;
}
