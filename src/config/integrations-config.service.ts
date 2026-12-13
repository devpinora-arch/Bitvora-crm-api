import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export interface GooglePlacesConfig {
  apiKey: string;
  apiVersion: string;
  textSearchEndpoint: string;
  pageSize: number;
  maxPagesPerSearch: number;
  maxRequestsPerMinute: number;
  searchTimeoutMs: number;
}

export interface GoogleConfig {
  enabled: boolean;
  places: GooglePlacesConfig;
}

export interface PaymentUpiConfig {
  id: string;
  payeeName: string;
  currency: string;
}

export interface PaymentConfig {
  provider: string;
  upi: PaymentUpiConfig;
}

export interface IntegrationsConfig {
  google: GoogleConfig;
  payment: PaymentConfig;
}

export interface IntegrationsPublicStatus {
  google: {
    enabled: boolean;
    configured: boolean;
    apiVersion: string;
    pageSize: number;
    maxPagesPerSearch: number;
    maxRequestsPerMinute: number;
  };
  payment: {
    provider: string;
    upiConfigured: boolean;
    payeeName: string;
    currency: string;
  };
}

@Injectable()
export class IntegrationsConfigService implements OnModuleInit {
  private readonly logger = new Logger(IntegrationsConfigService.name);
  private config: IntegrationsConfig;
  private resolvedConfigPath: string;

  constructor() {
    this.config = this.getDefaultConfig();
  }

  onModuleInit() {
    this.loadConfig();
  }

  private getDefaultConfig(): IntegrationsConfig {
    return {
      google: {
        enabled: false,
        places: {
          apiKey: '',
          apiVersion: 'new',
          textSearchEndpoint: 'https://places.googleapis.com/v1/places:searchText',
          pageSize: 20,
          maxPagesPerSearch: 1,
          maxRequestsPerMinute: 10,
          searchTimeoutMs: 15000,
        },
      },
      payment: {
        provider: 'youpi-pg',
        upi: {
          id: '',
          payeeName: 'Bithaven Technology Solutions',
          currency: 'INR',
        },
      },
    };
  }

  /**
   * Loads and validates the centralized integration configuration from JSON and environment.
   */
  public loadConfig(): void {
    const customPath = process.env.INTEGRATIONS_CONFIG_PATH;
    const localPath = path.resolve(process.cwd(), 'config', 'integrations.local.json');
    const examplePath = path.resolve(process.cwd(), 'config', 'integrations.example.json');

    let loadedConfig: Partial<IntegrationsConfig> = {};
    let targetPath = '';

    if (customPath && fs.existsSync(customPath)) {
      targetPath = customPath;
    } else if (fs.existsSync(localPath)) {
      targetPath = localPath;
    } else if (fs.existsSync(examplePath)) {
      targetPath = examplePath;
    }

    if (targetPath) {
      try {
        const rawContent = fs.readFileSync(targetPath, 'utf8');
        loadedConfig = JSON.parse(rawContent);
        this.resolvedConfigPath = targetPath;
        this.logger.log(`Loaded centralized integrations config from: ${targetPath}`);
      } catch (err: any) {
        this.logger.error(`Failed to parse config from ${targetPath}: ${err.message}. Using defaults.`);
      }
    } else {
      this.logger.warn(
        `No integrations JSON found at ${localPath}. Using default schema and environment variables.`,
      );
    }

    // Merge loaded config over defaults
    const googleEnabled =
      loadedConfig.google?.enabled ?? (process.env.GOOGLE_PLACES_ENABLED === 'true' || false);

    const googlePlacesApiKey =
      (loadedConfig.google?.places?.apiKey || process.env.GOOGLE_PLACES_API_KEY || '').trim();

    const upiId = (
      loadedConfig.payment?.upi?.id ||
      process.env.UPI_PRODUCTION_VPA ||
      process.env.PAYMENTS_RECEIVING_UPI_ID ||
      ''
    ).trim();

    const payeeName = (
      loadedConfig.payment?.upi?.payeeName ||
      process.env.UPI_PRODUCTION_PAYEE_NAME ||
      'Bithaven Technology Solutions'
    ).trim();

    const currency = (loadedConfig.payment?.upi?.currency || 'INR').trim();

    this.config = {
      google: {
        enabled: Boolean(googleEnabled),
        places: {
          apiKey: googlePlacesApiKey,
          apiVersion: loadedConfig.google?.places?.apiVersion || 'new',
          textSearchEndpoint:
            loadedConfig.google?.places?.textSearchEndpoint ||
            'https://places.googleapis.com/v1/places:searchText',
          pageSize: Math.min(20, Math.max(1, Number(loadedConfig.google?.places?.pageSize) || 20)),
          maxPagesPerSearch: Math.max(
            1,
            Math.min(5, Number(loadedConfig.google?.places?.maxPagesPerSearch) || 1),
          ),
          maxRequestsPerMinute: Math.max(
            1,
            Number(loadedConfig.google?.places?.maxRequestsPerMinute) || 10,
          ),
          searchTimeoutMs: Math.max(
            1000,
            Number(loadedConfig.google?.places?.searchTimeoutMs) || 15000,
          ),
        },
      },
      payment: {
        provider: loadedConfig.payment?.provider || 'youpi-pg',
        upi: {
          id: upiId,
          payeeName,
          currency,
        },
      },
    };

    // Safe status logging — NEVER log API keys or secrets!
    this.logger.log(
      `Centralized integrations loaded: Google Places Enabled=${this.config.google.enabled}, Configured=${this.isGooglePlacesConfigured()}, Payment UPI Configured=${Boolean(this.config.payment.upi.id)}`,
    );
  }

  /**
   * Reload configuration on-demand (e.g., triggered by admin or after editing file).
   */
  public reloadConfig(): boolean {
    this.loadConfig();
    return true;
  }

  public isGoogleEnabled(): boolean {
    return Boolean(this.config.google.enabled);
  }

  /**
   * Returns true only if Google is explicitly enabled and a valid API key (not empty or placeholder) is set.
   */
  public isGooglePlacesConfigured(): boolean {
    const key = this.config.google.places.apiKey;
    return (
      Boolean(this.config.google.enabled) &&
      Boolean(key) &&
      !key.startsWith('YOUR_') &&
      key.length > 10
    );
  }

  public getGooglePlacesConfig(): GooglePlacesConfig {
    return { ...this.config.google.places };
  }

  public getPaymentUpiConfig(): PaymentUpiConfig {
    return { ...this.config.payment.upi };
  }

  public getPaymentProvider(): string {
    return this.config.payment.provider;
  }

  /**
   * Returns a sanitized, safe public status object containing NO secret keys.
   */
  public getPublicStatus(): IntegrationsPublicStatus {
    return {
      google: {
        enabled: this.config.google.enabled,
        configured: this.isGooglePlacesConfigured(),
        apiVersion: this.config.google.places.apiVersion,
        pageSize: this.config.google.places.pageSize,
        maxPagesPerSearch: this.config.google.places.maxPagesPerSearch,
        maxRequestsPerMinute: this.config.google.places.maxRequestsPerMinute,
      },
      payment: {
        provider: this.config.payment.provider,
        upiConfigured: Boolean(this.config.payment.upi.id && this.config.payment.upi.id.includes('@')),
        payeeName: this.config.payment.upi.payeeName,
        currency: this.config.payment.upi.currency,
      },
    };
  }
}
