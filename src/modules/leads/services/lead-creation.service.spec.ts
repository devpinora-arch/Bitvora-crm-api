import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { LeadCreationService } from './lead-creation.service';
import { Business } from '../../businesses/entities/business.entity';
import { Lead } from '../entities/lead.entity';
import { LeadStatusHistory } from '../entities/lead-status-history.entity';
import { LeadNote } from '../entities/lead-note.entity';
import { CommercialCategory } from '../../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../../commercial-categories/entities/commercial-niche.entity';
import { CommercialMasterStatus, LeadPriority, LeadSource, LeadStatus } from '../../../common/enums';
import { ManualLeadAdapter } from '../adapters/lead-creation.adapters';

describe('LeadCreationService (Manual Entry & Unified Pipeline)', () => {
  let service: LeadCreationService;
  let dataSourceMock: any;
  let managerMock: any;

  const mockActiveCategory: Partial<CommercialCategory> = {
    id: 'comm-cat-active-1',
    name: 'Healthcare & Medical',
    code: 'HEALTHCARE',
    status: CommercialMasterStatus.ACTIVE,
  };

  const mockInactiveCategory: Partial<CommercialCategory> = {
    id: 'comm-cat-inactive-1',
    name: 'Inactive Category',
    code: 'INACTIVE_CAT',
    status: CommercialMasterStatus.INACTIVE,
  };

  const mockActiveNiche: Partial<CommercialNiche> = {
    id: 'comm-niche-active-1',
    name: 'Dental Clinics & Orthodontics',
    code: 'DENTAL',
    category_id: 'comm-cat-active-1',
    status: CommercialMasterStatus.ACTIVE,
  };

  const mockInactiveNiche: Partial<CommercialNiche> = {
    id: 'comm-niche-inactive-1',
    name: 'Inactive Dental',
    code: 'INACTIVE_DENTAL',
    category_id: 'comm-cat-active-1',
    status: CommercialMasterStatus.INACTIVE,
  };

  const mockSavedBusiness: Partial<Business> = {
    id: 'biz-saved-uuid-1',
    tenant_id: 'mock-tenant-id',
    name: 'Apex Dental Care',
    pincode: '560034',
    phone: '+91 98200 12345',
    email: 'dr.apex@gmail.com',
    source: 'MANUAL',
  };

  const mockSavedLead: Partial<Lead> = {
    id: 'lead-saved-uuid-1',
    tenant_id: 'mock-tenant-id',
    lead_number: 'LD-2026-0099',
    business_id: 'biz-saved-uuid-1',
    status: LeadStatus.NEW,
    source: LeadSource.MANUAL,
    priority: LeadPriority.LOW,
    commercial_category_id: 'comm-cat-active-1',
    commercial_niche_id: 'comm-niche-active-1',
  };

  let businessRepoMock: any;
  let leadRepoMock: any;
  let statusHistoryRepoMock: any;
  let noteRepoMock: any;
  let commCatRepoMock: any;
  let commNicheRepoMock: any;

  beforeEach(async () => {
    businessRepoMock = {
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(null),
      }),
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'biz-saved-uuid-1' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: data.id || 'biz-saved-uuid-1' })),
    };

    leadRepoMock = {
      count: jest.fn().mockResolvedValue(5),
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.id === 'lead-saved-uuid-1') return Promise.resolve(mockSavedLead);
        return Promise.resolve(null);
      }),
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'lead-saved-uuid-1' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: data.id || 'lead-saved-uuid-1' })),
    };

    statusHistoryRepoMock = {
      create: jest.fn().mockImplementation((d) => d),
      save: jest.fn().mockImplementation((d) => Promise.resolve(d)),
    };

    noteRepoMock = {
      create: jest.fn().mockImplementation((d) => d),
      save: jest.fn().mockImplementation((d) => Promise.resolve(d)),
    };

    commCatRepoMock = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.id === 'comm-cat-active-1') return Promise.resolve(mockActiveCategory);
        if (where?.id === 'comm-cat-inactive-1') return Promise.resolve(mockInactiveCategory);
        return Promise.resolve(null);
      }),
    };

    commNicheRepoMock = {
      count: jest.fn().mockImplementation(({ where }) => {
        if (where?.category_id === 'comm-cat-active-1') return Promise.resolve(1);
        return Promise.resolve(0);
      }),
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where?.id === 'comm-niche-active-1' && where?.category_id === 'comm-cat-active-1') {
          return Promise.resolve(mockActiveNiche);
        }
        if (where?.id === 'comm-niche-inactive-1') {
          return Promise.resolve(mockInactiveNiche);
        }
        return Promise.resolve(null);
      }),
    };

    managerMock = {
      getRepository: jest.fn().mockImplementation((entity) => {
        if (entity === Business) return businessRepoMock;
        if (entity === Lead) return leadRepoMock;
        if (entity === LeadStatusHistory) return statusHistoryRepoMock;
        if (entity === LeadNote) return noteRepoMock;
        if (entity === CommercialCategory) return commCatRepoMock;
        if (entity === CommercialNiche) return commNicheRepoMock;
        return {
          findOne: jest.fn().mockResolvedValue(null),
          find: jest.fn().mockResolvedValue([]),
        };
      }),
    };

    dataSourceMock = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(managerMock)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeadCreationService,
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    service = module.get<LeadCreationService>(LeadCreationService);
  });

  describe('createLead (Manual source)', () => {
    it('1. Successfully creates manual lead with required fields and returns persisted lead', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
        commercialNicheId: 'comm-niche-active-1',
      });

      const result = await service.createLead('mock-tenant-id', 'user-sales-1', command);

      expect(result).toBeDefined();
      expect(result.lead).toBeDefined();
      expect(result.isDuplicate).toBe(false);
      expect(businessRepoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Apex Dental Care',
          pincode: '560034',
          source: 'MANUAL',
        }),
      );
      expect(leadRepoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({
          source: LeadSource.MANUAL,
          status: LeadStatus.NEW,
          commercial_category_id: 'comm-cat-active-1',
          commercial_niche_id: 'comm-niche-active-1',
        }),
      );
    });

    it('2. Successfully creates manual lead with all optional fields and audit info', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        businessDescription: 'Leading multispecialty dental hospital',
        businessWebsite: 'https://apexdentalcare.in',
        googleBusinessProfileUrl: 'https://maps.google.com/?cid=123',
        contactPersonName: 'Dr. Ramesh Sharma',
        designation: 'Head of Surgery',
        primaryMobileNumber: '+91 98200 12345',
        alternativeMobileNumber: '+91 98200 54321',
        emailAddress: 'dr.ramesh@apexdentalcare.in',
        whatsappNumber: '+91 98200 12345',
        landlineNumber: '080-25531234',
        addressLine1: 'Suite 402, Meridian Tower',
        addressLine2: 'Koramangala 4th Block',
        areaLocality: 'Koramangala',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        pincode: '560034',
        country: 'India',
        latitude: 12.9352,
        longitude: 77.6245,
        commercialCategoryId: 'comm-cat-active-1',
        commercialNicheId: 'comm-niche-active-1',
        priority: LeadPriority.HIGH,
        leadNotes: 'Urgent follow-up requested by doctor',
      });

      const result = await service.createLead('mock-tenant-id', 'user-sales-1', command);

      expect(result.lead).toBeDefined();
      expect(businessRepoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Leading multispecialty dental hospital',
          contact_person: 'Dr. Ramesh Sharma',
          designation: 'Head of Surgery',
          alt_phone: '+91 98200 54321',
          email: 'dr.ramesh@apexdentalcare.in',
          whatsapp_number: '+91 98200 12345',
          landline_number: '080-25531234',
          city: 'Bengaluru',
          state: 'Karnataka',
          website_url: 'https://apexdentalcare.in',
        }),
      );
      expect(noteRepoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({
          note: 'Urgent follow-up requested by doctor',
          created_by: 'user-sales-1',
        }),
      );
    });

    it('3. Rejects empty business name with BadRequestException', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: '   ',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
      });

      await expect(service.createLead('mock-tenant-id', 'user-sales-1', command)).rejects.toThrow(BadRequestException);
    });

    it('4. Rejects inactive category with BadRequestException', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-inactive-1',
      });

      await expect(service.createLead('mock-tenant-id', 'user-sales-1', command)).rejects.toThrow(
        /inactive and ineligible/,
      );
    });

    it('5. Rejects inactive niche with BadRequestException', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
        commercialNicheId: 'comm-niche-inactive-1',
      });

      await expect(service.createLead('mock-tenant-id', 'user-sales-1', command)).rejects.toThrow(
        /inactive and ineligible/,
      );
    });

    it('6. Rejects missing niche when active category has active niches in manual entry', async () => {
      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
        // commercialNicheId omitted
      });

      await expect(service.createLead('mock-tenant-id', 'user-sales-1', command)).rejects.toThrow(
        /requires selecting an active Commercial Niche/,
      );
    });

    it('7. Duplicate detection: Throws ConflictException when duplicate business lead exists without confirmation', async () => {
      businessRepoMock.createQueryBuilder = jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(mockSavedBusiness),
      });

      leadRepoMock.findOne = jest.fn().mockResolvedValue(mockSavedLead);

      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
        commercialNicheId: 'comm-niche-active-1',
        confirmDuplicate: false,
      });

      await expect(service.createLead('mock-tenant-id', 'user-sales-1', command)).rejects.toThrow(ConflictException);
    });

    it('8. Duplicate detection: Successfully creates lead when authorized user confirms duplicate', async () => {
      businessRepoMock.createQueryBuilder = jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(mockSavedBusiness),
      });

      leadRepoMock.findOne = jest.fn().mockImplementation(({ where }) => {
        if (where?.id === 'lead-saved-uuid-1') return Promise.resolve(mockSavedLead);
        if (where?.business_id) return Promise.resolve(mockSavedLead);
        return Promise.resolve(null);
      });

      const command = ManualLeadAdapter.toCommand({
        businessName: 'Apex Dental Care',
        pincode: '560034',
        commercialCategoryId: 'comm-cat-active-1',
        commercialNicheId: 'comm-niche-active-1',
        confirmDuplicate: true,
      });

      const result = await service.createLead('mock-tenant-id', 'user-sales-1', command);
      expect(result).toBeDefined();
      expect(result.lead).toBeDefined();
    });
  });
});
