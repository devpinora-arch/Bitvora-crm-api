import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TeamMemberStatus } from './create-team-member.dto';

export class UpdateTeamMemberStatusDto {
  @ApiProperty({ enum: TeamMemberStatus, description: 'Target status (ACTIVE or INACTIVE)' })
  @IsEnum(TeamMemberStatus, { message: 'Status must be ACTIVE or INACTIVE' })
  status: TeamMemberStatus;

  @ApiPropertyOptional({ description: 'Mandatory reason when deactivating a team member', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Reason cannot exceed 500 characters' })
  reason?: string;
}
