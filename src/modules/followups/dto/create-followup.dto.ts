import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { FollowupStatus } from '../../../common/enums';

export class CreateFollowupDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsNotEmpty()
  leadId: string;

  @ApiProperty({ example: 'CALLBACK_REQUESTED' })
  @IsString()
  @IsNotEmpty()
  reason: string;

  @ApiProperty({ example: '2026-10-09T14:30:00.000Z' })
  @IsDateString()
  @IsNotEmpty()
  scheduledAt: string;

  @ApiPropertyOptional({ enum: FollowupStatus, default: FollowupStatus.PENDING })
  @IsEnum(FollowupStatus)
  @IsOptional()
  status?: FollowupStatus = FollowupStatus.PENDING;

  @ApiPropertyOptional({ example: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  attemptNumber?: number = 1;

  @ApiPropertyOptional({ example: 'Decision maker was in surgery/meeting.' })
  @IsString()
  @IsOptional()
  remarks?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  assignedTo?: string;
}
