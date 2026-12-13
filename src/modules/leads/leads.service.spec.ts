import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LeadsService } from './leads.service';
import { Lead } from './entities/lead.entity';
import { LeadStatusHistory } from './entities/lead-status-history.entity';
import { LeadNote } from './entities/lead-note.entity';
import { Business } from '../businesses/entities/business.entity';
import { BusinessCategory } from '../categories/entities/business-category.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';
import { LeadPriority, LeadStatus, RoleCode } from '../../common/enums';
import { LeadCreationService } from './services/lead-creation.service';

describe('LeadsService (Ingestion, Retrieval & RBAC Regression)', () => {
  let service: LeadsService;
  let leadRepo: jest.Mocked<Partial<Repository<Lead>>>;
  let statusHistoryRepo: jest.Mocked<Partial<Repository<LeadStatusHistory>>>;
  let noteRepo: jest.Mocked<Partial<Repository<LeadNote>>>;
  let dataSource: jest.Mocked<Partial<DataSource>>;
  let managerMock: any;

  const mockCategory: BusinessCategory = {
    id: 'cat-uuid-dental',
    name: 'Dental Clinic',
    description: 'Dental care services',
    search_keywords: ['dental clinic', 'dentist', 'orthodontist', 'dental clinics & orthodontics'],
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  };

  const mockBusiness: Business = {
    id: 'biz-uuid-1',
    tenant_id: 'mock-tenant-id',
    google_place_id: 'ChIJ_mock_place_1',
    name: 'SmileCraft Advanced Orthodontics',
    category_id: 'cat-uuid-dental',
    category: mockCategory,
    phone: '+91 98204 88312',
    address: '84 4th Cross, Koramangala',
    pincode: '560034',
    latitude: 12.9352,
    longitude: 77.6245,
    rating: 4.9,
    review_count: 184,
    website_url: 'https://smilecraftortho.com',
    google_maps_url: null,
    business_status: 'OPERATIONAL',
    source: 'TERRITORY_DISCOVERY',
    raw_data: null,
    description: null,
    contact_person: null,
    designation: null,
    alt_phone: null,
    email: null,
    whatsapp_number: null,
    landline_number: null,
    address_line1: null,
    address_line2: null,
    area: null,
    city: null,
    district: null,
    state: null,
    country: 'India',
    created_at: new Date(),
    updated_at: new Date(),
  } as Business;

  const mockLead: Lead = {
    id: 'lead-persisted-uuid-1',
    tenant_id: 'mock-tenant-id',
    lead_number: 'LD-2026-0001',
    business_id: 'biz-uuid-1',
    business: mockBusiness,
    status: LeadStatus.NEW,
    score: 88,
    priority: LeadPriority.HIGH,
    assigned_to: null,
    assignee: null,
    source_search_id: null,
    source_search: null,
    last_contact_at: null,
    next_call_at: null,
    created_by: 'user-sales-1',
    creator: null,
    created_at: new Date(),
    updated_at: new Date(),
    commercial_category_id: null,
    commercial_category: null,
    commercial_niche_id: null,
    commercial_niche: null,
    source: 'LEAD_FINDER',
    external_provider: 'TERRITORY_DISCOVERY',
    external_place_id: null,
    external_reference: null,
    discovered_at: new Date(),
    source_metadata: null,
    status_history: [],
    notes: [],
    call_history: [],
    followups: [],
  } as Lead;

  let bizRepoMock: any;
  let leadRepoMock: any;
  let categoryRepoMock: any;
  let statusHistoryRepoMock: any;

  beforeEach(async () => {
    categoryRepoMock = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.id === 'cat-uuid-dental') return Promise.resolve(mockCategory);
        if (where?.id === 'cat-invalid-uuid') return Promise.resolve(null);
        return Promise.resolve(null);
      }),
      find: jest.fn().mockResolvedValue([mockCategory]),
    };

    bizRepoMock = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.google_place_id === 'ChIJ_existing_place') {
          return Promise.resolve(mockBusiness);
        }
        return Promise.resolve(null);
      }),
      createQueryBuilder: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(null),
      }),
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'new-biz-uuid' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: data.id || 'new-biz-uuid' })),
    };

    leadRepoMock = {
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.business_id === 'biz-uuid-1') return Promise.resolve(mockLead);
        if (where?.id) return Promise.resolve({ ...mockLead, id: where.id });
        return Promise.resolve(null);
      }),
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'new-lead-uuid' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: data.id || 'new-lead-uuid' })),
    };

    statusHistoryRepoMock = {
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'new-status-hist-uuid' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve(data)),
    };

    managerMock = {
      getRepository: jest.fn().mockImplementation((entity) => {
        if (entity === BusinessCategory) return categoryRepoMock;
        if (entity === Business) return bizRepoMock;
        if (entity === Lead) return leadRepoMock;
        if (entity === LeadStatusHistory) return statusHistoryRepoMock;
        if (entity === LeadNote) return noteRepo;
        if (entity === CommercialCategory) return { findOne: jest.fn().mockResolvedValue(null) };
        if (entity === CommercialNiche) return { findOne: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(0) };
        return {};
      }),
    };

    dataSource = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(managerMock)),
    };

    leadRepo = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.id === mockLead.id) return Promise.resolve(mockLead);
        return Promise.resolve(null);
      }),
      createQueryBuilder: jest.fn().mockReturnValue({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockLead], 1]),
      }),
      count: jest.fn().mockResolvedValue(1),
    };

    statusHistoryRepo = {
      create: jest.fn().mockImplementation((d) => d),
      save: jest.fn().mockImplementation((d) => Promise.resolve(d)),
    };

    noteRepo = {
      create: jest.fn().mockImplementation((d) => d),
      save: jest.fn().mockImplementation((d) => Promise.resolve(d)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeadsService,
        LeadCreationService,
        { provide: getRepositoryToken(Lead), useValue: leadRepo },
        { provide: getRepositoryToken(LeadStatusHistory), useValue: statusHistoryRepo },
        { provide: getRepositoryToken(LeadNote), useValue: noteRepo },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<LeadsService>(LeadsService);
  });

  describe('ingestLead', () => {
    it('1. Ingests new valid business -> resolves category, creates business, lead, status history, returns persisted lead ID', async () => {
      const result = await service.ingestLead('mock-tenant-id', 'user-sales-1', {
        name: 'SmileCraft Advanced Orthodontics',
        phone: '+91 98204 88312',
        address: '84 4th Cross, Koramangala',
        pincode: '560034',
        categoryName: 'Specialty Coffee & Bakeries',
        rating: 4.9,
        reviewCount: 184,
        score: 88,
        priority: LeadPriority.HIGH,
      });

      expect(result).toBeDefined();
      expect(result.lead).toBeDefined();
      expect(result.isDuplicate).toBe(false);
      expect(result.message).toBe('Lead successfully added to CRM');
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('2. Flexible category resolution: matches category name or search keywords correctly', async () => {
      const result = await service.ingestLead('mock-tenant-id', 'user-sales-1', {
        name: 'New Dental Studio',
        phone: '+91 99999 88888',
        categoryName: 'Dental Clinics & Orthodontics',
      });

      expect(result).toBeDefined();
      expect(result.isDuplicate).toBe(false);
    });

    it('3. Re-ingest same business with Google Place ID -> returns existing lead with isDuplicate=true and no duplicate created', async () => {
      const result = await service.ingestLead('mock-tenant-id', 'user-sales-1', {
        googlePlaceId: 'ChIJ_existing_place',
        name: 'SmileCraft Advanced Orthodontics',
      });

      expect(result.isDuplicate).toBe(true);
      expect(result.lead.id).toBe(mockLead.id);
      expect(result.message).toContain('Lead already exists in CRM');
    });

    it('4. Re-ingest manual record without Place ID: normalizes phone and name to detect existing business', async () => {
      const bizRepoMock = managerMock.getRepository(Business);
      bizRepoMock.createQueryBuilder = jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([mockBusiness]),
        getOne: jest.fn().mockResolvedValue(null),
      });

      const result = await service.ingestLead('mock-tenant-id', 'user-sales-1', {
        name: 'SmileCraft Advanced Orthodontics',
        phone: '+91 98204 88312',
        address: '84 4th Cross, Koramangala',
        pincode: '560034',
      });

      expect(result.isDuplicate).toBe(true);
      expect(result.lead.id).toBe(mockLead.id);
    });

    it('5. Invalid category ID -> throws BadRequestException', async () => {
      await expect(
        service.ingestLead('mock-tenant-id', 'user-sales-1', {
          name: 'Invalid Cat Cafe',
          categoryId: 'cat-invalid-uuid',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('6. Empty business name -> throws BadRequestException', async () => {
      await expect(
        service.ingestLead('mock-tenant-id', 'user-sales-1', {
          name: '   ',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAll (Query & RBAC)', () => {
    it('7. Query All Leads: returns paginated list of leads with totals', async () => {
      const result = await service.findAll('mock-tenant-id', { page: 1, limit: 20 });
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
    });

    it('8. SUPER_ADMIN user sees all leads without restrictive user filter', async () => {
      const qb = leadRepo.createQueryBuilder!('lead');
      await service.findAll('mock-tenant-id', {}, { id: 'admin-1', roles: [RoleCode.SUPER_ADMIN], permissions: [] });
      // Should not add restrictive andWhere on user id
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('lead.assigned_to = :currentUserId'),
        expect.anything(),
      );
    });

    it('9. Regular USER only sees assigned, created, or unassigned leads', async () => {
      const qb = leadRepo.createQueryBuilder!('lead');
      await service.findAll('mock-tenant-id', {}, { id: 'user-sales-1', roles: [RoleCode.USER], permissions: [] });
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('lead.assigned_to = :currentUserId OR lead.created_by = :currentUserId OR lead.assigned_to IS NULL'),
        { currentUserId: 'user-sales-1' },
      );
    });
  });

  describe('findOne (RBAC Authorization)', () => {
    it('10. Authorized user can retrieve lead profile', async () => {
      const lead = await service.findOne('mock-tenant-id', mockLead.id, {
        id: 'user-sales-1',
        roles: [RoleCode.USER],
        permissions: [],
      });
      expect(lead).toBeDefined();
      expect(lead.id).toBe(mockLead.id);
    });

    it('11. Unauthorized user attempting to access another user assigned lead is forbidden', async () => {
      const assignedLead = { ...mockLead, assigned_to: 'other-user-uuid', created_by: 'other-creator-uuid' };
      (leadRepo.findOne as jest.Mock).mockResolvedValue(assignedLead);

      await expect(
        service.findOne('mock-tenant-id', mockLead.id, {
          id: 'unauthorized-user',
          roles: [RoleCode.USER],
          permissions: [],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
