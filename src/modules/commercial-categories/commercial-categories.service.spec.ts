import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { CommercialCategoriesService } from './commercial-categories.service';
import { CommercialCategory } from './entities/commercial-category.entity';
import { CommercialCategoryStatusHistory } from './entities/commercial-category-status-history.entity';
import { CommercialMasterStatus } from '../../common/enums';

describe('CommercialCategoriesService', () => {
  let service: CommercialCategoriesService;
  let categoryRepo: any;
  let statusHistoryRepo: any;
  let dataSource: any;

  const mockCategory: CommercialCategory = {
    id: 'cat-uuid-1',
    name: 'Healthcare & Medical',
    code: 'HEALTHCARE',
    description: 'All healthcare and clinical establishments',
    status: CommercialMasterStatus.ACTIVE,
    inactive_reason: null,
    created_at: new Date(),
    updated_at: new Date(),
    created_by: 'user-admin-1',
    updated_by: 'user-admin-1',
    niches: [],
    status_history: [],
    provider_mappings: [],
  };

  beforeEach(async () => {
    categoryRepo = {
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      save: jest.fn(),
    };

    statusHistoryRepo = {
      find: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };

    dataSource = {
      transaction: jest.fn().mockImplementation(async (cb) => {
        const managerMock = {
          create: jest.fn().mockImplementation((entityClass, data) => ({
            id: 'generated-uuid-cat',
            ...data,
          })),
          save: jest.fn().mockImplementation((entityClass, data) => Promise.resolve(data)),
          findOne: jest.fn().mockResolvedValue({ ...mockCategory }),
        };
        return cb(managerMock);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommercialCategoriesService,
        {
          provide: getRepositoryToken(CommercialCategory),
          useValue: categoryRepo,
        },
        {
          provide: getRepositoryToken(CommercialCategoryStatusHistory),
          useValue: statusHistoryRepo,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
      ],
    }).compile();

    service = module.get<CommercialCategoriesService>(CommercialCategoriesService);
  });

  describe('create', () => {
    it('should create an active commercial category successfully', async () => {
      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        loadRelationCountAndMap: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
      };
      categoryRepo.createQueryBuilder.mockReturnValue(qbMock);
      jest.spyOn(service, 'findOne').mockResolvedValue(mockCategory);

      const result = await service.create('user-admin-1', {
        name: 'Healthcare & Medical',
        code: 'HEALTHCARE',
        description: 'Healthcare desc',
        status: CommercialMasterStatus.ACTIVE,
      });

      expect(result).toBeDefined();
      expect(result.name).toBe('Healthcare & Medical');
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('should require a reason when creating category with INACTIVE status', async () => {
      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      };
      categoryRepo.createQueryBuilder.mockReturnValue(qbMock);

      await expect(
        service.create('user-admin-1', {
          name: 'Inactive Category',
          code: 'INACTIVE_CAT',
          status: CommercialMasterStatus.INACTIVE,
          inactiveReason: '', // missing
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject duplicate category name (case-insensitive) with ConflictException 409', async () => {
      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockCategory),
      };
      categoryRepo.createQueryBuilder.mockReturnValue(qbMock);

      await expect(
        service.create('user-admin-1', {
          name: 'healthcare & medical',
          code: 'NEW_CODE',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject duplicate category code (case-insensitive) with ConflictException 409', async () => {
      let callCount = 0;
      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockImplementation(() => {
          callCount++;
          // first check is name (null), second check is code (existing)
          return Promise.resolve(callCount === 1 ? null : mockCategory);
        }),
      };
      categoryRepo.createQueryBuilder.mockReturnValue(qbMock);

      await expect(
        service.create('user-admin-1', {
          name: 'Completely New Category',
          code: 'healthcare',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should allow updating description only', async () => {
      categoryRepo.findOne.mockResolvedValue({ ...mockCategory });
      categoryRepo.save.mockImplementation((c: any) => Promise.resolve(c));
      jest.spyOn(service, 'findOne').mockResolvedValue({
        ...mockCategory,
        description: 'Brand new description',
      });

      const result = await service.update(
        'cat-uuid-1',
        'user-admin-1',
        { description: 'Brand new description' },
        {},
      );

      expect(result.description).toBe('Brand new description');
      expect(categoryRepo.save).toHaveBeenCalled();
    });

    it('should reject direct attempts to mutate category name', async () => {
      await expect(
        service.update(
          'cat-uuid-1',
          'user-admin-1',
          {},
          { name: 'Attempted Renamed Category' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject direct attempts to mutate category code', async () => {
      await expect(
        service.update(
          'cat-uuid-1',
          'user-admin-1',
          {},
          { code: 'ATTEMPT_CODE' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject direct status modifications through edit endpoint', async () => {
      await expect(
        service.update(
          'cat-uuid-1',
          'user-admin-1',
          {},
          { status: CommercialMasterStatus.INACTIVE },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    it('should deactivate category when mandatory reason is provided', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });
      jest.spyOn(service, 'findOne').mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.INACTIVE,
        inactive_reason: 'Temporary regulatory pause',
      });

      const result = await service.updateStatus('cat-uuid-1', 'user-admin-1', {
        status: CommercialMasterStatus.INACTIVE,
        reason: 'Temporary regulatory pause',
      });

      expect(result.status).toBe(CommercialMasterStatus.INACTIVE);
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('should reject deactivation when reason is missing or shorter than 5 chars', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });

      await expect(
        service.updateStatus('cat-uuid-1', 'user-admin-1', {
          status: CommercialMasterStatus.INACTIVE,
          reason: 'abc', // less than 5
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject redundant no-op status transition to prevent duplicate audit logs', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });

      await expect(
        service.updateStatus('cat-uuid-1', 'user-admin-1', {
          status: CommercialMasterStatus.ACTIVE,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getStatusHistory', () => {
    it('should return chronological status audit history', async () => {
      categoryRepo.count.mockResolvedValue(1);
      statusHistoryRepo.find.mockResolvedValue([
        {
          id: 'hist-1',
          category_id: 'cat-uuid-1',
          previous_status: 'ACTIVE',
          new_status: 'INACTIVE',
          reason: 'Regulatory compliance review',
          changed_by: 'user-admin-1',
          changed_at: new Date(),
        },
      ]);

      const history = await service.getStatusHistory('cat-uuid-1');
      expect(history).toHaveLength(1);
      expect(history[0].new_status).toBe('INACTIVE');
    });

    it('should throw NotFoundException if category does not exist', async () => {
      categoryRepo.count.mockResolvedValue(0);

      await expect(service.getStatusHistory('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
