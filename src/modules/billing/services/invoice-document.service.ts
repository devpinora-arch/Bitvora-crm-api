import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require('pdfkit');
import {
  BillingInvoice,
  BillingReceipt,
  BillingPayment,
  BillingSubscription,
} from '../entities';
import { Tenant } from '../../tenants/entities/tenant.entity';

export interface SellerConfig {
  companyName: string;
  brandName: string;
  addressLine1: string;
  addressLine2: string;
  cityStateZip: string;
  country: string;
  gstin: string;
  pan: string;
  supportEmail: string;
  supportPhone: string;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  receivingUpiId: string;
}

@Injectable()
export class InvoiceDocumentService {
  private readonly logger = new Logger(InvoiceDocumentService.name);

  private readonly sellerConfig: SellerConfig = {
    companyName: 'Bithaven Technology Solutions Private Limited',
    brandName: 'Bitvora CRM & Lead Discovery Platform',
    addressLine1: 'Plot 42, Sector 18, Cyber City',
    addressLine2: 'Udyog Vihar Phase IV',
    cityStateZip: 'Gurugram, Haryana 122002',
    country: 'India',
    gstin: '06AABCP1234F1Z5',
    pan: 'AABCP1234F',
    supportEmail: 'billing@bitvora.com',
    supportPhone: '+91 98765 43210',
    bankName: 'HDFC Bank Ltd',
    bankAccount: '918273645019',
    bankIfsc: 'HDFC0000123',
    receivingUpiId: 'pinora@upi',
  };

