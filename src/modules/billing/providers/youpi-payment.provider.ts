import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  PaymentProvider,
  CreateCheckoutParams,
  CheckoutSessionResult,
  PaymentAttemptStatusResult,
  ValidatedProviderEvent,
  ProviderHealthResult,
} from './payment-provider.interface';
import { PaymentAttemptStatus } from '../../../common/enums';

@Injectable()
export class YoupiPaymentProvider implements PaymentProvider {
  readonly providerName = 'YOUPI_PG';
  private readonly logger = new Logger(YoupiPaymentProvider.name);

  private readonly isEnabled: boolean;
  private readonly mode: string;
  private readonly apiUrl: string;
  private readonly checkoutUrl: string;
  private readonly merchantId: string;
  private readonly webhookSecret: string;
  private readonly timeoutMs: number = 10000;

  constructor(private readonly configService: ConfigService) {
    this.isEnabled = this.configService.get<boolean>('payments.youpiEnabled') ?? false;
    this.mode = this.configService.get<string>('payments.youpiMode') || 'sandbox';
    this.apiUrl = (this.configService.get<string>('payments.youpiApiUrl') || 'http://localhost:6100').replace(/\/+$/, '');
    this.checkoutUrl = (this.configService.get<string>('payments.youpiCheckoutUrl') || 'http://localhost:7000').replace(/\/+$/, '');
    this.merchantId = this.configService.get<string>('payments.youpiMerchantId') || '00000000-0000-0000-0000-000000000001';
    this.webhookSecret = this.configService.get<string>('payments.youpiWebhookSecret') || 'pinora_youpi_webhook_secret_dev_key';
  }

  isConfigured(): boolean {
    return this.isEnabled;
  }

  getMode(): string {
    return this.mode;
  }

  async createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult> {
    if (!this.isEnabled) {
      throw new Error('YouPI-PG payment provider is currently disabled by configuration.');
    }

    const endpoint = `${this.apiUrl}/api/v1/payments`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Merchant-Id': this.merchantId,
      'X-Merchant-Key': this.webhookSecret,
    };

    if (params.idempotencyKey) {
      headers['Idempotency-Key'] = params.idempotencyKey;
    }

    const payload = {
      orderId: params.orderId,
      amount: Number(params.amount).toFixed(2),
      currency: params.currency || 'INR',
      returnUrl: params.returnUrl,
      customer: params.customer,
      metadata: params.metadata,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text();
        this.logger.error(`YouPI createPayment failed [${res.status}]: ${errorText}`);
        throw new Error(`YouPI Gateway error [HTTP ${res.status}]: ${errorText}`);
      }

      const data = await res.json();
      return {
        provider: this.providerName,
        providerOrderId: data.orderId || params.orderId,
        providerPaymentId: data.paymentId,
        providerSessionId: data.sessionId || data.paymentId,
        checkoutUrl: data.checkoutUrl || `${this.checkoutUrl}/pay/${data.paymentId}`,
        amount: Number(data.amount || params.amount),
        currency: data.currency || params.currency,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : new Date(Date.now() + 15 * 60 * 1000),
        metadata: data.metadata || params.metadata,
      };
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('YouPI Gateway timeout while creating checkout session.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async getPaymentAttemptStatus(providerPaymentId: string): Promise<PaymentAttemptStatusResult> {
    const endpoint = `${this.apiUrl}/api/v1/payments/${providerPaymentId}`;
    const headers: Record<string, string> = {
      'X-Merchant-Key': this.webhookSecret,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`YouPI getPayment failed [HTTP ${res.status}]: ${errorText}`);
      }

      const data = await res.json();
      const statusMap: Record<string, PaymentAttemptStatus> = {
        SUCCESS: PaymentAttemptStatus.PROVIDER_REPORTED_SUCCESS,
        FAILED: PaymentAttemptStatus.FAILED,
        EXPIRED: PaymentAttemptStatus.EXPIRED,
        CANCELLED: PaymentAttemptStatus.CANCELLED,
        ACTIVE: PaymentAttemptStatus.CHECKOUT_OPEN,
      };

      const mappedStatus = statusMap[data.status] || PaymentAttemptStatus.CHECKOUT_OPEN;

