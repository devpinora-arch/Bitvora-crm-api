import { createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { RoleCode } from '../enums';

export interface CurrentTenantOptions {
  required?: boolean;
}

export const CurrentTenant = createParamDecorator(
  (options: CurrentTenantOptions = { required: true }, ctx: ExecutionContext): string | null => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Unauthenticated user context');
    }

    const tenantId: string | null = user.tenantId || user.tenant_id || null;

    if (options.required !== false && !tenantId) {
      // If user is a SUPER_ADMIN, they might operate with an explicit tenant query or default to core
      const roles = user.roles || [];
      if (!roles.includes(RoleCode.SUPER_ADMIN)) {
        throw new ForbiddenException('No active organization/tenant associated with this account');
      }
    }

    return tenantId;
  },
);
