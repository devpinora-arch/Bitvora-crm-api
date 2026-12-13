import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { SKIP_BILLING_CHECK_KEY } from '../decorators/skip-billing-check.decorator';
import { VendorBillingAccessService } from '../../modules/billing/services/vendor-billing-access.service';
import { RoleCode } from '../enums';

@Injectable()
export class BillingOverdueGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessService: VendorBillingAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const skipBilling = this.reflector.getAllAndOverride<boolean>(SKIP_BILLING_CHECK_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skipBilling) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const user = req.user;

    // If unauthenticated or no tenant associated (e.g. system/superadmin)
    if (!user || !user.tenantId) {
      return true;
    }

    // Platform Super Admin / Admin are exempt
    if (user.roles?.includes(RoleCode.SUPER_ADMIN) || user.roles?.includes(RoleCode.ADMIN)) {
      return true;
    }

    // Evaluate vendor billing access
    const access = await this.accessService.evaluateAccess(user.id, user.tenantId);

    // If tenant can access CRM (e.g. FULL_ACCESS, DEMO_ACTIVE, GRACE_PERIOD, GRANDFATHERED)
    if (access.canAccessCrm) {
      return true;
    }

    // Handle administratively blocked
    if (access.accessState === 'ADMINISTRATIVELY_BLOCKED') {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'VENDOR_INACTIVE',
        error: 'Forbidden',
        message: 'Conctact to Admin',
      });
    }

    // Otherwise, billing/subscription restriction applies
    throw new ForbiddenException({
      statusCode: HttpStatus.FORBIDDEN,
      code: access.accessState === 'INITIAL_PAYMENT_REQUIRED' ? 'INITIAL_PAYMENT_REQUIRED' :
            access.accessState === 'DEMO_EXPIRED' ? 'DEMO_EXPIRED' : 'BILLING_OVERDUE',
      error: 'Forbidden',
      message: access.message || 'Your organization subscription access is restricted.',
      accessState: access.accessState,
      isTenantAdmin: access.isTenantAdmin,
      outstandingAmount: access.outstandingAmount,
      accessResult: access,
    });
  }
}
