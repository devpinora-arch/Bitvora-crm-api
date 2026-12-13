import { Test, TestingModule } from '@nestjs/testing';
import { GooglePlacesService } from './google-places.service';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import { ApiUsageService } from '../api-usage/api-usage.service';
import { BadRequestException } from '@nestjs/common';

describe('GooglePlacesService', () => {
  let service: GooglePlacesService;
  let integrationsConfig: IntegrationsConfigService;
  let apiUsageService: ApiUsageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GooglePlacesService,
        {
          provide: IntegrationsConfigService,
          useValue: {
            isGooglePlacesConfigured: jest.fn().mockReturnValue(false),
            isGoogleEnabled: jest.fn().mockReturnValue(false),
            getGooglePlacesConfig: jest.fn().mockReturnValue({
              apiKey: '',
              apiVersion: 'new',
              textSearchEndpoint: 'https://places.googleapis.com/v1/places:searchText',
              pageSize: 20,
              maxPagesPerSearch: 1,
              maxRequestsPerMinute: 10,
              searchTimeoutMs: 15000,
            }),
          },
        },
        {
          provide: ApiUsageService,
          useValue: {
            record: jest.fn().mockResolvedValue({ id: 'mock-usage-id' }),
          },
        },
      ],
    }).compile();

    service = module.get<GooglePlacesService>(GooglePlacesService);
    integrationsConfig = module.get<IntegrationsConfigService>(IntegrationsConfigService);
    apiUsageService = module.get<ApiUsageService>(ApiUsageService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should reject search when unconfigured and mock is disallowed', async () => {
    await expect(
      service.searchByText({
        pincode: '600013',
        allowMockIfUnconfigured: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should return mock candidates when unconfigured and allowMockIfUnconfigured is true', async () => {
    const res = await service.searchByText({
      pincode: '600013',
      category: 'Dental Clinics',
      allowMockIfUnconfigured: true,
    });

    expect(res.isMock).toBe(true);
    expect(res.provider).toBe('MOCK_DISCOVERY');
    expect(res.candidates.length).toBeGreaterThan(0);
    expect(res.candidates[0].pincode).toBe('600013');
    expect(res.candidates[0].pincodeVerified).toBe(true);
  });

  it('should correctly classify website availability and pincode accuracy', async () => {
    const res = await service.searchByText({
      pincode: '600021',
      category: 'Textiles',
      allowMockIfUnconfigured: true,
    });

    // Verify candidates contain proper websiteStatus
    const hasWebsiteItem = res.candidates.find((c) => c.hasWebsite);
    const noWebsiteItem = res.candidates.find((c) => !c.hasWebsite);

    if (hasWebsiteItem) {
      expect(hasWebsiteItem.websiteStatus).toBe('Website Available');
      expect(hasWebsiteItem.websiteUrl).toBeDefined();
    }

    if (noWebsiteItem) {
      expect(noWebsiteItem.websiteStatus).toBe('No Website Listed');
      expect(noWebsiteItem.websiteUrl).toBeUndefined();
    }

    // Verify pincode match classification
    for (const cand of res.candidates) {
      expect(['EXACT', 'MISMATCH', 'UNVERIFIED']).toContain(cand.pincodeMatch);
      if (cand.pincodeMatch === 'EXACT') {
        expect(cand.pincodeVerified).toBe(true);
      }
    }
  });

  it('should support example test pincodes 600013, 600021, 600040, 600050, 600076', async () => {
    const testPins = ['600013', '600021', '600040', '600050', '600076'];
    for (const pin of testPins) {
      const res = await service.searchByText({
        pincode: pin,
        category: 'Commercial Enterprises',
        allowMockIfUnconfigured: true,
      });
      expect(res.candidates.length).toBeGreaterThan(0);
    }
  });
});