  constructor(
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingReceipt)
    private readonly receiptRepo: Repository<BillingReceipt>,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
  ) {}

  /**
   * Generates authoritative Invoice PDF buffer
   */
  async generateInvoicePdf(
    invoiceId: string,
    authorizedTenantId?: string,
    isSuperAdmin: boolean = false,
  ): Promise<{ buffer: Buffer; invoiceNumber: string; filename: string }> {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId },
      relations: ['tenant', 'items'],
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }

    if (!isSuperAdmin && (!authorizedTenantId || invoice.tenant_id !== authorizedTenantId)) {
      throw new ForbiddenException('Access denied: Invoice belongs to another tenant');
    }

    const tenant = invoice.tenant;
    const subscription = invoice.subscription_id
      ? await this.subscriptionRepo.findOne({ where: { id: invoice.subscription_id } })
      : null;

    // Fetch linked verified payments for this invoice
    const payments = await this.paymentRepo.find({
      where: { invoice_id: invoice.id, status: 'VERIFIED' },
      order: { payment_date: 'ASC' },
    });

    const buffer = await this.buildInvoicePdfBuffer(invoice, tenant, subscription, payments);
    return {
      buffer,
      invoiceNumber: invoice.invoice_number,
      filename: `Invoice-${invoice.invoice_number}.pdf`,
    };
  }

  /**
   * Generates official Payment Receipt PDF buffer
   */
  async generateReceiptPdf(
    receiptId: string,
    authorizedTenantId?: string,
    isSuperAdmin: boolean = false,
  ): Promise<{ buffer: Buffer; receiptNumber: string; filename: string }> {
    const receipt = await this.receiptRepo.findOne({
      where: { id: receiptId },
      relations: ['tenant', 'invoice', 'payment'],
    });

    if (!receipt) {
      throw new NotFoundException(`Receipt with ID ${receiptId} not found`);
    }

    if (!isSuperAdmin && (!authorizedTenantId || receipt.tenant_id !== authorizedTenantId)) {
      throw new ForbiddenException('Access denied: Receipt belongs to another tenant');
    }

    const payment = await this.paymentRepo.findOne({
      where: { id: receipt.payment_id },
      relations: ['verifier'],
    });

    const buffer = await this.buildReceiptPdfBuffer(receipt, receipt.invoice, receipt.tenant, payment);
    return {
      buffer,
      receiptNumber: receipt.receipt_number,
      filename: `Receipt-${receipt.receipt_number}.pdf`,
    };
  }

  private buildInvoicePdfBuffer(
    invoice: BillingInvoice,
    tenant: Tenant,
    subscription: BillingSubscription | null,
    payments: BillingPayment[],
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const chunks: Buffer[] = [];

        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));

        const seller = this.sellerConfig;
        const emerald = '#059669';
        const dark = '#111827';
        const gray = '#4B5563';
        const lightGray = '#9CA3AF';
        const borderGray = '#E5E7EB';
        const bgHeader = '#F9FAFB';

        // 1. Header Banner & Title
        doc.rect(40, 40, 515, 60).fill(bgHeader);
        doc.rect(40, 40, 6, 60).fill(emerald);

        doc.font('Helvetica-Bold').fontSize(20).fillColor(dark).text('TAX INVOICE', 60, 52);
        doc.font('Helvetica').fontSize(9).fillColor(gray).text(seller.brandName, 60, 76);

        // Status badge in top right
        const statusText = (invoice.status || 'ISSUED').toUpperCase();
        let badgeColor = '#059669'; // Green for PAID
        if (statusText === 'OVERDUE') badgeColor = '#DC2626';
        else if (statusText === 'PARTIALLY_PAID') badgeColor = '#D97706';
        else if (statusText === 'VOID') badgeColor = '#6B7280';

        doc.roundedRect(440, 52, 100, 22, 4).fill(badgeColor);
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#FFFFFF').text(statusText, 440, 58, {
          width: 100,
          align: 'center',
        });

        // 2. Seller and Customer Details
        let y = 115;
        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text('ISSUED BY (SELLER):', 40, y);
        doc.text('BILLED TO (CUSTOMER):', 310, y);

        y += 14;
        doc.font('Helvetica-Bold').fontSize(10).fillColor(dark).text(seller.companyName, 40, y);
        doc.text(tenant.business_name, 310, y);

        y += 14;
        doc.font('Helvetica').fontSize(8.5).fillColor(gray);
        doc.text(seller.addressLine1, 40, y);
        const vendorAddress = [tenant.address, tenant.city, tenant.state, tenant.pincode].filter(Boolean).join(', ') || 'Address on file';
        doc.text(vendorAddress, 310, y, { width: 240 });

        y += 12;
        doc.text(`${seller.addressLine2}, ${seller.cityStateZip}`, 40, y);
        doc.text(`Vendor Code: ${tenant.vendor_code || 'N/A'}`, 310, y);

        y += 12;
        doc.text(`GSTIN: ${seller.gstin} | PAN: ${seller.pan}`, 40, y);
        doc.text(`Email: ${tenant.business_email || 'N/A'}`, 310, y);

        y += 12;
        doc.text(`Email: ${seller.supportEmail} | Phone: ${seller.supportPhone}`, 40, y);
        if (tenant.business_phone) {
          doc.text(`Phone: +91 ${tenant.business_phone}`, 310, y);
        }

        // 3. Invoice Metadata Grid
        y += 24;
        doc.rect(40, y, 515, 34).fillAndStroke(bgHeader, borderGray);

        const periodStart = invoice.billing_period_start ? new Date(invoice.billing_period_start).toLocaleDateString('en-IN') : '—';
        const periodEnd = invoice.billing_period_end ? new Date(invoice.billing_period_end).toLocaleDateString('en-IN') : '—';
        const issueDate = invoice.created_at ? new Date(invoice.created_at).toLocaleDateString('en-IN') : '—';
        const dueDate = invoice.due_date ? new Date(invoice.due_date).toLocaleDateString('en-IN') : '—';

        doc.font('Helvetica').fontSize(8).fillColor(lightGray);
        doc.text('INVOICE NUMBER', 50, y + 6);
        doc.text('INVOICE DATE', 170, y + 6);
        doc.text('DUE DATE', 290, y + 6);
        doc.text('BILLING PERIOD', 400, y + 6);

        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark);
        doc.text(invoice.invoice_number, 50, y + 18);
        doc.text(issueDate, 170, y + 18);
        doc.text(dueDate, 290, y + 18);
        doc.text(`${periodStart} - ${periodEnd}`, 400, y + 18);

        // 4. Line Items Table
        y += 46;
        doc.rect(40, y, 515, 20).fill('#1F2937');
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
        doc.text('ITEM DESCRIPTION', 50, y + 6);
        doc.text('PLAN TYPE', 280, y + 6);
        doc.text('QTY', 370, y + 6, { width: 30, align: 'center' });
        doc.text('UNIT PRICE', 410, y + 6, { width: 60, align: 'right' });
        doc.text('AMOUNT (INR)', 480, y + 6, { width: 65, align: 'right' });

        y += 20;
        doc.font('Helvetica').fontSize(8.5).fillColor(dark);

        const items = invoice.items && invoice.items.length > 0 ? invoice.items : [
          {
            description: `Pinora SaaS CRM Subscription (${periodStart} to ${periodEnd})`,
            quantity: 1,
            unit_price: invoice.subtotal,
            amount: invoice.subtotal,
            is_prorated: false,
          },
        ];

        items.forEach((item, index) => {
          const rowBg = index % 2 === 0 ? '#FFFFFF' : '#F9FAFB';
          doc.rect(40, y, 515, 22).fillAndStroke(rowBg, borderGray);
          doc.fillColor(dark);

          doc.text(item.description || 'Subscription Base Fee', 50, y + 6, { width: 220 });
          doc.text(subscription?.plan_code || 'PRO_MONTHLY', 280, y + 6);
          doc.text(String(item.quantity || 1), 370, y + 6, { width: 30, align: 'center' });
          doc.text(`₹${Number(item.unit_price).toFixed(2)}`, 410, y + 6, { width: 60, align: 'right' });
          doc.text(`₹${Number(item.amount).toFixed(2)}`, 480, y + 6, { width: 65, align: 'right' });
          y += 22;
        });

        // 5. Financial Summary Box (Right aligned)
        y += 10;
        const summaryX = 330;
        const summaryWidth = 225;

        const drawSummaryRow = (label: string, amount: string, isBold: boolean = false, isHighlight: boolean = false) => {
          if (isHighlight) {
            doc.rect(summaryX, y - 2, summaryWidth, 18).fill(bgHeader);
          }
          doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(dark);
          doc.text(label, summaryX + 6, y + 2);
          doc.text(amount, summaryX + 110, y + 2, { width: 105, align: 'right' });
          y += 16;
        };

        drawSummaryRow('Subtotal (Taxable):', `₹${Number(invoice.subtotal).toFixed(2)}`);
        const taxRate = subscription?.tax_percentage ? Number(subscription.tax_percentage) : 18;
        drawSummaryRow(`GST / Applicable Tax (${taxRate}%):`, `₹${Number(invoice.tax_amount).toFixed(2)}`);

        if (Number(invoice.late_penalty) > 0) {
          drawSummaryRow('Overdue Penalty (INR 50):', `₹${Number(invoice.late_penalty).toFixed(2)}`);
        }

        doc.rect(summaryX, y, summaryWidth, 1).fill(borderGray);
        y += 4;
        drawSummaryRow('Total Invoice Amount:', `₹${Number(invoice.total_amount).toFixed(2)}`, true);
        drawSummaryRow('Verified Paid Amount:', `₹${Number(invoice.paid_amount).toFixed(2)}`);
        drawSummaryRow('Outstanding Balance:', `₹${Number(invoice.balance_due).toFixed(2)}`, true, true);

        // 6. Payment Allocation History if multiple payments exist
        if (payments.length > 0) {
          y += 10;
          doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text('VERIFIED PAYMENT TRANSACTIONS:', 40, y);
          y += 14;

          payments.forEach((p) => {
            const pDate = p.payment_date ? new Date(p.payment_date).toLocaleDateString('en-IN') : '—';
            doc.font('Helvetica').fontSize(8).fillColor(gray);
            doc.text(`• ${pDate} | Mode: ${p.payment_method} | UTR: ${p.reference_number} | Amount: ₹${Number(p.amount).toFixed(2)} (Verified)`, 48, y);
            y += 12;
          });
        }

        // 7. Payment Instructions & Bank Details
        y = Math.max(y + 10, 640);
        doc.rect(40, y, 515, 60).fillAndStroke(bgHeader, borderGray);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(dark).text('PAYMENT INSTRUCTIONS & REMITTANCE DETAILS:', 50, y + 8);
        doc.font('Helvetica').fontSize(8).fillColor(gray);
        doc.text(`Bank Name: ${seller.bankName} | A/C No: ${seller.bankAccount} | IFSC: ${seller.bankIfsc}`, 50, y + 22);
        doc.text(`A/C Name: ${seller.companyName} | Instant UPI ID: ${seller.receivingUpiId}`, 50, y + 34);
        doc.text(`Please quote Invoice Number ${invoice.invoice_number} in transaction remarks.`, 50, y + 46);

        // 8. Legal Disclaimer Footer
        doc.font('Helvetica').fontSize(7.5).fillColor(lightGray).text(
          'This is a system-generated document authorized by Pinora Cloud Solutions. Registered in India under the Companies Act.',
          40,
          770,
          { width: 515, align: 'center' },
        );

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private buildReceiptPdfBuffer(
    receipt: BillingReceipt,
    invoice: BillingInvoice,
    tenant: Tenant,
    payment: BillingPayment | null,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const chunks: Buffer[] = [];

        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));

        const seller = this.sellerConfig;
        const emerald = '#059669';
        const dark = '#111827';
        const gray = '#4B5563';
        const lightGray = '#9CA3AF';
        const borderGray = '#E5E7EB';
        const bgHeader = '#F9FAFB';

        const isTestReceipt = Boolean(receipt.is_test || (receipt as any).metadata?.is_test);
        const receiptTitle = isTestReceipt ? 'TEST PAYMENT RECEIPT (SIMULATION)' : 'OFFICIAL PAYMENT RECEIPT';
        const badgeText = isTestReceipt ? 'TEST ONLY' : 'VERIFIED';
        const badgeColor = isTestReceipt ? '#D97706' : emerald;

        doc.rect(40, 40, 515, 60).fill(bgHeader);
        doc.rect(40, 40, 6, 60).fill(badgeColor);

        doc.font('Helvetica-Bold').fontSize(isTestReceipt ? 17 : 20).fillColor(dark).text(receiptTitle, 60, 52);
        doc.font('Helvetica').fontSize(9).fillColor(gray).text(seller.brandName, 60, 76);

        // Verified / Test Badge
        doc.roundedRect(440, 52, 100, 22, 4).fill(badgeColor);
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#FFFFFF').text(badgeText, 440, 58, {
          width: 100,
          align: 'center',
        });

        // 2. Receipt & Remittance Meta
        let y = 120;
        doc.rect(40, y, 515, 34).fillAndStroke(bgHeader, borderGray);

        const issuedDate = receipt.issued_at ? new Date(receipt.issued_at).toLocaleDateString('en-IN') : '—';
        const pDate = payment?.payment_date ? new Date(payment.payment_date).toLocaleDateString('en-IN') : issuedDate;

        doc.font('Helvetica').fontSize(8).fillColor(lightGray);
        doc.text('RECEIPT NUMBER', 50, y + 6);
        doc.text('RECEIPT DATE', 180, y + 6);
        doc.text('PAYMENT DATE', 310, y + 6);
        doc.text('PAYMENT METHOD', 430, y + 6);

        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark);
        doc.text(receipt.receipt_number, 50, y + 18);
        doc.text(issuedDate, 180, y + 18);
        doc.text(pDate, 310, y + 18);
        doc.text(payment?.payment_method || 'MANUAL_UPI', 430, y + 18);

        // 3. Organization Received From
        y += 48;
        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text('RECEIVED FROM:', 40, y);
        doc.text('ISSUED BY:', 310, y);

        y += 14;
        doc.font('Helvetica-Bold').fontSize(10).fillColor(dark).text(tenant.business_name, 40, y);
        doc.text(seller.companyName, 310, y);

        y += 14;
        doc.font('Helvetica').fontSize(8.5).fillColor(gray);
        doc.text(`Vendor Code: ${tenant.vendor_code || 'N/A'}`, 40, y);
        doc.text(`GSTIN: ${seller.gstin} | PAN: ${seller.pan}`, 310, y);

        y += 12;
        doc.text(`Email: ${tenant.business_email || 'N/A'}`, 40, y);
        doc.text(`Email: ${seller.supportEmail}`, 310, y);

        // 4. Payment Settlement Card
        y += 28;
        doc.rect(40, y, 515, 100).fillAndStroke(bgHeader, borderGray);

        doc.font('Helvetica').fontSize(9).fillColor(gray).text('AMOUNT RECEIVED', 56, y + 14);
        doc.font('Helvetica-Bold').fontSize(24).fillColor(emerald).text(`₹${Number(receipt.amount).toFixed(2)}`, 56, y + 28);
        doc.font('Helvetica').fontSize(9).fillColor(gray).text('Indian Rupees Only', 56, y + 58);

        doc.font('Helvetica').fontSize(8.5).fillColor(gray);
        doc.text('Transaction Reference / UTR:', 300, y + 16);
        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text(payment?.reference_number || 'N/A', 300, y + 28);

        doc.font('Helvetica').fontSize(8.5).fillColor(gray).text('Related Tax Invoice:', 300, y + 46);
        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text(invoice?.invoice_number || 'N/A', 300, y + 58);

        doc.font('Helvetica').fontSize(8.5).fillColor(gray).text('Remaining Invoice Balance:', 300, y + 74);
        doc.font('Helvetica-Bold').fontSize(9).fillColor(dark).text(`₹${Number(invoice?.balance_due || 0).toFixed(2)}`, 300, y + 86);

        // 5. Verification Audit details
        y += 120;
        doc.rect(40, y, 515, 60).fillAndStroke('#FFFFFF', borderGray);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(dark).text('INDEPENDENT BANK RECONCILIATION AUDIT:', 50, y + 8);

        const verifierName = payment?.verifier ? `${payment.verifier.first_name || ''} ${payment.verifier.last_name || ''}`.trim() : 'Platform Super Admin';
        const verifiedTime = payment?.verified_at ? new Date(payment.verified_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : issuedDate;

        doc.font('Helvetica').fontSize(8).fillColor(gray);
        doc.text(`Reconciled By: ${verifierName} (${payment?.verified_by ? 'Staff ID: ' + payment.verified_by.slice(0, 8) : 'Authorized Personnel'})`, 50, y + 22);
        doc.text(`Verification Timestamp: ${verifiedTime} (Asia/Kolkata)`, 50, y + 34);
        doc.text(`Bank Remittance Status: Confirmed & Allocated to Tenant Balance`, 50, y + 46);

        // Footer
        doc.font('Helvetica').fontSize(7.5).fillColor(lightGray).text(
          'Official settlement record. Retain this receipt for your accounting records. Generated by Pinora Billing Engine.',
          40,
          770,
          { width: 515, align: 'center' },
        );

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}
