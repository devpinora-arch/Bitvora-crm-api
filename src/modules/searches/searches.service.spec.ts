import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SearchesService } from './searches.service';
import { Search } from './entities/search.entity';
import { SearchPincode } from './entities/search-pincode.entity';
import { Business } from '../businesses/entities/business.entity';
import { Lead } from '../leads/entities/lead.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';
import { GooglePlacesService } from './google-places.service';
import { IntegrationsConfigService } from '../../config/integrations-config.service';

describe('SearchesService', () => {
  let service: SearchesService;
  let googlePlacesService: GooglePlacesService;

  const mockSearchRepo = {
    create: jest.fn().mockImplementation((dto) => ({ id: 'search-uuid-1', ...dto })),
    save: jest.fn().mockImplementation((entity) => Promise.resolve({ id: 'search-uuid-1', ...entity })),
    findOne: jest.fn().mockResolvedValue({ id: 'search-uuid-1', pincodes: [] }),
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn().mockReturnValue({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    }),
  };

  const mockPincodeRepo = {
    create: jest.fn().mockImplementation((dto) => dto),
    save: jest.fn().mockResolvedValue([]),
  };

  const mockBusinessRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    createQueryBuilder: jest.fn().mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    }),
  };

  const mockLeadRepo = {
    findOne: jest.fn().mockResolvedValue(null),
  };

  const mockCommCatRepo = {
    findOne: jest.fn().mockResolvedValue({ id: 'cat-uuid-1', name: 'Dental Clinics' }),
  };

  const mockCommNicheRepo = {
    findOne: jest.fn().mockResolvedValue({ id: 'niche-uuid-1', name: 'Orthodontics' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SearchesService,
        { provide: getRepositoryToken(Search), useValue: mockSearchRepo },
        { provide: getRepositoryToken(SearchPincode), useValue: mockPincodeRepo },
        { provide: getRepositoryToken(Business), useValue: mockBusinessRepo },
        { provide: getRepositoryToken(Lead), useValue: mockLeadRepo },
        { provide: getRepositoryToken(CommercialCategory), useValue: mockCommCatRepo },
        { provide: getRepositoryToken(CommercialNiche), useValue: mockCommNicheRepo },
        {
          provide: GooglePlacesService,
          useValue: {
            searchByText: jest.fn().mockResolvedValue({
              candidates: [
                {
                  googlePlaceId: 'ChIJ_mock_1',
                  name: 'Apex Dental',
                  address: '12 Cross, 600013',
                  pincode: '600013',
                  pincodeVerified: true,
                  pincodeMatch: 'EXACT',
                  hasWebsite: true,
                  websiteUrl: 'https://apexdental.in',
                  websiteStatus: 'Website Available',
                  leadPotential: 'High',
                  source: 'MOCK_DISCOVERY',
                },
              ],
              nextPageToken: undefined,
              isMock: true,
              provider: 'MOCK_DISCOVERY',
            }),
          },
        },
        {
          provide: IntegrationsConfigService,
          useValue: {
            isGoogleEnabled: jest.fn().mockReturnValue(false),
            isGooglePlacesConfigured: jest.fn().mockReturnValue(false),
            getPublicStatus: jest.fn().mockReturnValue({
              google: { enabled: false, configured: false },
              payment: { provider: 'youpi-pg', upiConfigured: false },
            }),
            reloadConfig: jest.fn().mockReturnValue(true),
          },
        },
      ],
    }).compile();

    service = module.get<SearchesService>(SearchesService);
    googlePlacesService = module.get<GooglePlacesService>(GooglePlacesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should discover leads and return candidates with duplicate and verification status', async () => {
    const result = await service.discoverLeads(
      'user-uuid-1',
      'tenant-uuid-1',
      {
        pincodes: ['600013'],
        commercialCategoryId: 'cat-uuid-1',
        commercialNicheId: 'niche-uuid-1',
      },
    );

    expect(result).toBeDefined();
    expect(result.leads.length).toBe(1);
    expect(result.leads[0].name).toBe('Apex Dental');
    expect(result.leads[0].isDuplicate).toBe(false);
    expect(result.leads[0].status).toBe('Unsaved');
    expect(result.leads[0].pincodeVerified).toBe(true);
    expect(result.leads[0].websiteStatus).toBe('Website Available');
  });

  it('should flag duplicate leads when place ID already exists for the tenant', async () => {
    mockBusinessRepo.findOne.mockResolvedValueOnce({
      id: 'biz-1',
      google_place_id: 'ChIJ_mock_1',
      tenant_id: 'tenant-uuid-1',
    });
    mockLeadRepo.findOne.mockResolvedValueOnce({
      id: 'lead-1',
      lead_number: 'LD-2026-0042',
      tenant_id: 'tenant-uuid-1',
    });

    const result = await service.discoverLeads(
      'user-uuid-1',
      'tenant-uuid-1',
      {
        pincodes: ['600013'],
      },
    );

    expect(result.leads[0].isDuplicate).toBe(true);
    expect(result.leads[0].status).toBe('Duplicate');
    expect(result.leads[0].existingLeadNumber).toBe('LD-2026-0042');
    expect(result.duplicateCount).toBe(1);
  });
});
