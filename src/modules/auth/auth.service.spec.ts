import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { AuthSession } from './entities/auth-session.entity';
import { RoleCode } from '../../common/enums';
import { VendorBillingAccessService } from '../billing/services/vendor-billing-access.service';
import { EmailVerificationService } from './services/email-verification.service';

describe('AuthService', () => {
  let service: AuthService;
  let userRepoMock: any;
  let sessionRepoMock: any;
  let jwtServiceMock: any;
  let configServiceMock: any;
  let vendorBillingAccessServiceMock: any;
  let emailVerificationServiceMock: any;

  const mockUser: Partial<User> = {
    id: 'user-uuid-1',
    email: 'admin@pinora.local',
    first_name: 'Super',
    last_name: 'Admin',
    is_active: true,
    password_hash: '', // will be set in beforeEach
    user_roles: [
      {
        user_id: 'user-uuid-1',
        role_id: 'role-uuid-1',
        created_at: new Date(),
        user: null as any,
        role: {
          id: 'role-uuid-1',
          name: 'Super Administrator',
          code: RoleCode.SUPER_ADMIN,
          description: null,
          is_system: true,
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
          user_roles: [],
          role_permissions: [
            {
              role_id: 'role-uuid-1',
              permission_id: 'perm-uuid-1',
              created_at: new Date(),
              role: null as any,
              permission: {
                id: 'perm-uuid-1',
                module: 'leads',
                action: 'view',
                code: 'leads.view',
                description: null,
                created_at: new Date(),
                role_permissions: [],
              },
            },
          ],
        },
      },
    ],
    sessions: [],
    created_at: new Date(),
    updated_at: new Date(),
    last_login_at: null,
  };

  beforeEach(async () => {
    mockUser.password_hash = await bcrypt.hash('Admin@Pinora2026', 10);

    userRepoMock = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where.email === 'admin@pinora.local' || where.id === 'user-uuid-1') {
          return Promise.resolve({ ...mockUser });
        }
        return Promise.resolve(null);
      }),
      save: jest.fn().mockImplementation((u) => Promise.resolve(u)),
    };

    sessionRepoMock = {
      create: jest.fn().mockImplementation((s) => ({ ...s, id: 'session-uuid-1' })),
      save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    jwtServiceMock = {
      sign: jest.fn().mockReturnValue('mocked.jwt.token'),
      decode: jest.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 }),
      verify: jest.fn(),
    };

    configServiceMock = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'jwt.accessSecret') return 'access-secret';
        if (key === 'jwt.accessExpiresIn') return '15m';
        if (key === 'jwt.refreshSecret') return 'refresh-secret';
        if (key === 'jwt.refreshExpiresIn') return '7d';
        return null;
      }),
    };

    vendorBillingAccessServiceMock = {
      evaluateAccess: jest.fn().mockResolvedValue({
        tenantId: null,
        accessState: 'FULL_ACCESS',
        reasonCode: 'SUPER_ADMIN_EXEMPT',
        subscriptionStatus: 'ACTIVE',
        outstandingAmount: 0,
        canAccessCrm: true,
        canViewBilling: true,
        canSubmitPayment: true,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin: false,
      }),
      invalidateCache: jest.fn(),
    };

    emailVerificationServiceMock = {
      sendVerificationLink: jest.fn().mockResolvedValue(undefined),
      verifyEmail: jest.fn().mockResolvedValue(true),
      resendVerification: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: userRepoMock },
        { provide: getRepositoryToken(AuthSession), useValue: sessionRepoMock },
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: VendorBillingAccessService, useValue: vendorBillingAccessServiceMock },
        { provide: EmailVerificationService, useValue: emailVerificationServiceMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('login', () => {
    it('should successfully log in with valid credentials and return access/refresh tokens without password_hash', async () => {
      const result = await service.login({
        email: 'admin@pinora.local',
        password: 'Admin@Pinora2026',
      });

      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mocked.jwt.token');
      expect(result.refreshToken).toBe('mocked.jwt.token');
      expect(result.user).toBeDefined();
      expect(result.user.email).toBe('admin@pinora.local');
      expect(result.user.roles).toContain(RoleCode.SUPER_ADMIN);
      expect(result.user.permissions).toContain('leads.view');
      expect((result.user as any).password_hash).toBeUndefined();
      expect(sessionRepoMock.save).toHaveBeenCalled();
    });

    it('should reject invalid password with UnauthorizedException', async () => {
      await expect(
        service.login({
          email: 'admin@pinora.local',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should reject non-existent user with UnauthorizedException', async () => {
      await expect(
        service.login({
          email: 'nonexistent@pinora.local',
          password: 'SomePassword123',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refreshToken', () => {
    it('should successfully refresh and rotate tokens when session is active', async () => {
      jwtServiceMock.verify.mockReturnValue({ sub: 'user-uuid-1' });

      const mockSession = {
        id: 'session-uuid-1',
        user_id: 'user-uuid-1',
        refresh_token_hash: 'hash',
        expires_at: new Date(Date.now() + 100000),
        revoked_at: null,
      };

      sessionRepoMock.findOne.mockResolvedValueOnce(mockSession);

      const result = await service.refreshToken('valid.refresh.token');

      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mocked.jwt.token');
      expect(result.refreshToken).toBe('mocked.jwt.token');
      expect(mockSession.revoked_at).not.toBeNull();
      expect(sessionRepoMock.save).toHaveBeenCalledTimes(2); // 1 for revoking old session, 1 for saving new session
    });

    it('should successfully refresh under concurrent grace period if session was revoked < 30s ago', async () => {
      jwtServiceMock.verify.mockReturnValue({ sub: 'user-uuid-1' });

      // First findOne (for active unrevoked session) returns null
      sessionRepoMock.findOne.mockResolvedValueOnce(null);

      // Second findOne (for recently revoked session) returns recently revoked session
      sessionRepoMock.findOne.mockResolvedValueOnce({
        id: 'session-uuid-1',
        user_id: 'user-uuid-1',
        refresh_token_hash: 'hash',
        expires_at: new Date(Date.now() + 100000),
        revoked_at: new Date(Date.now() - 5000), // 5 seconds ago
      });

      const result = await service.refreshToken('valid.refresh.token');

      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mocked.jwt.token');
      expect(result.refreshToken).toBe('mocked.jwt.token');
      expect(sessionRepoMock.save).toHaveBeenCalled();
    });

    it('should reject refresh token if session was revoked > 30s ago', async () => {
      jwtServiceMock.verify.mockReturnValue({ sub: 'user-uuid-1' });

      sessionRepoMock.findOne.mockResolvedValueOnce(null);
      sessionRepoMock.findOne.mockResolvedValueOnce({
        id: 'session-uuid-1',
        user_id: 'user-uuid-1',
        refresh_token_hash: 'hash',
        expires_at: new Date(Date.now() + 100000),
        revoked_at: new Date(Date.now() - 60000), // 60 seconds ago
      });

      await expect(service.refreshToken('stale.refresh.token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject invalid or expired JWT refresh token', async () => {
      jwtServiceMock.verify.mockImplementation(() => {
        throw new Error('jwt expired');
      });

      await expect(service.refreshToken('expired.jwt.token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('should revoke user sessions upon logout', async () => {
      const result = await service.logout('user-uuid-1');
      expect(result).toEqual({ success: true });
      expect(sessionRepoMock.update).toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    it('should change password and revoke previous active sessions', async () => {
      const result = await service.changePassword(
        'user-uuid-1',
        'Admin@Pinora2026',
        'NewStrongPassword@2026',
      );

      expect(result.success).toBe(true);
      expect(userRepoMock.save).toHaveBeenCalled();
      expect(sessionRepoMock.update).toHaveBeenCalled();
    });

    it('should reject password change if current password is incorrect', async () => {
      await expect(
        service.changePassword(
          'user-uuid-1',
          'WrongCurrentPassword',
          'NewStrongPassword@2026',
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
