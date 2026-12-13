import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { FollowupStatus } from '../../../common/enums';

export class QueryFollowupDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  limit?: number = 20;

  @ApiPropertyOptional({ enum: FollowupStatus })
  @IsEnum(FollowupStatus)
  @IsOptional()
  status?: FollowupStatus;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  assignedTo?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  leadId?: string;

  @ApiPropertyOptional({ enum: ['today', 'upcoming', 'overdue'] })
  @IsEnum(['today', 'upcoming', 'overdue'])
  @IsOptional()
  queue?: 'today' | 'upcoming' | 'overdue';

  @ApiPropertyOptional({
    description: 'Filter followups by Lead Commercial Category UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID('4')
  @IsOptional()
  commercialCategoryId?: string;

  @ApiPropertyOptional({
    description: 'Filter followups by Lead Commercial Niche UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID('4')
  @IsOptional()
  commercialNicheId?: string;
}