      return {
        providerPaymentId: data.paymentId || providerPaymentId,
        providerOrderId: data.orderId,
        status: mappedStatus,
        amount: Number(data.amount),
        currency: data.currency || 'INR',
        completedAt: data.completedAt ? new Date(data.completedAt) : undefined,
        rawStatus: data.status,
        metadata: data.metadata,
      };
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('YouPI Gateway timeout while querying payment status.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async validateProviderEvent(
    rawPayload: string,
    signature: string,
    headers: Record<string, string> = {},
  ): Promise<ValidatedProviderEvent> {
    if (!signature) {
      throw new Error('Missing webhook signature header');
    }

    const cleanSig = signature.startsWith('sha256=') ? signature.replace('sha256=', '') : signature;
    const secret = this.webhookSecret;

    if (!secret) {
      throw new Error('Webhook secret is not configured on server.');
    }

    // Verify HMAC-SHA256 signature
    const hmacDirect = crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
    const timestampHeader = headers['x-gateway-timestamp'] || headers['X-Gateway-Timestamp'];
    const hmacTimestamped = timestampHeader
      ? crypto.createHmac('sha256', secret).update(`${timestampHeader}.${rawPayload}`).digest('hex')
      : null;

    let isValidSignature = false;
    try {
      const actualBuf = Buffer.from(cleanSig, 'hex');
      const directBuf = Buffer.from(hmacDirect, 'hex');
      if (actualBuf.length === directBuf.length && crypto.timingSafeEqual(actualBuf, directBuf)) {
        isValidSignature = true;
      } else if (hmacTimestamped) {
        const tsBuf = Buffer.from(hmacTimestamped, 'hex');
        if (actualBuf.length === tsBuf.length && crypto.timingSafeEqual(actualBuf, tsBuf)) {
          isValidSignature = true;
        }
      }
    } catch {
      isValidSignature = false;
    }

    if (!isValidSignature) {
      throw new Error('Invalid webhook HMAC-SHA256 signature mismatch');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(rawPayload);
    } catch {
      throw new Error('Webhook raw payload is not valid JSON');
    }

    const toleranceMs = 2 * 60 * 60 * 1000; // 2 hours tolerance window for retries
    if (parsed.timestamp) {
      const tsNum = Number(parsed.timestamp);
      if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > toleranceMs) {
        throw new Error('Webhook timestamp outside tolerance window');
      }
    }

    const deliveryId =
      headers['x-delivery-id'] ||
      headers['X-Delivery-Id'] ||
      parsed.deliveryId ||
      `dlv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    return {
      isValid: true,
      deliveryId,
      eventType: parsed.event || parsed.status || 'UNKNOWN',
      providerPaymentId: parsed.paymentId,
      providerOrderId: parsed.orderId,
      amount: Number(parsed.amount || 0),
      currency: parsed.currency || 'INR',
      timestamp: parsed.timestamp ? new Date(Number(parsed.timestamp)) : new Date(),
      rawPayload: parsed,
    };
  }

  async cancelCheckoutSession(providerPaymentId: string): Promise<{ success: boolean; reason?: string }> {
    try {
      const endpoint = `${this.apiUrl}/api/v1/checkout/${providerPaymentId}/cancel`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Merchant-Key': this.webhookSecret,
        },
      });
      return { success: res.ok };
    } catch (err: any) {
      return { success: false, reason: err.message };
    }
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${this.apiUrl}/api/v1/health`, {
        signal: controller.signal,
      }).catch(async () => {
        // Fallback check on root / or payments
        return await fetch(`${this.apiUrl}/api/v1/payments`, {
          signal: controller.signal,
          headers: { 'X-Merchant-Id': this.merchantId },
        });
      });
      clearTimeout(timeoutId);
      const latencyMs = Date.now() - start;

      return {
        isHealthy: res.status < 500,
        provider: this.providerName,
        mode: this.mode,
        message: `HTTP ${res.status}`,
        latencyMs,
      };
    } catch (err: any) {
      return {
        isHealthy: false,
        provider: this.providerName,
        mode: this.mode,
        message: err.message,
        latencyMs: Date.now() - start,
      };
    }
  }
}
