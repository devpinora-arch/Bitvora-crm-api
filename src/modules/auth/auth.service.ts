import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, IsNull } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User } from '../users/entities/user.entity';
import { AuthSession } from './entities/auth-session.entity';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto, RefreshResponseDto, UserProfileDto } from './dto/auth-response.dto';
import { RoleCode, TenantStatus } from '../../common/enums';
import { VendorBillingAccessService } from '../billing/services/vendor-billing-access.service';
import { isIndianMobile, cleanIndianMobile } from '../../common/utils/indian-mobile-validator';
import { isValidEmail, normalizeEmail } from '../../common/utils/email-validator';
import { EmailVerificationService } from './services/email-verification.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(AuthSession)
    private readonly sessionRepository: Repository<AuthSession>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly vendorBillingAccessService: VendorBillingAccessService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async validateUser(email: string, pass: string): Promise<User | null> {
    const normalizedEmail = email ? email.toLowerCase().trim() : '';
    this.logger.log(`[AUTH-DIAG] Validating user: email=${normalizedEmail}`);

    const user = await this.userRepository.findOne({
      where: { email: normalizedEmail },
      relations: [
        'tenant',
        'permissions',
        'permissions.permission',
        'user_roles',
        'user_roles.role',
        'user_roles.role.role_permissions',
        'user_roles.role.role_permissions.permission',
      ],
    });

    if (!user) {
      this.logger.warn(`[AUTH-DIAG] User lookup failed: no record found for email=${normalizedEmail}`);
      return null;
    }
    this.logger.log(`[AUTH-DIAG] User found: id=${user.id}, is_active=${user.is_active}, is_email_verified=${user.is_email_verified}`);

    if (!user.is_active) {
      this.logger.warn(`[AUTH-DIAG] User account disabled: id=${user.id}`);
      throw new UnauthorizedException('User account has been disabled');
    }

    const isSuperAdmin = user.user_roles?.some(
      (ur) => ur.role?.code === RoleCode.SUPER_ADMIN,
    );
    const assignedRoleCodes = user.user_roles?.map((ur) => ur.role?.code).filter(Boolean) || [];
    this.logger.log(`[AUTH-DIAG] Role resolution: isSuperAdmin=${Boolean(isSuperAdmin)}, roles=[${assignedRoleCodes.join(', ')}]`);

    if (!isSuperAdmin && user.tenant && user.tenant.status !== TenantStatus.ACTIVE) {
      this.logger.warn(`[AUTH-DIAG] Vendor inactive for tenant=${user.tenant?.id}`);
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'VENDOR_INACTIVE',
        error: 'Forbidden',
        message: 'Conctact to Admin',
      });
    }

    if (!user.password_hash) {
      this.logger.warn(`[AUTH-DIAG] User has no password hash: id=${user.id}`);
      throw new UnauthorizedException(
        'Account is not yet activated. Please use the invitation link to set your password.',
      );
    }

    const hashFormatValid =
      typeof user.password_hash === 'string' &&
      (user.password_hash.startsWith('$2a$') ||
        user.password_hash.startsWith('$2b$') ||
        user.password_hash.startsWith('$2y$')) &&
      user.password_hash.length === 60;
    this.logger.log(`[AUTH-DIAG] Stored hash check: formatValid=${hashFormatValid}, length=${user.password_hash?.length}`);

    const isMatch = await bcrypt.compare(pass, user.password_hash);
    this.logger.log(`[AUTH-DIAG] Password verification result: isMatch=${isMatch}`);
    if (!isMatch) {
      this.logger.warn(`[AUTH-DIAG] Password mismatch for user=${user.email}`);
      return null;
    }

    const enforceEmailVerification =
      this.configService.get<string>('AUTH_ENFORCE_EMAIL_VERIFICATION') === 'true' ||
      process.env.AUTH_ENFORCE_EMAIL_VERIFICATION === 'true';

    if (enforceEmailVerification && !isSuperAdmin && !user.is_email_verified) {
      throw new UnauthorizedException('Please verify your email address before logging in.');
    }

    return user;
  }

  private extractRolesAndPermissions(user: User): { roles: string[]; permissions: string[] } {
    const roles: string[] = [];
    const permissionsSet = new Set<string>();

    if (user.user_roles) {
      for (const ur of user.user_roles) {
        if (ur.role && ur.role.is_active) {
          roles.push(ur.role.code);
          if (ur.role.role_permissions) {
            for (const rp of ur.role.role_permissions) {
              if (rp.permission) {
                permissionsSet.add(rp.permission.code);
              }
            }
          }
        }
      }
    }

    if (user.permissions) {
      for (const up of user.permissions) {
        if (up.permission?.code) {
          permissionsSet.add(up.permission.code);
        } else if ((up as any).permission_code) {
          permissionsSet.add((up as any).permission_code);
        }
      }
    }

    // Bidirectional alias mapping for consistent frontend and backend authorization
    if (permissionsSet.has('commercial_master.view')) {
      permissionsSet.add('commercial_categories.view');
    }
    if (permissionsSet.has('commercial_categories.view')) {
      permissionsSet.add('commercial_master.view');
    }
    if (permissionsSet.has('follow_back.view')) {
      permissionsSet.add('followups.view');
    }
    if (permissionsSet.has('followups.view')) {
      permissionsSet.add('follow_back.view');
    }

    return {
      roles,
      permissions: Array.from(permissionsSet),
    };
  }

  private buildUserProfile(
    user: User,
    roles: string[],
    permissions: string[],
    billingAccess?: any,
  ): UserProfileDto {
    return {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      phone: user.phone || null,
      isActive: user.is_active,
      roles,
      permissions,
      lastLoginAt: user.last_login_at,
      tenantId: user.tenant_id || null,
      tenantName: user.tenant ? user.tenant.business_name : null,
      billingAccess: billingAccess ?? null,
      isEmailVerified: user.is_email_verified ?? true,
      unverifiedNewEmail: user.unverified_new_email || null,
    };
  }

  async login(loginDto: LoginDto, userAgent?: string, ipAddress?: string): Promise<AuthResponseDto> {
    const user = await this.validateUser(loginDto.email, loginDto.password);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const { roles, permissions } = this.extractRolesAndPermissions(user);

    const payload = {
      sub: user.id,
      email: user.email,
      roles,
      permissions,
      tenantId: user.tenant_id,
    };

    const accessSecret =
      this.configService.get<string>('jwt.accessSecret') ||
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      process.env.JWT_ACCESS_SECRET ||
      'pinora_jwt_access_secret_dev_key';

    const accessExpiresIn =
      this.configService.get<string>('jwt.accessExpiresIn') ||
      this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ||
      '15m';

    const refreshSecret =
      this.configService.get<string>('jwt.refreshSecret') ||
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      process.env.JWT_REFRESH_SECRET ||
      'pinora_jwt_refresh_secret_dev_key';

    const refreshExpiresIn =
      this.configService.get<string>('jwt.refreshExpiresIn') ||
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ||
      '7d';

    const accessToken = this.jwtService.sign(payload, {
      secret: accessSecret,
      expiresIn: accessExpiresIn as any,
    });

    const refreshToken = this.jwtService.sign(
      { sub: user.id },
      {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn as any,
      },
    );

    // Parse refresh expiration date
    const decodedRefresh = this.jwtService.decode(refreshToken) as { exp?: number };
    const expiresAt = decodedRefresh?.exp
      ? new Date(decodedRefresh.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // Store hashed refresh token session
    const session = this.sessionRepository.create({
      user_id: user.id,
      refresh_token_hash: this.hashToken(refreshToken),
      expires_at: expiresAt,
      user_agent: userAgent || null,
      ip_address: ipAddress || null,
    });
    await this.sessionRepository.save(session);

    // Update last_login_at
    user.last_login_at = new Date();
    await this.userRepository.save(user);

    const billingAccess = await this.vendorBillingAccessService.evaluateAccess(
      user.id,
      user.tenant_id,
    );

    return {
      user: this.buildUserProfile(user, roles, permissions, billingAccess),
      accessToken,
      refreshToken,
    };
  }

  private async issueTokensForUser(
    userId: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<RefreshResponseDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'tenant',
        'permissions',
        'user_roles',
        'user_roles.role',
        'user_roles.role.role_permissions',
        'user_roles.role.role_permissions.permission',
      ],
    });

    if (!user || !user.is_active) {
      throw new UnauthorizedException('User is inactive or not found');
    }

    const isSuperAdmin = user.user_roles?.some(
      (ur) => ur.role?.code === RoleCode.SUPER_ADMIN,
    );

    if (!isSuperAdmin && user.tenant && user.tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'VENDOR_INACTIVE',
        error: 'Forbidden',
        message: 'Conctact to Admin',
      });
    }

    const { roles, permissions } = this.extractRolesAndPermissions(user);

    const payload = {
      sub: user.id,
      email: user.email,
      roles,
      permissions,
      tenantId: user.tenant_id,
    };

    const accessSecret =
      this.configService.get<string>('jwt.accessSecret') ||
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      process.env.JWT_ACCESS_SECRET ||
      'pinora_jwt_access_secret_dev_key';

    const accessExpiresIn =
      this.configService.get<string>('jwt.accessExpiresIn') ||
      this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ||
      '15m';

    const refreshSecret =
      this.configService.get<string>('jwt.refreshSecret') ||
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      process.env.JWT_REFRESH_SECRET ||
      'pinora_jwt_refresh_secret_dev_key';

    const refreshExpiresIn =
      this.configService.get<string>('jwt.refreshExpiresIn') ||
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ||
      '7d';

    const newAccessToken = this.jwtService.sign(payload, {
      secret: accessSecret,
      expiresIn: accessExpiresIn as any,
    });

    const newRefreshToken = this.jwtService.sign(
      { sub: user.id },
      {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn as any,
      },
    );

    const decodedNewRefresh = this.jwtService.decode(newRefreshToken) as { exp?: number };
    const expiresAt = decodedNewRefresh?.exp
      ? new Date(decodedNewRefresh.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const newSession = this.sessionRepository.create({
      user_id: user.id,
      refresh_token_hash: this.hashToken(newRefreshToken),
      expires_at: expiresAt,
      user_agent: userAgent || null,
      ip_address: ipAddress || null,
    });
    await this.sessionRepository.save(newSession);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  async refreshToken(
    refreshTokenStr: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<RefreshResponseDto> {
    const refreshSecret =
      this.configService.get<string>('jwt.refreshSecret') ||
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      process.env.JWT_REFRESH_SECRET ||
      'pinora_jwt_refresh_secret_dev_key';

    let decoded: { sub: string };

    try {
      decoded = this.jwtService.verify(refreshTokenStr, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const tokenHash = this.hashToken(refreshTokenStr);
    const session = await this.sessionRepository.findOne({
      where: {
        user_id: decoded.sub,
        refresh_token_hash: tokenHash,
        revoked_at: IsNull(),
        expires_at: MoreThan(new Date()),
      },
    });

    if (!session) {
      // Check if session was revoked within 30s grace period due to concurrent in-flight requests
      const recentSession = await this.sessionRepository.findOne({
        where: {
          user_id: decoded.sub,
          refresh_token_hash: tokenHash,
          expires_at: MoreThan(new Date()),
        },
      });

      if (
        recentSession &&
        recentSession.revoked_at &&
        Date.now() - new Date(recentSession.revoked_at).getTime() < 30000
      ) {
        return this.issueTokensForUser(decoded.sub, userAgent, ipAddress);
      }

      throw new UnauthorizedException('Refresh session revoked or expired');
    }

    // Revoke old session (token rotation)
    session.revoked_at = new Date();
    await this.sessionRepository.save(session);

    return this.issueTokensForUser(decoded.sub, userAgent, ipAddress);
  }

  async logout(userId: string, refreshTokenStr?: string): Promise<{ success: boolean }> {
    if (refreshTokenStr) {
      const tokenHash = this.hashToken(refreshTokenStr);
      await this.sessionRepository.update(
        { user_id: userId, refresh_token_hash: tokenHash },
        { revoked_at: new Date() },
      );
    } else {
      await this.sessionRepository.update(
        { user_id: userId, revoked_at: IsNull() },
        { revoked_at: new Date() },
      );
    }
    return { success: true };
  }

  async getMe(userId: string): Promise<UserProfileDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'tenant',
        'permissions',
        'user_roles',
        'user_roles.role',
        'user_roles.role.role_permissions',
        'user_roles.role.role_permissions.permission',
      ],
    });

    if (!user || !user.is_active) {
      throw new UnauthorizedException('User not found or account disabled');
    }

    const isSuperAdmin = user.user_roles?.some(
      (ur) => ur.role?.code === RoleCode.SUPER_ADMIN,
    );

    if (!isSuperAdmin && user.tenant && user.tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'VENDOR_INACTIVE',
        error: 'Forbidden',
        message: 'Conctact to Admin',
      });
    }

    const { roles, permissions } = this.extractRolesAndPermissions(user);
    const billingAccess = await this.vendorBillingAccessService.evaluateAccess(
      user.id,
      user.tenant_id,
    );
    return this.buildUserProfile(user, roles, permissions, billingAccess);
  }

  async updateProfile(
    userId: string,
    data: { firstName?: string; lastName?: string; phone?: string; email?: string },
  ): Promise<UserProfileDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'tenant',
        'permissions',
        'user_roles',
        'user_roles.role',
        'user_roles.role.role_permissions',
        'user_roles.role.role_permissions.permission',
      ],
    });

    if (!user || !user.is_active) {
      throw new UnauthorizedException('User not found or account disabled');
    }

    if (data.firstName !== undefined) user.first_name = data.firstName;
    if (data.lastName !== undefined) user.last_name = data.lastName;

    if (data.phone !== undefined) {
      if (data.phone) {
        if (!isIndianMobile(data.phone)) {
          throw new BadRequestException(
            'Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9',
          );
        }
        user.phone = cleanIndianMobile(data.phone);
      } else {
        user.phone = null as any;
      }
    }

    if (data.email !== undefined && data.email !== user.email) {
      if (!isValidEmail(data.email)) {
        throw new BadRequestException('Invalid email address format');
      }
      const normalizedNewEmail = normalizeEmail(data.email);
      if (normalizedNewEmail !== user.email) {
        const existing = await this.userRepository.findOne({ where: { email: normalizedNewEmail } });
        if (existing && existing.id !== user.id) {
          throw new BadRequestException('Email address is already in use');
        }
        user.unverified_new_email = normalizedNewEmail;
        await this.emailVerificationService.sendVerificationLink(user, normalizedNewEmail);
      }
    }

    await this.userRepository.save(user);

    const { roles, permissions } = this.extractRolesAndPermissions(user);
    const billingAccess = await this.vendorBillingAccessService.evaluateAccess(
      user.id,
      user.tenant_id,
    );
    return this.buildUserProfile(user, roles, permissions, billingAccess);
  }

  async changePassword(userId: string, currentPass: string, newPass: string): Promise<{ success: boolean; message: string }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });

    if (!user || !user.is_active) {
      throw new UnauthorizedException('User not found or account disabled');
    }

    if (!user.password_hash) {
      throw new UnauthorizedException('Password not set. Please activate your account first.');
    }

    const isMatch = await bcrypt.compare(currentPass, user.password_hash);
    if (!isMatch) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const salt = await bcrypt.genSalt(10);
    user.password_hash = await bcrypt.hash(newPass, salt);
    await this.userRepository.save(user);

    // Revoke previous sessions on password change
    await this.sessionRepository.update(
      { user_id: userId, revoked_at: IsNull() },
      { revoked_at: new Date() },
    );

    return { success: true, message: 'Password changed successfully. Please log in again.' };
  }

  async validateInvitation(token: string): Promise<{ valid: boolean; email: string; name: string }> {
    if (!token || !token.trim()) {
      throw new BadRequestException('Invitation token is required');
    }

    const tokenHash = this.hashToken(token.trim());
    const user = await this.userRepository.findOne({
      where: { invitation_token_hash: tokenHash },
      relations: ['tenant'],
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired invitation token');
    }

    if (user.invitation_expires_at && new Date() > user.invitation_expires_at) {
      throw new BadRequestException('Invitation token has expired. Please request a new invitation.');
    }

    return {
      valid: true,
      email: user.email,
      name: `${user.first_name} ${user.last_name || ''}`.trim(),
    };
  }

  async activateAccount(token: string, password: string): Promise<{ success: boolean; message: string }> {
    if (!token || !token.trim()) {
      throw new BadRequestException('Invitation token is required');
    }

    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long');
    }

    const tokenHash = this.hashToken(token.trim());
    const user = await this.userRepository.findOne({
      where: { invitation_token_hash: tokenHash },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired invitation token');
    }

    if (user.invitation_expires_at && new Date() > user.invitation_expires_at) {
      throw new BadRequestException('Invitation token has expired. Please request a new invitation.');
    }

    const salt = await bcrypt.genSalt(10);
    user.password_hash = await bcrypt.hash(password, salt);
    user.invitation_token_hash = null;
    user.invitation_expires_at = null;
    user.activated_at = new Date();
    user.is_active = true;

    await this.userRepository.save(user);

    return {
      success: true,
      message: 'Account activated successfully. You can now log in with your email and password.',
    };
  }
}
