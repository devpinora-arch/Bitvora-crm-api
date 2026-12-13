import { Injectable, UnauthorizedException, ForbiddenException, HttpStatus } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { RoleCode, TenantStatus } from '../../../common/enums';

export interface JwtPayload {
  sub: string;
  email: string;
  roles: string[];
  permissions: string[];
  tenantId?: string | null;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('jwt.accessSecret') ||
        configService.get<string>('JWT_ACCESS_SECRET') ||
        process.env.JWT_ACCESS_SECRET ||
        'pinora_jwt_access_secret_dev_key',
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload || !payload.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const user = await this.userRepository.findOne({
      where: { id: payload.sub },
      relations: ['tenant', 'user_roles', 'user_roles.role'],
    });

    if (!user || !user.is_active) {
      throw new UnauthorizedException('User account is inactive or not found');
    }

    // Platform Super Admin retains access across tenant states
    const isSuperAdmin =
      payload.roles?.includes(RoleCode.SUPER_ADMIN) ||
      user.user_roles?.some((ur) => ur.role?.code === RoleCode.SUPER_ADMIN);

    // CRITICAL ENFORCEMENT (Phases 7, 8, 9):
    // Block any user belonging to an inactive or non-active vendor immediately
    if (!isSuperAdmin && user.tenant && user.tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'VENDOR_INACTIVE',
        error: 'Forbidden',
        message: 'Conctact to Admin',
      });
    }

    return {
      id: user.id,
      email: user.email,
      roles: payload.roles || [],
      permissions: payload.permissions || [],
      tenantId: user.tenant_id,
      tenant: user.tenant,
    };
  }
}
