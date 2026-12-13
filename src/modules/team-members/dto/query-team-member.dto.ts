import { IsOptional, IsString, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryTeamMemberDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Filter by status: ALL, ACTIVE, INACTIVE', default: 'ALL' })
  @IsOptional()
  @IsString()
  status?: string = 'ALL';

  @ApiPropertyOptional({ description: 'Search by Name, Email, or Phone' })
  @IsOptional()
  @IsString()
  search?: string;
}
