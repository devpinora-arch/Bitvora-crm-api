import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class SetSettingDto {
  @ApiProperty({ example: 'scoring_weights' })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ example: { ratingWeight: 0.3, reviewWeight: 0.3, noWebsiteWeight: 0.4 } })
  @IsObject()
  @IsNotEmpty()
  value: Record<string, any>;

  @ApiPropertyOptional({ example: 'Configuration weights for lead scoring algorithm' })
  @IsString()
  @IsOptional()
  description?: string;
}
