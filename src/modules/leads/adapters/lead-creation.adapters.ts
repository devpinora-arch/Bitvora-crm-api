import { LeadPriority, LeadSource, LeadStatus } from '../../../common/enums';
import { ManualCreateLeadDto } from '../dto/manual-create-lead.dto';
import { IngestLeadDto } from '../dto/ingest-lead.dto';

/**
 * Common canonical command for lead creation across all sources:
 * - MANUAL (User-entered leads)
 * - LEAD_FINDER (Ingested territory / Google discovery)
 * - AI_DISCOVERY (Future AI-assisted lead discovery candidate)
 */
export interface CreateLeadCommand {
  source: LeadSource;
  businessData: {
    name: string;
    description?: string | null;
    phone?: string | null;
    altPhone?: string | null;
    email?: string | null;
    contactPerson?: string | null;
    designation?: string | null;
    whatsappNumber?: string | null;
    landlineNumber?: string | null;
    address?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    area?: string | null;
    city?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    websiteUrl?: string | null;
    googleMapsUrl?: string | null;
    googlePlaceId?: string | null;
    rating?: number | null;
    reviewCount?: number;
    businessStatus?: string | null;
    businessSource?: string;
    categoryId?: string | null;
  };
  commercialCategoryId?: string | null;
  commercialNicheId?: string | null;
  categoryName?: string | null;
  status?: LeadStatus;
  priority?: LeadPriority;
  score?: number;
  assignedTo?: string | null;
  sourceSearchId?: string | null;
  externalProvider?: string | null;
  externalPlaceId?: string | null;
  externalReference?: string | null;
  discoveredAt?: Date | null;
  sourceMetadata?: Record<string, any> | null;
  leadNotes?: string | null;
  confirmDuplicate?: boolean;
}

/**
 * Future AI Candidate Interface (Design contract for future AI Discovery)
 * Maps candidate suggestions into canonical lead creation command.
 * Ensures AI cannot bypass validation, deduplication, or master taxonomy.
 */
export interface FutureAiDiscoveredLeadDto {
  candidateBusinessName: string;
  candidateDescription?: string;
  suggestedCommercialCategoryId: string;
  suggestedCommercialNicheId?: string;
  pincode: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  confidenceScore?: number;
  aiModelVersion?: string;
  rawDiscoveryPayload?: Record<string, any>;
}

export class ManualLeadAdapter {
  static toCommand(dto: ManualCreateLeadDto): CreateLeadCommand {
    // Construct full address from parts if combined address is missing
    const addressParts = [
      dto.addressLine1,
      dto.addressLine2,
      dto.areaLocality,
      dto.city,
      dto.district,
      dto.state,
      dto.pincode,
    ].filter(Boolean);

    const fullAddress = addressParts.join(', ');

    return {
      source: LeadSource.MANUAL,
      businessData: {
        name: dto.businessName.trim(),
        description: dto.businessDescription?.trim() || null,
        phone: dto.primaryMobileNumber?.trim() || null,
        altPhone: dto.alternativeMobileNumber?.trim() || null,
        email: dto.emailAddress?.trim() || null,
        contactPerson: dto.contactPersonName?.trim() || null,
        designation: dto.designation?.trim() || null,
        whatsappNumber: dto.whatsappNumber?.trim() || null,
        landlineNumber: dto.landlineNumber?.trim() || null,
        address: fullAddress || null,
        addressLine1: dto.addressLine1?.trim() || null,
        addressLine2: dto.addressLine2?.trim() || null,
        area: dto.areaLocality?.trim() || null,
        city: dto.city?.trim() || null,
        district: dto.district?.trim() || null,
        state: dto.state?.trim() || null,
        pincode: dto.pincode.trim(),
        country: dto.country?.trim() || 'India',
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
        websiteUrl: dto.businessWebsite?.trim() || null,
        googleMapsUrl: dto.googleBusinessProfileUrl?.trim() || null,
        googlePlaceId: null, // Manual leads never have fabricated provider IDs
        businessSource: 'MANUAL',
      },
      commercialCategoryId: dto.commercialCategoryId,
      commercialNicheId: dto.commercialNicheId || null,
      status: dto.status || LeadStatus.NEW,
      priority: dto.priority || LeadPriority.LOW,
      score: 75, // Default baseline score for verified manual business entry
      assignedTo: dto.assignedTo || null,
      externalProvider: null,
      externalPlaceId: null,
      externalReference: null,
      discoveredAt: new Date(),
      sourceMetadata: {
        entry_channel: 'MANUAL_DASHBOARD',
        has_business_type: !!dto.businessType,
        business_type: dto.businessType || null,
      },
      leadNotes: dto.leadNotes?.trim() || null,
      confirmDuplicate: dto.confirmDuplicate || false,
    };
  }
}

