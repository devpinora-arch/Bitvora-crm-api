import {
  IsString,
  IsEmail,
  IsOptional,
  IsEnum,
  IsArray,
  Matches,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TeamMemberRole } from './create-team-member.dto';

export class UpdateTeamMemberDto {
  @ApiPropertyOptional({ description: 'Unique login email ID' })
  @IsOptional()
  @IsEmail({}, { message: 'A valid email address is required' })
  email?: string;

  @ApiPropertyOptional({ description: 'Indian mobile number (10 digits)' })
  @IsOptional()
  @IsString()
  @Matches(/^(?:\+91|91)?[6-9]\d{9}$/, {
    message: 'Please provide a valid 10-digit Indian mobile number',
  })
  phone?: string;

  @ApiPropertyOptional({ enum: TeamMemberRole })
  @IsOptional()
  @IsEnum(TeamMemberRole, { message: 'Role must be TENANT_ADMIN or TENANT_MEMBER' })
  role?: TeamMemberRole;

  @ApiPropertyOptional({ description: 'Array of authorized module permission codes' })
  @IsOptional()
  @IsArray({ message: 'Module access must be an array of permission codes' })
  @IsString({ each: true })
  moduleAccess?: string[];
}
