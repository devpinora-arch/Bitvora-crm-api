import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ActivityType, ActivityStatus } from '../../../common/enums';

export class CreateActivityDto {
  @ApiProperty({ enum: ActivityType, example: ActivityType.CALL })
  @IsEnum(ActivityType)
  @IsNotEmpty()
  type: ActivityType;

  @ApiProperty({ example: 'Initial Discovery Call' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  leadId?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  clientId?: string;

  @ApiPropertyOptional({ example: '2026-10-10T11:00:00.000Z' })
  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @ApiPropertyOptional({ enum: ActivityStatus, default: ActivityStatus.SCHEDULED })
  @IsEnum(ActivityStatus)
  @IsOptional()
  status?: ActivityStatus = ActivityStatus.SCHEDULED;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  assignedTo?: string;

  @ApiPropertyOptional({ example: 'Agenda: Discuss digital marketing requirements.' })
  @IsString()
  @IsOptional()
  notes?: string;
}
