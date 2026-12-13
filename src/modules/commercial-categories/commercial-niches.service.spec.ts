import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { CommercialNichesService } from './commercial-niches.service';
import { CommercialNiche } from './entities/commercial-niche.entity';
import { CommercialCategory } from './entities/commercial-category.entity';
import { CommercialNicheStatusHistory } from './entities/commercial-niche-status-history.entity';
import { CommercialMasterStatus } from '../../common/enums';

describe('CommercialNichesService', () => {
  let service: CommercialNichesService;
  let nicheRepo: any;
  let categoryRepo: any;
  let statusHistoryRepo: any;
  let dataSource: any;

  const mockCategory: CommercialCategory = {
    id: 'cat-uuid-1',
    name: 'Healthcare & Medical',
    code: 'HEALTHCARE',
    description: 'All healthcare',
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

  const mockNiche: CommercialNiche = {
    id: 'niche-uuid-1',
    category_id: 'cat-uuid-1',
    category: mockCategory,
    name: 'Dental Clinics & Orthodontics',
    code: 'DENTAL_CLINICS',
    description: 'Dental care and orthodontics facilities',
    status: CommercialMasterStatus.ACTIVE,
    inactive_reason: null,
    created_at: new Date(),
    updated_at: new Date(),
    created_by: 'user-admin-1',
    updated_by: 'user-admin-1',
    status_history: [],
    provider_mappings: [],
  };

  beforeEach(async () => {
    nicheRepo = {
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      save: jest.fn(),
    };

    categoryRepo = {
      findOne: jest.fn(),
      count: jest.fn(),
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
            id: 'generated-uuid-niche',
            ...data,
          })),
          save: jest.fn().mockImplementation((entityClass, data) => Promise.resolve(data)),
          findOne: jest.fn().mockResolvedValue({ ...mockNiche }),
        };
        return cb(managerMock);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommercialNichesService,
        {
          provide: getRepositoryToken(CommercialNiche),
          useValue: nicheRepo,
        },
        {
          provide: getRepositoryToken(CommercialCategory),
          useValue: categoryRepo,
        },
        {
          provide: getRepositoryToken(CommercialNicheStatusHistory),
          useValue: statusHistoryRepo,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
      ],
    }).compile();

    service = module.get<CommercialNichesService>(CommercialNichesService);
  });

  describe('create', () => {
    it('should create an active niche under an active category successfully', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });

      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      };
      nicheRepo.createQueryBuilder.mockReturnValue(qbMock);
      jest.spyOn(service, 'findOne').mockResolvedValue(mockNiche);

      const result = await service.create('user-admin-1', {
        categoryId: 'cat-uuid-1',
        name: 'Dental Clinics & Orthodontics',
        code: 'DENTAL_CLINICS',
        description: 'Dental facilities',
        status: CommercialMasterStatus.ACTIVE,
      });

      expect(result).toBeDefined();
      expect(result.name).toBe('Dental Clinics & Orthodontics');
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('should reject niche creation if parent category is INACTIVE', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.INACTIVE,
      });

      await expect(
        service.create('user-admin-1', {
          categoryId: 'cat-uuid-1',
          name: 'Dental Clinics',
          code: 'DENTAL',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject duplicate niche name within the same category (case-insensitive) with 409', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });

      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockNiche),
      };
      nicheRepo.createQueryBuilder.mockReturnValue(qbMock);

      await expect(
        service.create('user-admin-1', {
          categoryId: 'cat-uuid-1',
          name: 'dental clinics & orthodontics',
          code: 'NEW_CODE',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject duplicate niche code within the same category (case-insensitive) with 409', async () => {
      categoryRepo.findOne.mockResolvedValue({
        ...mockCategory,
        status: CommercialMasterStatus.ACTIVE,
      });

      let callCount = 0;
      const qbMock: any = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockImplementation(() => {
          callCount++;
          return Promise.resolve(callCount === 1 ? null : mockNiche);
        }),
      };
      nicheRepo.createQueryBuilder.mockReturnValue(qbMock);

      await expect(
        service.create('user-admin-1', {
          categoryId: 'cat-uuid-1',
          name: 'Unique Name',
          code: 'dental_clinics',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should allow updating description only', async () => {
      nicheRepo.findOne.mockResolvedValue({ ...mockNiche });
      nicheRepo.save.mockImplementation((n: any) => Promise.resolve(n));
      jest.spyOn(service, 'findOne').mockResolvedValue({
        ...mockNiche,
        description: 'Updated niche description',
      });

      const result = await service.update(
        'niche-uuid-1',
        'user-admin-1',
        { description: 'Updated niche description' },
        {},
      );

      expect(result.description).toBe('Updated niche description');
    });

    it('should reject attempts to update immutable niche name', async () => {
      await expect(
        service.update(
          'niche-uuid-1',
          'user-admin-1',
          {},
          { name: 'Attempted Renamed Niche' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject attempts to update immutable parent category', async () => {
      await expect(
        service.update(
          'niche-uuid-1',
          'user-admin-1',
          {},
          { categoryId: 'another-cat-uuid' },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    it('should permit activation when parent category is ACTIVE', async () => {
      nicheRepo.findOne.mockResolvedValue({
        ...mockNiche,
        status: CommercialMasterStatus.INACTIVE,
        category: { ...mockCategory, status: CommercialMasterStatus.ACTIVE },
      });
      jest.spyOn(service, 'findOne').mockResolvedValue({
        ...mockNiche,
        status: CommercialMasterStatus.ACTIVE,
      });

      const result = await service.updateStatus('niche-uuid-1', 'user-admin-1', {
        status: CommercialMasterStatus.ACTIVE,
      });

      expect(result.status).toBe(CommercialMasterStatus.ACTIVE);
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('should REJECT activation if parent category is INACTIVE', async () => {
      nicheRepo.findOne.mockResolvedValue({
        ...mockNiche,
        status: CommercialMasterStatus.INACTIVE,
        category: { ...mockCategory, status: CommercialMasterStatus.INACTIVE },
      });

      await expect(
        service.updateStatus('niche-uuid-1', 'user-admin-1', {
          status: CommercialMasterStatus.ACTIVE,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should require mandatory reason of at least 5 chars for deactivation', async () => {
      nicheRepo.findOne.mockResolvedValue({
        ...mockNiche,
        status: CommercialMasterStatus.ACTIVE,
        category: mockCategory,
      });

      await expect(
        service.updateStatus('niche-uuid-1', 'user-admin-1', {
          status: CommercialMasterStatus.INACTIVE,
          reason: 'abc', // too short
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject redundant no-op status request', async () => {
      nicheRepo.findOne.mockResolvedValue({
        ...mockNiche,
        status: CommercialMasterStatus.ACTIVE,
        category: mockCategory,
      });

      await expect(
        service.updateStatus('niche-uuid-1', 'user-admin-1', {
          status: CommercialMasterStatus.ACTIVE,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
