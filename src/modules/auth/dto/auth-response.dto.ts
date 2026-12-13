import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserProfileDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  id: string;

  @ApiProperty({ example: 'admin@pinora.local' })
  email: string;

  @ApiProperty({ example: 'Super' })
  firstName: string;

  @ApiProperty({ example: 'Admin', nullable: true })
  lastName: string | null;

  @ApiProperty({ example: '9876543210', nullable: true })
  phone?: string | null;

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiProperty({ example: ['SUPER_ADMIN'] })
  roles: string[];

  @ApiProperty({ example: ['leads.view', 'leads.create'] })
  permissions: string[];

  @ApiProperty({ example: '2026-10-08T08:00:00.000Z', nullable: true })
  lastLoginAt: Date | null;

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000001', nullable: true })
  tenantId?: string | null;

  @ApiProperty({ example: 'Pinora Core', nullable: true })
  tenantName?: string | null;

  @ApiPropertyOptional({ description: 'Vendor billing and subscription access state' })
  billingAccess?: any;

  @ApiPropertyOptional({ example: true })
  isEmailVerified?: boolean;

  @ApiPropertyOptional({ example: null, nullable: true })
  unverifiedNewEmail?: string | null;
}

export class AuthResponseDto {
  @ApiProperty({ type: () => UserProfileDto })
  user: UserProfileDto;

  @ApiProperty({ description: 'Short-lived JWT access token' })
  accessToken: string;

  @ApiProperty({ description: 'Long-lived JWT refresh token' })
  refreshToken: string;
}

export class RefreshResponseDto {
  @ApiProperty({ description: 'New JWT access token' })
  accessToken: string;

  @ApiProperty({ description: 'New JWT refresh token' })
  refreshToken: string;
}
