import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { RoleCode } from '../enums';

const PERMISSION_ALIASES: Record<string, string[]> = {
  'commercial_categories.view': ['commercial_master.view'],
  'commercial_master.view': ['commercial_categories.view'],
  'follow_back.view': ['followups.view'],
  'followups.view': ['follow_back.view'],
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user) {
      throw new ForbiddenException('Access denied: unauthenticated user');
    }

    // SUPER_ADMIN has unrestricted permission access
    if (user.roles && user.roles.includes(RoleCode.SUPER_ADMIN)) {
      return true;
    }

    const userPermissions = user.permissions || [];
    const hasAllPermissions = requiredPermissions.every((permission) => {
      if (userPermissions.includes(permission)) {
        return true;
      }
      const aliases = PERMISSION_ALIASES[permission] || [];
      return aliases.some((alias) => userPermissions.includes(alias));
    });

    if (!hasAllPermissions) {
      throw new ForbiddenException(
        `Access denied: missing required permissions (${requiredPermissions.join(', ')})`,
      );
    }

    return true;
  }
}

