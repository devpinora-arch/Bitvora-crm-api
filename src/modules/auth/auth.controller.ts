import {
  Controller,
  Post,
  Get,
  Put,
  Body,
  Ip,
  Query,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh.dto';
import { AuthResponseDto, RefreshResponseDto, UserProfileDto } from './dto/auth-response.dto';
import { Public } from '../../common/decorators/public.decorator';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EmailVerificationService } from './services/email-verification.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email ownership via one-time secure token' })
  async verifyEmail(@Body() body: { token: string }) {
    return this.emailVerificationService.verifyEmail(body.token);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend email verification link with rate limiting' })
  async resendVerification(@Body() body: { email: string }) {
    return this.emailVerificationService.resendVerification(body.email);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiResponse({ status: 200, description: 'User authenticated successfully', type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid credentials or inactive account' })
  async login(
    @Body() loginDto: LoginDto,
    @Headers('user-agent') userAgent: string,
    @Ip() ipAddress: string,
  ): Promise<AuthResponseDto> {
    return this.authService.login(loginDto, userAgent, ipAddress);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token using a valid refresh token' })
  @ApiResponse({ status: 200, description: 'Token refreshed successfully', type: RefreshResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid, revoked or expired refresh token' })
  async refresh(
    @Body() refreshTokenDto: RefreshTokenDto,
    @Headers('user-agent') userAgent: string,
    @Ip() ipAddress: string,
  ): Promise<RefreshResponseDto> {
    return this.authService.refreshToken(refreshTokenDto.refreshToken, userAgent, ipAddress);
  }

  @Public()
  @Get('invitation')
  @ApiOperation({ summary: 'Validate invitation token for team member setup' })
  async validateInvitation(@Query('token') token: string) {
    return this.authService.validateInvitation(token);
  }

  @Public()
  @Post('activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set password and activate member account via invitation' })
  async activateAccount(@Body() body: { token: string; password: string }) {
    return this.authService.activateAccount(body.token, body.password);
  }

  @Post('logout')
  @SkipBillingCheck()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log out current session or all sessions' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  async logout(
    @CurrentUser('id') userId: string,
    @Body() body?: Partial<RefreshTokenDto>,
  ): Promise<{ success: boolean }> {
    return this.authService.logout(userId, body?.refreshToken);
  }

  @Get('me')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile with roles and permissions' })
  @ApiResponse({ status: 200, description: 'Current user profile', type: UserProfileDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getMe(@CurrentUser('id') userId: string): Promise<UserProfileDto> {
    return this.authService.getMe(userId);
  }

  @Put('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update current user profile' })
  @ApiResponse({ status: 200, description: 'Profile updated successfully', type: UserProfileDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() body: { firstName?: string; lastName?: string; phone?: string; email?: string },
  ): Promise<UserProfileDto> {
    return this.authService.updateProfile(userId, body);
  }

  @Put('password')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change current user password' })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({ status: 401, description: 'Current password incorrect or unauthorized' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() body: { currentPassword: string; newPassword: string },
  ): Promise<{ success: boolean; message: string }> {
    return this.authService.changePassword(userId, body.currentPassword, body.newPassword);
  }
}

