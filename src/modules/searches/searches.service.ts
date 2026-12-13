import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Search } from './entities/search.entity';
import { SearchPincode } from './entities/search-pincode.entity';
import { CreateSearchDto } from './dto/create-search.dto';
import { DiscoverLeadsDto } from './dto/discover-leads.dto';
import { SearchStatus } from '../../common/enums';
import { GooglePlacesService, StandardizedLeadCandidate } from './google-places.service';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import { Business } from '../businesses/entities/business.entity';
import { Lead } from '../leads/entities/lead.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';

export interface DiscoveryLeadItem extends StandardizedLeadCandidate {
  id: string; // Deterministic frontend-usable row ID
  commercialCategoryId?: string;
  commercialCategoryName?: string;
  commercialNicheId?: string;
  commercialNicheName?: string;
  isDuplicate: boolean;
  status: 'Unsaved' | 'Saved' | 'Duplicate';
  existingLeadId?: string;
  existingLeadNumber?: string;
}

export interface DiscoveryResultResponse {
  searchId: string;
  totalFound: number;
  qualifiedCount: number;
  duplicateCount: number;
  leads: DiscoveryLeadItem[];
  meta: {
    googleEnabled: boolean;
    googleConfigured: boolean;
    provider: string;
    isMock: boolean;
    pincodes: string[];
    commercialCategory?: string;
    commercialNiche?: string;
  };
}

@Injectable()
export class SearchesService {
  private readonly logger = new Logger(SearchesService.name);

  constructor(
    @InjectRepository(Search)
    private searchRepository: Repository<Search>,
    @InjectRepository(SearchPincode)
    private pincodeRepository: Repository<SearchPincode>,
    @InjectRepository(Business)
    private businessRepository: Repository<Business>,
    @InjectRepository(Lead)
    private leadRepository: Repository<Lead>,
    @InjectRepository(CommercialCategory)
    private commercialCategoryRepo: Repository<CommercialCategory>,
    @InjectRepository(CommercialNiche)
    private commercialNicheRepo: Repository<CommercialNiche>,
    private readonly googlePlacesService: GooglePlacesService,
    private readonly integrationsConfig: IntegrationsConfigService,
  ) {}

  async findAll(userId?: string): Promise<Search[]> {
    const qb = this.searchRepository
      .createQueryBuilder('search')
      .leftJoinAndSelect('search.creator', 'creator')
      .leftJoinAndSelect('search.category', 'category')
      .leftJoinAndSelect('search.pincodes', 'pincodes')
      .orderBy('search.created_at', 'DESC');

    if (userId) {
      qb.where('search.created_by = :userId', { userId });
    }

    return qb.getMany();
  }

  async findOne(id: string): Promise<Search> {
    const search = await this.searchRepository.findOne({
      where: { id },
      relations: ['creator', 'category', 'pincodes'],
    });
    if (!search) {
      throw new NotFoundException(`Search with ID ${id} not found`);
    }
    return search;
  }

  async create(userId: string, dto: CreateSearchDto, tenantId?: string): Promise<Search> {
    const search = this.searchRepository.create({
      tenant_id: tenantId || '00000000-0000-0000-0000-000000000001',
      created_by: userId,
      category_id: dto.categoryId || null,
      radius_km: dto.radiusKm || null,
      minimum_rating: dto.minimumRating || null,
      minimum_reviews: dto.minimumReviews || null,
      website_filter: dto.websiteFilter || null,
      phone_filter: dto.phoneFilter || null,
      max_results: dto.maxResults || 50,
      status: SearchStatus.PENDING,
    });

    const savedSearch = await this.searchRepository.save(search);

    if (dto.pincodes && dto.pincodes.length > 0) {
      const uniquePincodes = Array.from(new Set(dto.pincodes));
      const pincodeEntities = uniquePincodes.map((pincode) =>
        this.pincodeRepository.create({
          search_id: savedSearch.id,
          pincode,
        }),
      );
      await this.pincodeRepository.save(pincodeEntities);
    }

    return this.findOne(savedSearch.id);
  }

