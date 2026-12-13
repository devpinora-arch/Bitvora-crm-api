import {
  Injectable,
  Logger,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  BillingProviderEvent,
  BillingPaymentAttempt,
  BillingPayment,
  BillingAuditLog,
} from '../entities';
import { YoupiPaymentProvider } from '../providers/youpi-payment.provider';
import {
  PaymentAttemptStatus,
  PaymentStatus,
  PaymentMethod,
  ProviderEventStatus,
} from '../../../common/enums';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    @InjectRepository(BillingProviderEvent)
    private readonly providerEventRepo: Repository<BillingProviderEvent>,
    @InjectRepository(BillingPaymentAttempt)
    private readonly paymentAttemptRepo: Repository<BillingPaymentAttempt>,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingAuditLog)
    private readonly auditLogRepo: Repository<BillingAuditLog>,
    private readonly youpiProvider: YoupiPaymentProvider,
  ) {}

  /**
   * Processes incoming webhook from YouPI-PG.
   * Enforces raw body HMAC-SHA256 signature, idempotency, amount matching,
   * and transitions payment to AWAITING_RECONCILIATION without auto-unlocking.
   */
  async handleYoupiWebhook(
    rawBody: string,
    signature: string,
    headers: Record<string, string>,
  ) {
    if (!rawBody) {
      throw new BadRequestException('Empty webhook request body');
    }

    // 1. Cryptographically validate signature & freshness
    let validatedEvent;
    try {
      validatedEvent = await this.youpiProvider.validateProviderEvent(rawBody, signature, headers);
    } catch (err: any) {
      this.logger.warn(`YouPI webhook signature validation failed: ${err.message}`);
      throw new UnauthorizedException(`Webhook validation failed: ${err.message}`);
    }

    const { deliveryId, eventType, providerOrderId, providerPaymentId, amount, currency, rawPayload } = validatedEvent;

    // 2. Check for duplicate delivery (Idempotency)
    const existingEvent = await this.providerEventRepo.findOne({
      where: { delivery_id: deliveryId },
    });

    if (existingEvent) {
      this.logger.log(`Ignoring duplicate webhook delivery ${deliveryId}`);
      return {
        received: true,
        status: 'DUPLICATE',
        deliveryId,
        message: 'Delivery already processed',
      };
    }

    // 3. Save incoming provider event record
    const providerEvent = this.providerEventRepo.create({
      provider: 'YOUPI_PG',
      delivery_id: deliveryId,
      provider_payment_id: providerPaymentId,
      event_type: eventType,
      processing_status: ProviderEventStatus.RECEIVED,
      sanitized_payload: rawPayload,
    });
    const savedEvent = await this.providerEventRepo.save(providerEvent);

    // 4. Find matching payment attempt
    let attempt = await this.paymentAttemptRepo.findOne({
      where: { provider_order_id: providerOrderId },
    });

    if (!attempt && providerPaymentId) {
      attempt = await this.paymentAttemptRepo.findOne({
        where: { provider_payment_id: providerPaymentId },
      });
    }

    if (!attempt) {
      this.logger.warn(`Webhook received for unknown order: ${providerOrderId}`);
      savedEvent.processing_status = ProviderEventStatus.IGNORED;
      savedEvent.processed_at = new Date();
      await this.providerEventRepo.save(savedEvent);

      return {
        received: true,
        status: 'IGNORED',
        message: `Unknown order ${providerOrderId}`,
      };
    }

    savedEvent.payment_attempt_id = attempt.id;

    // 5. Amount & Currency integrity validation
    if (amount > 0 && Math.abs(Number(attempt.amount) - amount) > 0.01) {
      this.logger.error(
        `Amount mismatch in webhook for attempt ${attempt.id}: expected ${attempt.amount}, got ${amount}`,
      );
      savedEvent.processing_status = ProviderEventStatus.FAILED;
      savedEvent.processed_at = new Date();
      await this.providerEventRepo.save(savedEvent);

      throw new BadRequestException('Payment amount mismatch between gateway and invoice attempt');
    }

    if (currency && currency !== attempt.currency) {
      this.logger.error(`Currency mismatch in webhook: expected ${attempt.currency}, got ${currency}`);
      savedEvent.processing_status = ProviderEventStatus.FAILED;
      savedEvent.processed_at = new Date();
      await this.providerEventRepo.save(savedEvent);

      throw new BadRequestException('Currency mismatch in payment event');
    }

    // 6. State Machine Transition
    const normalizedEvent = (eventType || '').toUpperCase();

    if (normalizedEvent === 'SUCCESS') {
      attempt.status = PaymentAttemptStatus.AWAITING_RECONCILIATION;
      attempt.completed_at = new Date();
      if (providerPaymentId) {
        attempt.provider_payment_id = providerPaymentId;
      }
      await this.paymentAttemptRepo.save(attempt);

      // Create or update a BillingPayment record in PENDING_RECONCILIATION
      // CRITICAL: We do NOT mark payment as VERIFIED. It requires independent admin bank reconciliation!
      const existingPayment = await this.paymentRepo.findOne({
        where: {
          invoice_id: attempt.invoice_id,
          reference_number: providerPaymentId || providerOrderId,
        },
      });

      if (!existingPayment) {
        const payment = this.paymentRepo.create({
          tenant_id: attempt.tenant_id,
          invoice_id: attempt.invoice_id,
          payment_method: PaymentMethod.YOUPI_UPI,
          amount: attempt.amount,
          currency: attempt.currency,
          reference_number: providerPaymentId || providerOrderId,
          status: PaymentStatus.PENDING_RECONCILIATION,
          notes: `YouPI-PG webhook verified event [Delivery ${deliveryId}]. Awaiting administrator bank reconciliation.`,
        });
        await this.paymentRepo.save(payment);
      }

      await this.auditLogRepo.save(
        this.auditLogRepo.create({
          tenant_id: attempt.tenant_id,
          action: 'YOUPI_PAYMENT_SUCCESS_AWAITING_RECONCILIATION',
          details: {
            delivery_id: deliveryId,
            provider_order_id: providerOrderId,
            provider_payment_id: providerPaymentId,
            amount: attempt.amount,
          },
        }),
      );
    } else if (normalizedEvent === 'FAILED') {
      attempt.status = PaymentAttemptStatus.FAILED;
      await this.paymentAttemptRepo.save(attempt);
    } else if (normalizedEvent === 'EXPIRED') {
      attempt.status = PaymentAttemptStatus.EXPIRED;
      await this.paymentAttemptRepo.save(attempt);
    } else if (normalizedEvent === 'CANCELLED') {
      attempt.status = PaymentAttemptStatus.CANCELLED;
      await this.paymentAttemptRepo.save(attempt);
    }

    savedEvent.processing_status = ProviderEventStatus.PROCESSED;
    savedEvent.processed_at = new Date();
    await this.providerEventRepo.save(savedEvent);

    return {
      received: true,
      status: 'PROCESSED',
      eventType: normalizedEvent,
      orderId: providerOrderId,
      paymentAttemptStatus: attempt.status,
    };
  }
}
