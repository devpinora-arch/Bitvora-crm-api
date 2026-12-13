import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class QueryVendorDto {
  @ApiPropertyOptional({ example: 1, default: 1, description: 'Page number (>= 1)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ example: 10, default: 10, description: 'Maximum vendors per page (default 10)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  limit?: number = 10;

  @ApiPropertyOptional({ example: 'Indiranagar', description: 'Search vendor business name, code, email, or phone' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ example: 'ACTIVE', description: 'Filter by vendor status (ACTIVE, INACTIVE, PENDING_SETUP, or ALL)' })
  @IsString()
  @IsOptional()
  status?: string;
}
