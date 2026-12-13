import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsOptional,
  IsEnum,
  IsArray,
  MaxLength,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TeamMemberRole {
  TENANT_ADMIN = 'TENANT_ADMIN',
  TENANT_MEMBER = 'TENANT_MEMBER',
}

export enum TeamMemberStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export class CreateTeamMemberDto {
  @ApiProperty({ description: 'Full name of the team member', maxLength: 150 })
  @IsString()
  @IsNotEmpty({ message: 'Full name is required' })
  @MaxLength(150, { message: 'Full name cannot exceed 150 characters' })
  name: string;

  @ApiProperty({ description: 'Unique login email ID' })
  @IsEmail({}, { message: 'A valid email address is required' })
  @IsNotEmpty({ message: 'Email address is required' })
  email: string;

  @ApiProperty({ description: 'Indian mobile number (10 digits)' })
  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  @Matches(/^(?:\+91|91)?[6-9]\d{9}$/, {
    message: 'Please provide a valid 10-digit Indian mobile number',
  })
  phone: string;

  @ApiPropertyOptional({ enum: TeamMemberStatus, default: TeamMemberStatus.ACTIVE })
  @IsOptional()
  @IsEnum(TeamMemberStatus, { message: 'Status must be ACTIVE or INACTIVE' })
  status?: TeamMemberStatus;

  @ApiProperty({ enum: TeamMemberRole, default: TeamMemberRole.TENANT_MEMBER })
  @IsEnum(TeamMemberRole, { message: 'Role must be TENANT_ADMIN or TENANT_MEMBER' })
  role: TeamMemberRole;

  @ApiPropertyOptional({ description: 'Array of authorized module permission codes' })
  @IsOptional()
  @IsArray({ message: 'Module access must be an array of permission codes' })
  @IsString({ each: true })
  moduleAccess?: string[];

  @ApiPropertyOptional({ description: 'Login password for team member', minLength: 8 })
  @IsOptional()
  @IsString()
  password?: string;
}
