import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { RoleCode } from '../enums';

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new PermissionsGuard(reflector);
  });

  const createMockContext = (user: any): ExecutionContext => {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as any;
  };

  it('should allow access if no permissions are required on the endpoint', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(null);
    const context = createMockContext({ id: 'user-1', permissions: [] });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow access if user is SUPER_ADMIN even without specific permissions listed', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['leads.create', 'settings.edit']);
    const context = createMockContext({
      id: 'user-1',
      roles: [RoleCode.SUPER_ADMIN],
      permissions: [],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow access if user has all required permissions', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['leads.view', 'leads.create']);
    const context = createMockContext({
      id: 'user-1',
      roles: [RoleCode.USER],
      permissions: ['leads.view', 'leads.create', 'dashboard.view'],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException if user misses one of the required permissions', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['leads.view', 'leads.export']);
    const context = createMockContext({
      id: 'user-1',
      roles: [RoleCode.USER],
      permissions: ['leads.view'],
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should throw ForbiddenException if unauthenticated', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['leads.view']);
    const context = createMockContext(null);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
