import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { BillingInvoice, BillingEmailLog, EmailLogStatus } from '../entities';
import { InvoiceDocumentService } from './invoice-document.service';

export interface SendInvoiceEmailResult {
  success: boolean;
  status: 'ACCEPTED' | 'FAILED';
  logId: string;
  recipientEmail: string;
  subject: string;
  messageId?: string;
  error?: string;
}

@Injectable()
export class BillingEmailService {
  private readonly logger = new Logger(BillingEmailService.name);

  constructor(
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingEmailLog)
    private readonly emailLogRepo: Repository<BillingEmailLog>,
    private readonly invoiceDocService: InvoiceDocumentService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Sends an authoritative Invoice PDF to the recipient email and records delivery log
   */
  async sendInvoiceEmail(
    invoiceId: string,
    recipientEmail?: string,
    requestedByUserId?: string,
    authorizedTenantId?: string,
    isSuperAdmin: boolean = false,
  ): Promise<SendInvoiceEmailResult> {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId },
      relations: ['tenant'],
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }

    if (!isSuperAdmin && authorizedTenantId && invoice.tenant_id !== authorizedTenantId) {
      throw new ForbiddenException('Access denied: Invoice belongs to another tenant');
    }

    // Determine and validate recipient email
    const targetEmail = (recipientEmail || invoice.tenant?.business_email || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!targetEmail || !emailRegex.test(targetEmail)) {
      throw new BadRequestException(`Invalid recipient email address: "${targetEmail}"`);
    }

    const senderEmail =
      this.configService.get<string>('SMTP_FROM') ||
      process.env.SMTP_FROM ||
      'Pinora Billing <billing@pinora.com>';

    const billingPeriod = `${new Date(invoice.billing_period_start).toLocaleDateString('en-IN')} to ${new Date(invoice.billing_period_end).toLocaleDateString('en-IN')}`;
    const subject = `Pinora Subscription Invoice - ${invoice.invoice_number}`;
    const vendorName = invoice.tenant?.business_name || 'Valued Customer';
    const invoiceTotal = `₹${Number(invoice.total_amount).toFixed(2)}`;
    const invoiceStatus = invoice.status;

    // 1. Create delivery log record in QUEUED / SENDING state
    const log = this.emailLogRepo.create({
      tenant_id: invoice.tenant_id,
      invoice_id: invoice.id,
      recipient_email: targetEmail,
      sender_email: senderEmail,
      email_type: 'INVOICE',
      subject,
      status: EmailLogStatus.SENDING,
      attempt_count: 1,
      requested_by: requestedByUserId || null,
      requested_at: new Date(),
    });
    const savedLog = await this.emailLogRepo.save(log);

    // 2. Generate authoritative Invoice PDF
    let pdfBuffer: Buffer;
    let filename: string;
    try {
      const docResult = await this.invoiceDocService.generateInvoicePdf(
        invoice.id,
        authorizedTenantId,
        isSuperAdmin,
      );
      pdfBuffer = docResult.buffer;
      filename = docResult.filename;
    } catch (err: any) {
      savedLog.status = EmailLogStatus.FAILED;
      savedLog.failed_at = new Date();
      savedLog.failure_reason = `PDF Generation Failed: ${err.message}`;
      await this.emailLogRepo.save(savedLog);

      return {
        success: false,
        status: 'FAILED',
        logId: savedLog.id,
        recipientEmail: targetEmail,
        subject,
        error: savedLog.failure_reason,
      };
    }

    // 3. Inspect SMTP configuration
    const host = this.configService.get<string>('SMTP_HOST') || process.env.SMTP_HOST;
    const port = Number(this.configService.get<number>('SMTP_PORT') || process.env.SMTP_PORT || 587);
    const secure = (this.configService.get<string>('SMTP_SECURE') || process.env.SMTP_SECURE) === 'true';
    const user = this.configService.get<string>('SMTP_USER') || process.env.SMTP_USER;
    const pass = this.configService.get<string>('SMTP_PASS') || process.env.SMTP_PASS;

    if (!host) {
      const reason =
        'SMTP provider not configured. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in .env to enable live email delivery.';
      savedLog.status = EmailLogStatus.FAILED;
      savedLog.failed_at = new Date();
      savedLog.failure_reason = reason;
      await this.emailLogRepo.save(savedLog);

      this.logger.warn(`Email delivery aborted for invoice ${invoice.invoice_number}: ${reason}`);
      return {
        success: false,
        status: 'FAILED',
        logId: savedLog.id,
        recipientEmail: targetEmail,
        subject,
        error: reason,
      };
    }

    // 4. Send email via Nodemailer
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user && pass ? { user, pass } : undefined,
      });

      const bodyText = `Dear ${vendorName},\n\nPlease find attached your Pinora subscription invoice for ${billingPeriod}.\n\nInvoice Number: ${invoice.invoice_number}\nInvoice Amount: ${invoiceTotal}\nPayment Status: ${invoiceStatus}\n\nRegards,\nPinora Billing Team`;

      const bodyHtml = `
        <div style="font-family: Arial, sans-serif; color: #111827; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #E5E7EB; border-radius: 8px;">
          <div style="border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 20px;">
            <h2 style="color: #059669; margin: 0;">Pinora Cloud Solutions</h2>
            <p style="margin: 4px 0 0; color: #6B7280; font-size: 13px;">Official Subscription Billing Notification</p>
          </div>
          
          <p>Dear <strong>${vendorName}</strong>,</p>
          <p>Please find attached your official Pinora subscription tax invoice for <strong>${billingPeriod}</strong>.</p>
          
          <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px;">
            <tr style="background-color: #F9FAFB;">
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-weight: bold;">Invoice Number</td>
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-family: monospace;">${invoice.invoice_number}</td>
            </tr>
            <tr>
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-weight: bold;">Total Amount</td>
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-weight: bold; color: #059669;">${invoiceTotal}</td>
            </tr>
            <tr style="background-color: #F9FAFB;">
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-weight: bold;">Due Date</td>
              <td style="padding: 10px; border: 1px solid #E5E7EB;">${new Date(invoice.due_date).toLocaleDateString('en-IN')}</td>
            </tr>
            <tr>
              <td style="padding: 10px; border: 1px solid #E5E7EB; font-weight: bold;">Payment Status</td>
              <td style="padding: 10px; border: 1px solid #E5E7EB;">${invoiceStatus}</td>
            </tr>
          </table>

          <p style="font-size: 13px; color: #4B5563;">You can complete settlement via instant UPI checkout or bank transfer from your Pinora Dashboard.</p>
          
          <div style="margin-top: 30px; padding-top: 15px; border-top: 1px solid #E5E7EB; font-size: 12px; color: #9CA3AF;">
            <p style="margin: 0;">Pinora Technologies Private Limited • Cyber City, Gurugram, India</p>
            <p style="margin: 4px 0 0;">Questions? Contact us at billing@pinora.com</p>
          </div>
        </div>
      `;

      const sendInfo = await transporter.sendMail({
        from: senderEmail,
        to: targetEmail,
        subject,
        text: bodyText,
        html: bodyHtml,
        attachments: [
          {
            filename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      savedLog.status = EmailLogStatus.ACCEPTED;
      savedLog.accepted_at = new Date();
      savedLog.provider_message_id = sendInfo.messageId;
      await this.emailLogRepo.save(savedLog);

      this.logger.log(`Invoice ${invoice.invoice_number} sent to ${targetEmail}. Message ID: ${sendInfo.messageId}`);

      return {
        success: true,
        status: 'ACCEPTED',
        logId: savedLog.id,
        recipientEmail: targetEmail,
        subject,
        messageId: sendInfo.messageId,
      };
    } catch (sendErr: any) {
      savedLog.status = EmailLogStatus.FAILED;
      savedLog.failed_at = new Date();
      savedLog.failure_reason = sendErr.message || 'SMTP transmission failure';
      await this.emailLogRepo.save(savedLog);

      this.logger.error(`Failed to send invoice email to ${targetEmail}: ${sendErr.message}`);

      return {
        success: false,
        status: 'FAILED',
        logId: savedLog.id,
        recipientEmail: targetEmail,
        subject,
        error: sendErr.message,
      };
    }
  }

  /**
   * Retrieves chronological email delivery history for an invoice
   */
  async getEmailHistory(
    invoiceId: string,
    authorizedTenantId?: string,
    isSuperAdmin: boolean = false,
  ): Promise<BillingEmailLog[]> {
    const invoice = await this.invoiceRepo.findOne({ where: { id: invoiceId } });
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }

    if (!isSuperAdmin && authorizedTenantId && invoice.tenant_id !== authorizedTenantId) {
      throw new ForbiddenException('Access denied: Invoice belongs to another tenant');
    }

    return this.emailLogRepo.find({
      where: { invoice_id: invoiceId },
      relations: ['requester'],
      order: { requested_at: 'DESC' },
    });
  }
}
