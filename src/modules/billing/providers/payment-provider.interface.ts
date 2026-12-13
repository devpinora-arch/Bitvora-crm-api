import { PaymentAttemptStatus } from '../../../common/enums';

export interface CreateCheckoutParams {
  orderId: string;
  amount: number;
  currency: string;
  returnUrl?: string;
  customer?: {
    phoneNumber?: string;
    fullName?: string;
    email?: string;
  };
  metadata?: Record<string, any>;
  idempotencyKey?: string;
}

export interface CheckoutSessionResult {
  provider: string;
  providerOrderId: string;
  providerPaymentId?: string;
  providerSessionId?: string;
  checkoutUrl: string;
  amount: number;
  currency: string;
  expiresAt?: Date;
  metadata?: Record<string, any>;
}

export interface PaymentAttemptStatusResult {
  providerPaymentId: string;
  providerOrderId: string;
  status: PaymentAttemptStatus;
  amount: number;
  currency: string;
  completedAt?: Date;
  rawStatus: string;
  metadata?: Record<string, any>;
}

export interface ValidatedProviderEvent {
  isValid: boolean;
  deliveryId: string;
  eventType: string; // 'SUCCESS' | 'FAILED' | 'EXPIRED' | 'CANCELLED'
  providerPaymentId?: string;
  providerOrderId: string;
  amount: number;
  currency: string;
  timestamp?: Date;
  rawPayload: Record<string, any>;
}

export interface ProviderHealthResult {
  isHealthy: boolean;
  provider: string;
  mode: string;
  message?: string;
  latencyMs?: number;
}

export interface PaymentProvider {
  readonly providerName: string;

  createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult>;

  getPaymentAttemptStatus(providerPaymentId: string): Promise<PaymentAttemptStatusResult>;

  validateProviderEvent(
    rawPayload: string,
    signature: string,
    headers?: Record<string, string>,
  ): Promise<ValidatedProviderEvent>;

  cancelCheckoutSession?(providerPaymentId: string): Promise<{ success: boolean; reason?: string }>;

  healthCheck(): Promise<ProviderHealthResult>;
}