export class LeadFinderAdapter {
  static toCommand(dto: IngestLeadDto): CreateLeadCommand {
    const sourceVal = dto.isDemo
      ? 'DEMO_DISCOVERY'
      : (dto.source || (dto.googlePlaceId ? 'GOOGLE_PLACES' : 'TERRITORY_DISCOVERY'));

    return {
      source: LeadSource.LEAD_FINDER,
      businessData: {
        name: dto.name.trim(),
        phone: dto.phone?.trim() || null,
        address: dto.address?.trim() || null,
        pincode: dto.pincode?.trim() || null,
        rating: dto.rating !== undefined ? dto.rating : null,
        reviewCount: dto.reviewCount !== undefined ? dto.reviewCount : 0,
        websiteUrl: dto.websiteUrl?.trim() || null,
        googlePlaceId: dto.googlePlaceId?.trim() || null,
        businessSource: sourceVal,
        categoryId: dto.categoryId || null,
      },
      commercialCategoryId: dto.commercialCategoryId || null,
      commercialNicheId: dto.commercialNicheId || null,
      categoryName: dto.categoryName || null,
      status: LeadStatus.NEW,
      priority: dto.priority || LeadPriority.MEDIUM,
      score: dto.score !== undefined ? dto.score : 80,
      assignedTo: null,
      externalProvider: dto.googlePlaceId ? 'GOOGLE_PLACES' : sourceVal,
      externalPlaceId: dto.googlePlaceId?.trim() || null,
      externalReference: dto.googlePlaceId?.trim() || null,
      discoveredAt: new Date(),
      sourceMetadata: {
        is_demo: !!dto.isDemo,
        discovery_source: sourceVal,
      },
      confirmDuplicate: false, // Ingest handles duplicate returning existing lead
    };
  }
}

export class AiDiscoveryAdapter {
  static toCommand(dto: FutureAiDiscoveredLeadDto): CreateLeadCommand {
    return {
      source: LeadSource.AI_DISCOVERY,
      businessData: {
        name: dto.candidateBusinessName.trim(),
        description: dto.candidateDescription?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        pincode: dto.pincode.trim(),
        city: dto.city?.trim() || null,
        state: dto.state?.trim() || null,
        country: dto.country?.trim() || 'India',
        websiteUrl: dto.websiteUrl?.trim() || null,
        businessSource: 'AI_DISCOVERY',
      },
      commercialCategoryId: dto.suggestedCommercialCategoryId,
      commercialNicheId: dto.suggestedCommercialNicheId || null,
      status: LeadStatus.NEW,
      priority: LeadPriority.MEDIUM,
      score: dto.confidenceScore ? Math.round(dto.confidenceScore * 100) : 70,
      assignedTo: null,
      externalProvider: 'AI_AGENT',
      externalReference: dto.aiModelVersion || null,
      discoveredAt: new Date(),
      sourceMetadata: {
        ai_model_version: dto.aiModelVersion,
        confidence_score: dto.confidenceScore,
        raw_discovery_payload: dto.rawDiscoveryPayload || null,
      },
      confirmDuplicate: false,
    };
  }
}
