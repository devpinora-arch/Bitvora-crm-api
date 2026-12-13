import {
  IsEnum,
  IsNotEmpty,
  IsString,
  IsOptional,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentStatus } from '../../../common/enums';

export class ReconcilePaymentDto {
  @ApiProperty({
    description: 'Reconciliation decision',
    enum: [PaymentStatus.VERIFIED, PaymentStatus.REJECTED],
    example: PaymentStatus.VERIFIED,
  })
  @IsEnum(PaymentStatus)
  @IsNotEmpty()
  status: PaymentStatus;

  @ApiPropertyOptional({
    description: 'Reason for rejection (mandatory if status is REJECTED)',
    example: 'UTR not found in official bank account statement',
  })
  @ValidateIf((o) => o.status === PaymentStatus.REJECTED)
  @IsString()
  @IsNotEmpty({ message: 'Rejection reason is required when rejecting a payment' })
  @MaxLength(500)
  rejectionReason?: string;

  @ApiPropertyOptional({ description: 'Internal admin reconciliation notes', example: 'Verified against HDFC statement txn #8291' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'Independently verified credited amount in bank account', example: 778.8 })
  @IsOptional()
  verifiedAmount?: number;
}
