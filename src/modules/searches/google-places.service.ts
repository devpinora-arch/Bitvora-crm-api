import {
  Injectable,
  Logger,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import { ApiUsageService } from '../api-usage/api-usage.service';

export interface GooglePlaceResult {
  id: string; // Google Place ID
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  addressComponents?: Array<{
    longText: string;
    shortText: string;
    types: string[];
  }>;
  location?: {
    latitude: number;
    longitude: number;
  };
  rating?: number;
  userRatingCount?: number;
  websiteUri?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  googleMapsUri?: string;
  primaryType?: string;
  types?: string[];
}

export interface GooglePlacesSearchResponse {
  places?: GooglePlaceResult[];
  nextPageToken?: string;
}

export interface StandardizedLeadCandidate {
  googlePlaceId: string;
  name: string;
  address: string;
  pincode: string;
  pincodeVerified: boolean;
  pincodeMatch: 'EXACT' | 'MISMATCH' | 'UNVERIFIED';
  extractedPostalCode?: string;
  phone?: string;
  rating?: number;
  reviewCount?: number;
  hasWebsite: boolean;
  websiteUrl?: string;
  websiteStatus: 'Website Available' | 'No Website Listed' | 'Website Status Unknown';
  googleMapsUrl?: string;
  primaryType?: string;
  types?: string[];
  latitude?: number;
  longitude?: number;
  leadPotential: 'High' | 'Medium' | 'Low';
  source: 'GOOGLE_PLACES' | 'MOCK_DISCOVERY';
}

@Injectable()
export class GooglePlacesService {
  private readonly logger = new Logger(GooglePlacesService.name);

  // In-memory rate limiting sliding window (per minute)
  private requestTimestamps: number[] = [];

  constructor(
    private readonly integrationsConfig: IntegrationsConfigService,
    private readonly apiUsageService: ApiUsageService,
  ) {}

  /**
   * Executes a text search using Google Places API (New) with rate limiting,
   * timeout control, field masking, and accuracy checks.
   */
  async searchByText(params: {
    pincode: string;
    category?: string;
    niche?: string;
    keyword?: string;
    pageSize?: number;
    pageToken?: string;
    userId?: string;
    tenantId?: string;
    searchId?: string;
    allowMockIfUnconfigured?: boolean;
  }): Promise<{
    candidates: StandardizedLeadCandidate[];
    nextPageToken?: string;
    isMock: boolean;
    provider: string;
  }> {
    const isConfigured = this.integrationsConfig.isGooglePlacesConfigured();

    if (!isConfigured) {
      if (params.allowMockIfUnconfigured) {
        this.logger.warn(
          'Google Places API key is not configured or disabled. Returning high-fidelity mock discovery candidates for development/testing.',
        );
        const mockCandidates = this.generateMockCandidates(params);
        return {
          candidates: mockCandidates,
          isMock: true,
          provider: 'MOCK_DISCOVERY',
        };
      }

      throw new BadRequestException(
        'Google Places API is not configured or disabled. Please update pinora-api/config/integrations.local.json with your Google API key and set "enabled": true.',
      );
    }

    const config = this.integrationsConfig.getGooglePlacesConfig();

    // 1. Rate Limiting Enforcement
    this.enforceRateLimit(config.maxRequestsPerMinute);

    // 2. Query Construction
    const queryParts: string[] = [];
    if (params.keyword?.trim()) queryParts.push(params.keyword.trim());
    if (params.niche?.trim()) queryParts.push(params.niche.trim());
    else if (params.category?.trim()) queryParts.push(params.category.trim());
    queryParts.push(params.pincode.trim());
    queryParts.push('India');

    const textQuery = queryParts.join(' ');

    // 3. Explicit Field Mask to prevent wildcard usage and control API cost
    const fieldMask = [
      'places.id',
      'places.displayName',
      'places.formattedAddress',
      'places.shortFormattedAddress',
      'places.addressComponents',
      'places.location',
      'places.rating',
      'places.userRatingCount',
      'places.websiteUri',
      'places.nationalPhoneNumber',
      'places.internationalPhoneNumber',
      'places.googleMapsUri',
      'places.primaryType',
      'places.types',
      'nextPageToken',
    ].join(',');

    const payload: Record<string, any> = {
      textQuery,
      pageSize: Math.min(config.pageSize, params.pageSize || 20),
    };

    if (params.pageToken) {
      payload.pageToken = params.pageToken;
    }

    // 4. Request with timeout and controlled retry
    const resData = await this.executePlacesRequest(
      config.textSearchEndpoint,
      config.apiKey,
      fieldMask,
      payload,
      config.searchTimeoutMs,
      params.userId,
      params.searchId,
    );

    const places = resData.places || [];

    // 5. Transform and validate results
    const candidates = places.map((place) =>
      this.standardizeCandidate(place, params.pincode, 'GOOGLE_PLACES'),
    );

    return {
      candidates,
      nextPageToken: resData.nextPageToken,
      isMock: false,
      provider: 'GOOGLE_PLACES_NEW',
    };
  }

  /**
   * Enforces server-side rate limits using a rolling 1-minute window.
   */
  private enforceRateLimit(maxPerMinute: number): void {
    const now = Date.now();
    const oneMinuteAgo = now - 60000;

    // Prune timestamps older than 1 minute
    this.requestTimestamps = this.requestTimestamps.filter((t) => t > oneMinuteAgo);

    if (this.requestTimestamps.length >= maxPerMinute) {
      this.logger.warn(
        `Rate limit exceeded: ${this.requestTimestamps.length} requests in last 60 seconds (Limit: ${maxPerMinute}/min)`,
      );
      throw new HttpException(
        `Google Places API request rate limit reached (${maxPerMinute} req/min). Please pause for a few seconds before searching again.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.requestTimestamps.push(now);
  }

  /**
   * Executes HTTP POST request to Google Places API (New) with timeout and controlled single retry on network/server error.
   */
  private async executePlacesRequest(
    endpoint: string,
    apiKey: string,
    fieldMask: string,
    payload: any,
    timeoutMs: number,
    userId?: string,
    searchId?: string,
  ): Promise<GooglePlacesSearchResponse> {
    const makeAttempt = async (): Promise<Response> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': fieldMask,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        return response;
      } finally {
        clearTimeout(timer);
      }
    };

    let response: Response;
    try {
      response = await makeAttempt();
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new HttpException(
          `Google Places API request timed out after ${timeoutMs}ms.`,
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      // Single retry for transient network failure
      this.logger.warn(`Initial Google Places request failed: ${err.message}. Retrying once...`);
      try {
        response = await makeAttempt();
      } catch (retryErr: any) {
        throw new HttpException(
          `Google Places API connectivity failure: ${retryErr.message}`,
          HttpStatus.BAD_GATEWAY,
        );
      }
    }

    // Record API usage in audit log
    await this.recordUsageLog(userId, searchId, response.status);

    if (!response.ok) {
      const errorText = await response.text();
      let parsedError: any = {};
      try {
        parsedError = JSON.parse(errorText);
      } catch {
        parsedError = { message: errorText };
      }

      const googleMsg = parsedError?.error?.message || errorText;
      const googleStatus = parsedError?.error?.status || response.status;

      this.logger.error(`Google Places API returned HTTP ${response.status} [${googleStatus}]: ${googleMsg}`);

      if (response.status === 401 || response.status === 403) {
        throw new HttpException(
          `Google Places API authentication failure: ${googleMsg}. Check that your API key is valid and has Places API (New) enabled.`,
          HttpStatus.UNAUTHORIZED,
        );
      } else if (response.status === 429 || googleStatus === 'RESOURCE_EXHAUSTED') {
        throw new HttpException(
          `Google Places API quota exceeded: ${googleMsg}. Please check Google Cloud billing and quotas.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new HttpException(
        `Google Places API error: ${googleMsg}`,
        response.status >= 500 ? HttpStatus.BAD_GATEWAY : HttpStatus.BAD_REQUEST,
      );
    }

    return response.json();
  }

  /**
   * Standardizes a Google Place result into a consistent lead candidate with
   * postal code accuracy validation and website availability classification.
   */
  private standardizeCandidate(
    place: GooglePlaceResult,
    targetPincode: string,
    source: 'GOOGLE_PLACES' | 'MOCK_DISCOVERY',
  ): StandardizedLeadCandidate {
    const name = place.displayName?.text || 'Business Name Unavailable';
    const address = place.formattedAddress || place.shortFormattedAddress || '';

    // 1. Postal Code Extraction & Accuracy Verification
    let extractedPostalCode: string | undefined;

    if (place.addressComponents && Array.isArray(place.addressComponents)) {
      const postalComp = place.addressComponents.find((c) =>
        c.types?.includes('postal_code'),
      );
      if (postalComp) {
        extractedPostalCode = postalComp.longText || postalComp.shortText;
      }
    }

    if (!extractedPostalCode && address) {
      const match = address.match(/\b([1-9][0-9]{5})\b/);
      if (match) {
        extractedPostalCode = match[1];
      }
    }

    let pincodeMatch: 'EXACT' | 'MISMATCH' | 'UNVERIFIED' = 'UNVERIFIED';
    let pincodeVerified = false;

    if (extractedPostalCode) {
      if (extractedPostalCode.trim() === targetPincode.trim()) {
        pincodeMatch = 'EXACT';
        pincodeVerified = true;
      } else {
        pincodeMatch = 'MISMATCH';
        pincodeVerified = false;
      }
    } else {
      pincodeMatch = 'UNVERIFIED';
      pincodeVerified = false;
    }

    // 2. Website Availability Classification
    let websiteStatus: 'Website Available' | 'No Website Listed' | 'Website Status Unknown' =
      'Website Status Unknown';
    let hasWebsite = false;
    let websiteUrl: string | undefined;

    if (place.websiteUri && place.websiteUri.trim().length > 0) {
      websiteStatus = 'Website Available';
      hasWebsite = true;
      websiteUrl = place.websiteUri.trim();
    } else if (place.websiteUri === '' || place.websiteUri === undefined) {
      // Missing websiteUri does NOT mean the business has no web presence at all,
      // it means none is listed in the Google Places profile.
      websiteStatus = 'No Website Listed';
      hasWebsite = false;
    }

    // 3. Lead Potential Score Calculation
    const rating = Number(place.rating) || 0;
    const reviewCount = Number(place.userRatingCount) || 0;
    const hasPhone = Boolean(place.nationalPhoneNumber || place.internationalPhoneNumber);

    let potential: 'High' | 'Medium' | 'Low' = 'Low';
    if (rating >= 4.0 && reviewCount >= 15 && hasPhone) {
      potential = 'High';
    } else if (rating >= 3.5 || reviewCount >= 5 || hasPhone) {
      potential = 'Medium';
    }

    return {
      googlePlaceId: place.id,
      name,
      address,
      pincode: extractedPostalCode || targetPincode,
      pincodeVerified,
      pincodeMatch,
      extractedPostalCode,
      phone: place.nationalPhoneNumber || place.internationalPhoneNumber || undefined,
      rating: rating > 0 ? rating : undefined,
      reviewCount: reviewCount > 0 ? reviewCount : 0,
      hasWebsite,
      websiteUrl,
      websiteStatus,
      googleMapsUrl: place.googleMapsUri,
      primaryType: place.primaryType,
      types: place.types,
      latitude: place.location?.latitude,
      longitude: place.location?.longitude,
      leadPotential: potential,
      source,
    };
  }

  /**
   * Generates realistic discovery candidates for test pincodes
   * (e.g. 600013, 600021, 600040, 600050, 600076) when Google credentials are not yet configured.
   */
  private generateMockCandidates(params: {
    pincode: string;
    category?: string;
    niche?: string;
    keyword?: string;
  }): StandardizedLeadCandidate[] {
    const pin = params.pincode || '600013';
    const cat = params.niche || params.category || 'Retail & Commercial Enterprises';

    const localityMap: Record<string, string> = {
      '600013': 'Royapuram, Chennai',
      '600021': 'Washermanpet, Chennai',
      '600040': 'Anna Nagar West, Chennai',
      '600050': 'Padi / Ambattur, Chennai',
      '600076': 'Kolathur, Chennai',
      '560034': 'Koramangala, Bangalore',
      '560038': 'Indiranagar, Bangalore',
    };

    const locality = localityMap[pin] || `District Sector, PIN ${pin}`;

    const samplePrefixes = [
      'Supreme',
      'Vanguard',
      'Apex Prime',
      'Horizon',
      'Royal',
      'Nova Crest',
      'Zenith',
      'Metro Star',
    ];

    return samplePrefixes.slice(0, 8).map((prefix, idx) => {
      const placeId = `ChIJ_mock_${pin}_${idx}_${prefix.toLowerCase().replace(/\s+/g, '')}`;
      const hasWeb = idx % 2 === 0;
      const isMismatch = idx === 6; // 1 deliberate mismatch candidate to test pincode validation UI

      const candidatePincode = isMismatch ? '600001' : pin;
      const candidateAddress = `${12 + idx * 4}, Commercial High Street, Near Market Junction, ${locality} - ${candidatePincode}`;

      const rating = Number((4.0 + (idx % 10) * 0.1).toFixed(1));
      const reviewCount = 18 + idx * 14;

      return {
        googlePlaceId: placeId,
        name: `${prefix} ${cat}`,
        address: candidateAddress,
        pincode: candidatePincode,
        pincodeVerified: !isMismatch,
        pincodeMatch: isMismatch ? 'MISMATCH' : 'EXACT',
        extractedPostalCode: candidatePincode,
        phone: `+91 ${98400 + idx} ${12340 + idx}`,
        rating,
        reviewCount,
        hasWebsite: hasWeb,
        websiteUrl: hasWeb ? `https://${prefix.toLowerCase().replace(/\s+/g, '')}-india.com` : undefined,
        websiteStatus: hasWeb ? 'Website Available' : 'No Website Listed',
        googleMapsUrl: `https://maps.google.com/?cid=mock_${placeId}`,
        primaryType: 'establishment',
        types: ['establishment', 'point_of_interest'],
        latitude: 13.0827 + idx * 0.005,
        longitude: 80.2707 + idx * 0.005,
        leadPotential: rating >= 4.4 ? 'High' : rating >= 4.0 ? 'Medium' : 'Low',
        source: 'MOCK_DISCOVERY',
      };
    });
  }

  /**
   * Records API usage to the audit table for administrative usage tracking and cost analysis.
   */
  private async recordUsageLog(
    userId?: string,
    searchId?: string,
    httpStatus?: number,
  ): Promise<void> {
    try {
      await this.apiUsageService.record(userId || null, {
        searchId: searchId || null,
        provider: 'GOOGLE_PLACES',
        operation: 'TEXT_SEARCH_NEW',
        requestCount: 1,
        estimatedCost: 0.032, // Approx cost per Google Places Text Search (New) request in USD
        status: httpStatus === 200 ? 'SUCCESS' : `HTTP_${httpStatus}`,
      });
    } catch (err: any) {
      this.logger.warn(`Failed to record API usage log: ${err.message}`);
    }
  }
}
