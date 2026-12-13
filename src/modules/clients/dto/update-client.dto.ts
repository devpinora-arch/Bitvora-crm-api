import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ClientStatus } from '../../../common/enums';
import { IsIndianMobile } from '../../../common/decorators/is-indian-mobile.decorator';
import { IsValidEmail } from '../../../common/decorators/is-valid-email.decorator';

export class UpdateClientDto {
  @ApiPropertyOptional({ example: 'Dr. Ramesh Kumar' })
  @IsString()
  @IsOptional()
  contactPerson?: string;

  @ApiPropertyOptional({ example: 'ramesh@dentalclinic.com' })
  @IsOptional()
  @IsValidEmail({ message: 'Email must be a valid email address' })
  email?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsString()
  @IsOptional()
  @IsIndianMobile({ message: 'Phone must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9' })
  phone?: string;

  @ApiPropertyOptional({ example: 'Digital Marketing & Website Package' })
  @IsString()
  @IsOptional()
  interestedService?: string;

  @ApiPropertyOptional({ example: 'Requires appointment booking website with SEO' })
  @IsString()
  @IsOptional()
  requirement?: string;

  @ApiPropertyOptional({ example: 50000 })
  @IsNumber()
  @IsOptional()
  quotedAmount?: number;

  @ApiPropertyOptional({ example: 45000 })
  @IsNumber()
  @IsOptional()
  finalAmount?: number;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  assignedTo?: string;

  @ApiPropertyOptional({ enum: ClientStatus })
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      const upper = value.trim().toUpperCase();
      if (upper === 'CANCELLED_CLIENT') return ClientStatus.CANCELLED_BY_CLIENT;
      if (upper === 'CANCELLED_BTS') return ClientStatus.CANCELLED_BY_BTS;
      return upper;
    }
    return value;
  })
  @IsEnum(ClientStatus)
  @IsOptional()
  status?: ClientStatus;

  @ApiPropertyOptional({ example: 'Client requested postponement to next quarter' })
  @IsString()
  @IsOptional()
  statusReason?: string;

  @ApiPropertyOptional({ example: '2026-10-15' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-15' })
  @IsDateString()
  @IsOptional()
  expectedCompletionDate?: string;

  @ApiPropertyOptional({ example: '2026-11-20' })
  @IsDateString()
  @IsOptional()
  completedDate?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  accountManagerId?: string;
}
