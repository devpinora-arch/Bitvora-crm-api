import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { AccountManagersService } from './account-managers.service';
import { AccountManager } from './entities/account-manager.entity';
import { AccountManagerStatusHistory } from './entities/account-manager-status-history.entity';
import { AccountManagerStatus } from '../../common/enums';

describe('AccountManagersService', () => {
  let service: AccountManagersService;
  let accountManagerRepoMock: any;
  let historyRepoMock: any;
  let dataSourceMock: any;
  let managerMock: any;

  const mockTenantId = 'tenant-uuid-1';
  let currentManager: any;
  let statusHistories: any[];
  let duplicateEmailFound: boolean;
  let nonexistentIdFound: boolean;
  let activeManagersCount: number;

  beforeEach(async () => {
    duplicateEmailFound = false;
    nonexistentIdFound = false;
    activeManagersCount = 2;

    currentManager = {
      id: 'am-uuid-1',
      tenant_id: mockTenantId,
      name: 'Rohan Sharma',
      email: 'rohan.sharma@pinora.com',
      mobile_number: '9876543210',
      joining_date: '2026-01-15',
      status: AccountManagerStatus.ACTIVE,
      inactive_reason: null,
      created_at: new Date('2026-01-15T10:00:00Z'),
      updated_at: new Date('2026-01-15T10:00:00Z'),
      created_by: 'user-admin-1',
      updated_by: 'user-admin-1',
      assigned_clients_count: 3,
    };

    statusHistories = [];

    managerMock = {
      findOne: jest.fn().mockImplementation((entity, options) => {
        if (entity === AccountManager) {
          if (options?.where?.id === currentManager.id) {
            return Promise.resolve({ ...currentManager });
          }
          return Promise.resolve(null);
        }
        return Promise.resolve(null);
      }),
      save: jest.fn().mockImplementation((entity, data) => {
        const item = data || entity;
        if (entity === AccountManager || item.email) {
          Object.assign(currentManager, item);
          return Promise.resolve({ ...currentManager });
        }
        if (entity === AccountManagerStatusHistory || item.new_status) {
          statusHistories.push(item);
          return Promise.resolve(item);
        }
        return Promise.resolve(item);
      }),
      create: jest.fn().mockImplementation((entity, data) => ({
        id: 'am-uuid-1',
        ...data,
      })),
    };

    dataSourceMock = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(managerMock)),
    };

    accountManagerRepoMock = {
      findOne: jest.fn().mockImplementation((options) => {
        if (options?.where?.id === currentManager.id) {
          return Promise.resolve({ ...currentManager });
        }
        return Promise.resolve(null);
      }),
      find: jest.fn().mockImplementation((options) => {
        if (options?.where?.status === AccountManagerStatus.ACTIVE) {
          return Promise.resolve(
            currentManager.status === AccountManagerStatus.ACTIVE
              ? [{ ...currentManager }]
              : [],
          );
        }
        return Promise.resolve([{ ...currentManager }]);
      }),
      count: jest.fn().mockImplementation((options) => {
        if (options?.where?.status === AccountManagerStatus.ACTIVE) {
          return Promise.resolve(activeManagersCount);
        }
        if (options?.where?.id === currentManager.id) return Promise.resolve(1);
        return Promise.resolve(0);
      }),
      save: jest.fn().mockImplementation((am) => {
        Object.assign(currentManager, am);
        return Promise.resolve({ ...currentManager });
      }),
      createQueryBuilder: jest.fn().mockImplementation(() => {
        let isEmailCheck = false;
        let isNonexistent = false;
        const qb: any = {
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          loadRelationCountAndMap: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          skip: jest.fn().mockReturnThis(),
          take: jest.fn().mockReturnThis(),
          where: jest.fn().mockImplementation((clause: string, params?: any) => {
            if (clause.includes('LOWER')) {
              isEmailCheck = true;
            }
            if (params?.id === 'nonexistent-uuid') {
              isNonexistent = true;
            }
            return qb;
          }),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockImplementation(() => {
            if (isEmailCheck) {
              return Promise.resolve(duplicateEmailFound ? { id: 'other-id' } : null);
            }
            if (isNonexistent || nonexistentIdFound) {
              return Promise.resolve(null);
            }
            return Promise.resolve({
              ...currentManager,
              status_history: [...statusHistories],
            });
          }),
          getManyAndCount: jest.fn().mockResolvedValue([[currentManager], 1]),
        };
        return qb;
      }),
    };

    historyRepoMock = {
      find: jest.fn().mockImplementation((options) => {
        if (options?.where?.account_manager_id === currentManager.id) {
          return Promise.resolve([...statusHistories]);
        }
        return Promise.resolve([]);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountManagersService,
        {
          provide: getRepositoryToken(AccountManager),
          useValue: accountManagerRepoMock,
        },
        {
          provide: getRepositoryToken(AccountManagerStatusHistory),
          useValue: historyRepoMock,
        },
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    service = module.get<AccountManagersService>(AccountManagersService);
  });

  describe('create', () => {
    it('creates an ACTIVE account manager with valid details and records audit history', async () => {
      const res = await service.create(mockTenantId, 'user-admin-1', {
        name: 'Priya Sharma',
        email: 'priya.sharma@pinora.com',
        mobileNumber: '9876543211',
        joiningDate: '2026-02-01',
        status: AccountManagerStatus.ACTIVE,
      });

      expect(dataSourceMock.transaction).toHaveBeenCalled();
      expect(managerMock.create).toHaveBeenCalledWith(
        AccountManager,
        expect.objectContaining({
          tenant_id: mockTenantId,
          name: 'Priya Sharma',
          email: 'priya.sharma@pinora.com',
          mobile_number: '9876543211',
          joining_date: '2026-02-01',
          status: AccountManagerStatus.ACTIVE,
        }),
      );
      expect(managerMock.create).toHaveBeenCalledWith(
        AccountManagerStatusHistory,
        expect.objectContaining({
          new_status: AccountManagerStatus.ACTIVE,
          changed_by: 'user-admin-1',
        }),
      );
      expect(res).toBeDefined();
    });

    it('rejects future joining date with BadRequestException', async () => {
      await expect(
        service.create(mockTenantId, 'user-admin-1', {
          name: 'Future Person',
          email: 'future@pinora.com',
          mobileNumber: '9876543210',
          joiningDate: '2099-01-01',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate email (case-insensitive) with ConflictException and code ACCOUNT_MANAGER_EMAIL_EXISTS', async () => {
      duplicateEmailFound = true;

      try {
        await service.create(mockTenantId, 'user-admin-1', {
          name: 'Duplicate Person',
          email: 'ROHAN.SHARMA@pinora.com',
          mobileNumber: '9876543210',
          joiningDate: '2026-01-01',
        });
        throw new Error('Expected method to throw');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ConflictException);
        const res = err.getResponse();
        expect(res.code).toBe('ACCOUNT_MANAGER_EMAIL_EXISTS');
      }
    });

    it('catches concurrent DB unique constraint error (23505) and throws ConflictException', async () => {
      dataSourceMock.transaction.mockRejectedValueOnce({
        code: '23505',
        detail: 'Key (lower(email::text))=(test@pinora.com) already exists.',
      });

      try {
        await service.create(mockTenantId, 'user-admin-1', {
          name: 'Race Condition',
          email: 'test@pinora.com',
          mobileNumber: '9876543210',
          joiningDate: '2026-01-01',
        });
        throw new Error('Expected method to throw');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ConflictException);
        expect(err.getResponse().code).toBe('ACCOUNT_MANAGER_EMAIL_EXISTS');
      }
    });

    it('rejects creation as INACTIVE without reason with BadRequestException', async () => {
      await expect(
        service.create(mockTenantId, 'user-admin-1', {
          name: 'Inactive Person',
          email: 'inactive@pinora.com',
          mobileNumber: '9876543210',
          joiningDate: '2026-01-01',
          status: AccountManagerStatus.INACTIVE,
          inactiveReason: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates INACTIVE manager when valid reason is provided', async () => {
      await service.create(mockTenantId, 'user-admin-1', {
        name: 'Inactive Valid',
        email: 'inactive.valid@pinora.com',
        mobileNumber: '9876543210',
        joiningDate: '2026-01-01',
        status: AccountManagerStatus.INACTIVE,
        inactiveReason: 'On sabbatical leave until November',
      });

      expect(managerMock.create).toHaveBeenCalledWith(
        AccountManager,
        expect.objectContaining({
          status: AccountManagerStatus.INACTIVE,
          inactive_reason: 'On sabbatical leave until November',
        }),
      );
    });
  });

  describe('update', () => {
    it('successfully updates email and mobileNumber', async () => {
      const res = await service.update(mockTenantId, 'am-uuid-1', 'user-admin-1', {
        email: 'rohan.new@pinora.com',
        mobileNumber: '8765432109',
      });

      expect(accountManagerRepoMock.save).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'rohan.new@pinora.com',
          mobile_number: '8765432109',
          updated_by: 'user-admin-1',
        }),
      );
      expect(res).toBeDefined();
    });

    it('allows an account manager to retain their own email without conflict', async () => {
      const res = await service.update(mockTenantId, 'am-uuid-1', 'user-admin-1', {
        email: 'rohan.sharma@pinora.com',
        mobileNumber: '9876543210',
      });
      expect(res).toBeDefined();
    });

    it('rejects update if email belongs to another manager with ConflictException', async () => {
      duplicateEmailFound = true;
      try {
        await service.update(mockTenantId, 'am-uuid-1', 'user-admin-1', {
          email: 'other@pinora.com',
        });
        throw new Error('Expected method to throw');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ConflictException);
        expect(err.getResponse().code).toBe('ACCOUNT_MANAGER_EMAIL_EXISTS');
      }
    });

    it('rejects attempts to update immutable field: name', async () => {
      await expect(
        service.update(
          mockTenantId,
          'am-uuid-1',
          'user-admin-1',
          { email: 'test@pinora.com' },
          { name: 'Changed Name' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects attempts to update immutable field: joiningDate', async () => {
      await expect(
        service.update(
          mockTenantId,
          'am-uuid-1',
          'user-admin-1',
          { email: 'test@pinora.com' },
          { joiningDate: '2025-01-01' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects attempts to update status via update endpoint', async () => {
      await expect(
        service.update(
          mockTenantId,
          'am-uuid-1',
          'user-admin-1',
          {},
          { status: AccountManagerStatus.INACTIVE },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    it('successfully deactivates with valid reason when multiple active managers exist', async () => {
      currentManager.status = AccountManagerStatus.ACTIVE;
      activeManagersCount = 2;

      await service.updateStatus(mockTenantId, 'am-uuid-1', 'user-admin-1', {
        status: AccountManagerStatus.INACTIVE,
        reason: 'Temporary relocation to Bangalore HQ',
      });

      expect(dataSourceMock.transaction).toHaveBeenCalled();
      expect(managerMock.save).toHaveBeenCalledWith(
        AccountManager,
        expect.objectContaining({
          status: AccountManagerStatus.INACTIVE,
          inactive_reason: 'Temporary relocation to Bangalore HQ',
        }),
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        AccountManagerStatusHistory,
        expect.objectContaining({
          previous_status: AccountManagerStatus.ACTIVE,
          new_status: AccountManagerStatus.INACTIVE,
          reason: 'Temporary relocation to Bangalore HQ',
          changed_by: 'user-admin-1',
        }),
      );
    });

    it('prevents deactivating the last active Account Manager in the tenant', async () => {
      currentManager.status = AccountManagerStatus.ACTIVE;
      activeManagersCount = 1;

      await expect(
        service.updateStatus(mockTenantId, 'am-uuid-1', 'user-admin-1', {
          status: AccountManagerStatus.INACTIVE,
          reason: 'Temporary relocation to Bangalore HQ',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects deactivation without reason with BadRequestException', async () => {
      currentManager.status = AccountManagerStatus.ACTIVE;

      await expect(
        service.updateStatus(mockTenantId, 'am-uuid-1', 'user-admin-1', {
          status: AccountManagerStatus.INACTIVE,
          reason: '   ',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate status transition with BadRequestException', async () => {
      currentManager.status = AccountManagerStatus.ACTIVE;

      await expect(
        service.updateStatus(mockTenantId, 'am-uuid-1', 'user-admin-1', {
          status: AccountManagerStatus.ACTIVE,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('successfully reactivates an inactive manager and clears inactive_reason', async () => {
      currentManager.status = AccountManagerStatus.INACTIVE;
      currentManager.inactive_reason = 'Medical leave';

      await service.updateStatus(mockTenantId, 'am-uuid-1', 'user-admin-1', {
        status: AccountManagerStatus.ACTIVE,
      });

      expect(dataSourceMock.transaction).toHaveBeenCalled();
      expect(managerMock.save).toHaveBeenCalledWith(
        AccountManager,
        expect.objectContaining({
          status: AccountManagerStatus.ACTIVE,
          inactive_reason: null,
        }),
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        AccountManagerStatusHistory,
        expect.objectContaining({
          previous_status: AccountManagerStatus.INACTIVE,
          new_status: AccountManagerStatus.ACTIVE,
          changed_by: 'user-admin-1',
        }),
      );
    });
  });

  describe('getActiveManagers', () => {
    it('returns only ACTIVE account managers sorted alphabetically', async () => {
      const active = await service.getActiveManagers(mockTenantId);
      expect(accountManagerRepoMock.find).toHaveBeenCalledWith({
        where: { tenant_id: mockTenantId, status: AccountManagerStatus.ACTIVE },
        order: { name: 'ASC' },
        select: expect.any(Array),
      });
      expect(active).toHaveLength(1);
    });
  });

  describe('findAll and findOne', () => {
    it('findAll applies pagination and search filters', async () => {
      const res = await service.findAll(mockTenantId, {
        page: 1,
        limit: 10,
        search: 'Rohan',
        status: 'ACTIVE',
      });
      expect(res.items).toHaveLength(1);
      expect(res.total).toBe(1);
    });

    it('findOne returns account manager with assigned_clients_count', async () => {
      const am = await service.findOne(mockTenantId, 'am-uuid-1');
      expect(am).toBeDefined();
      expect(am.name).toBe('Rohan Sharma');
    });

    it('findOne throws NotFoundException when ID does not exist', async () => {
      nonexistentIdFound = true;

      await expect(service.findOne(mockTenantId, 'nonexistent-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
