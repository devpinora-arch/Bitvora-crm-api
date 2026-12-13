import {
  IsUUID,
  IsNotEmpty,
  IsEnum,
  IsNumber,
  Min,
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsISO8601,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '../../../common/enums';

export class SubmitManualPaymentDto {
  @ApiProperty({ description: 'The invoice ID being paid', example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsNotEmpty()
  invoiceId: string;

  @ApiProperty({
    description: 'Payment method used',
    enum: [PaymentMethod.MANUAL_UPI, PaymentMethod.BANK_TRANSFER],
    example: PaymentMethod.MANUAL_UPI,
  })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiProperty({ description: 'Amount paid in INR', example: 778.8 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1.0)
  amount: number;

  @ApiProperty({ description: 'Bank UTR or Transaction Reference number', example: 'UTR20261022091823' })
  @IsString()
  @MinLength(6)
  @MaxLength(50)
  @IsNotEmpty()
  referenceNumber: string;

  @ApiProperty({ description: 'Date and time when payment was made (ISO 8601)', example: '2026-10-22T10:00:00.000Z' })
  @IsISO8601()
  @IsNotEmpty()
  paymentDate: string;

  @ApiPropertyOptional({ description: 'Additional notes or remarks', example: 'Paid via HDFC mobile app' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'Secure reference or filename to uploaded payment proof screenshot' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  paymentProofReference?: string;

  @ApiPropertyOptional({ description: 'Receiving UPI VPA address that was paid' })
  @IsString()
  @IsOptional()
  @MaxLength(150)
  receivingVpa?: string;

  @ApiPropertyOptional({ description: 'Whether this payment is for an isolated test invoice', example: false })
  @IsOptional()
  isTest?: boolean;
}