  /**
   * Executes Lead Discovery across one or multiple Indian PIN codes
   * utilizing Google Places API (New) or fallback mock when unconfigured.
   */
  async discoverLeads(
    userId: string,
    tenantId: string,
    dto: DiscoverLeadsDto,
  ): Promise<DiscoveryResultResponse> {
    const uniquePincodes = Array.from(new Set(dto.pincodes || []));
    if (uniquePincodes.length === 0) {
      throw new NotFoundException('At least one target PIN code is required for discovery.');
    }

    // 1. Resolve Commercial Category & Niche labels
    let categoryName = dto.categoryName || '';
    let nicheName = '';

    if (dto.commercialCategoryId) {
      const commCat = await this.commercialCategoryRepo.findOne({
        where: { id: dto.commercialCategoryId },
      });
      if (commCat) {
        categoryName = commCat.name;
      }
    }

    if (dto.commercialNicheId) {
      const commNiche = await this.commercialNicheRepo.findOne({
        where: { id: dto.commercialNicheId },
      });
      if (commNiche) {
        nicheName = commNiche.name;
      }
    }

    // 2. Create Search Audit record
    const searchRecord = this.searchRepository.create({
      tenant_id: tenantId,
      created_by: userId,
      radius_km: null,
      minimum_rating: dto.minimumRating || null,
      minimum_reviews: dto.minimumReviews || null,
      website_filter: dto.websiteFilter || 'all',
      max_results: dto.maxResults || 20,
      status: SearchStatus.IN_PROGRESS,
    });
    const savedSearch = await this.searchRepository.save(searchRecord);

    const pincodeEntities = uniquePincodes.map((pin) =>
      this.pincodeRepository.create({
        search_id: savedSearch.id,
        pincode: pin,
      }),
    );
    await this.pincodeRepository.save(pincodeEntities);

    // 3. Query Google Places for each target PIN code
    const allCandidates: StandardizedLeadCandidate[] = [];
    let isMockRun = false;
    let providerName = 'GOOGLE_PLACES_NEW';

    const maxResultsPerPin = Math.max(
      5,
      Math.floor((dto.maxResults || 20) / Math.max(1, uniquePincodes.length)),
    );

    for (const pincode of uniquePincodes) {
      try {
        const result = await this.googlePlacesService.searchByText({
          pincode,
          category: categoryName,
          niche: nicheName,
          keyword: dto.keyword,
          pageSize: maxResultsPerPin,
          userId,
          tenantId,
          searchId: savedSearch.id,
          allowMockIfUnconfigured: dto.allowMockIfUnconfigured !== false,
        });

        isMockRun = result.isMock;
        providerName = result.provider;

        for (const candidate of result.candidates) {
          allCandidates.push(candidate);
        }
      } catch (err: any) {
        this.logger.error(`Error querying Places for pincode ${pincode}: ${err.message}`);
        // If Google API failed with specific message, propagate
        if (!dto.allowMockIfUnconfigured) {
          throw err;
        }
      }
    }

    // 4. Cross-reference against database for duplicate prevention
    const deduplicatedItems: DiscoveryLeadItem[] = [];
    let duplicateCount = 0;

    for (let i = 0; i < allCandidates.length; i++) {
      const cand = allCandidates[i];

      // Website Filter application
      if (dto.websiteFilter === 'with_website' && !cand.hasWebsite) continue;
      if (dto.websiteFilter === 'without_website' && cand.hasWebsite) continue;

      // Rating & Review filter application
      if (dto.minimumRating && (cand.rating || 0) < dto.minimumRating) continue;
      if (dto.minimumReviews && (cand.reviewCount || 0) < dto.minimumReviews) continue;

      let isDuplicate = false;
      let existingLeadId: string | undefined;
      let existingLeadNumber: string | undefined;

      // Check Place ID duplicate within tenant
      if (cand.googlePlaceId) {
        const existingBiz = await this.businessRepository.findOne({
          where: { google_place_id: cand.googlePlaceId, tenant_id: tenantId },
        });

        if (existingBiz) {
          const lead = await this.leadRepository.findOne({
            where: { business_id: existingBiz.id, tenant_id: tenantId },
          });
          if (lead) {
            isDuplicate = true;
            existingLeadId = lead.id;
            existingLeadNumber = lead.lead_number;
            duplicateCount++;
          }
        }
      }

      // Check phone duplicate
      if (!isDuplicate && cand.phone) {
        const cleanPhone = cand.phone.replace(/[\s\-\(\)\.]/g, '');
        const bizWithPhone = await this.businessRepository
          .createQueryBuilder('biz')
          .where('biz.tenant_id = :tenantId', { tenantId })
          .andWhere('biz.phone IS NOT NULL')
          .andWhere("REPLACE(REPLACE(biz.phone, ' ', ''), '-', '') LIKE :phone", {
            phone: `%${cleanPhone.slice(-8)}%`,
          })
          .getOne();

        if (bizWithPhone) {
          const lead = await this.leadRepository.findOne({
            where: { business_id: bizWithPhone.id, tenant_id: tenantId },
          });
          if (lead) {
            isDuplicate = true;
            existingLeadId = lead.id;
            existingLeadNumber = lead.lead_number;
            duplicateCount++;
          }
        }
      }

      const rowId = `cand_${cand.googlePlaceId || i}_${cand.pincode}`;

      deduplicatedItems.push({
        ...cand,
        id: rowId,
        commercialCategoryId: dto.commercialCategoryId,
        commercialCategoryName: categoryName,
        commercialNicheId: dto.commercialNicheId,
        commercialNicheName: nicheName,
        isDuplicate,
        status: isDuplicate ? 'Duplicate' : 'Unsaved',
        existingLeadId,
        existingLeadNumber,
      });
    }

    // 5. Update Search Audit Record
    savedSearch.status = SearchStatus.COMPLETED;
    savedSearch.result_count = allCandidates.length;
    savedSearch.qualified_count = deduplicatedItems.length - duplicateCount;
    savedSearch.completed_at = new Date();
    await this.searchRepository.save(savedSearch);

    return {
      searchId: savedSearch.id,
      totalFound: allCandidates.length,
      qualifiedCount: deduplicatedItems.length,
      duplicateCount,
      leads: deduplicatedItems,
      meta: {
        googleEnabled: this.integrationsConfig.isGoogleEnabled(),
        googleConfigured: this.integrationsConfig.isGooglePlacesConfigured(),
        provider: providerName,
        isMock: isMockRun,
        pincodes: uniquePincodes,
        commercialCategory: categoryName,
        commercialNiche: nicheName,
      },
    };
  }

  /**
   * Safe status endpoint for frontend checks.
   */
  getIntegrationsStatus() {
    return this.integrationsConfig.getPublicStatus();
  }

  /**
   * Reload centralized integrations configuration from disk.
   */
  reloadIntegrationsConfig() {
    this.integrationsConfig.reloadConfig();
    return this.integrationsConfig.getPublicStatus();
  }
}
