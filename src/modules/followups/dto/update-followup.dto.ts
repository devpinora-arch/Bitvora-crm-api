import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { FollowupStatus } from '../../../common/enums';

export class UpdateFollowupDto {
  @ApiPropertyOptional({ example: '2026-10-10T10:00:00.000Z' })
  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @ApiPropertyOptional({ enum: FollowupStatus })
  @IsEnum(FollowupStatus)
  @IsOptional()
  status?: FollowupStatus;

  @ApiPropertyOptional({ example: 2 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  attemptNumber?: number;

  @ApiPropertyOptional({ example: 'Follow up completed successfully.' })
  @IsString()
  @IsOptional()
  remarks?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  assignedTo?: string;
}
