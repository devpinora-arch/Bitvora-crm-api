import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { BillingService, InvoiceDocumentService, BillingEmailService } from './services';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';
import { RoleCode } from '../../common/enums';

@ApiTags('Invoices')
@Controller('invoices')
@UseGuards(PermissionsGuard)
export class InvoicesController {
  constructor(
    private readonly billingService: BillingService,
    private readonly invoiceDocService: InvoiceDocumentService,
    private readonly emailService: BillingEmailService,
  ) {}

  private assertCanAccessInvoice(user: any): void {
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    const isDirectVendorAdmin =
      Boolean(user.tenantId) &&
      Boolean(user.roles?.includes(RoleCode.TENANT_ADMIN));

    if (!isSuperAdmin && !isDirectVendorAdmin) {
      throw new ForbiddenException(
        'Access denied: Only the direct Vendor Administrator or Platform Super Admin can access invoice documents.',
      );
    }
  }

  @Get(':id')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get invoice details by ID' })
  async getInvoice(
    @Param('id') invoiceId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: any,
  ) {
    this.assertCanAccessInvoice(user);
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    return this.billingService.getInvoiceById(invoiceId, isSuperAdmin ? undefined : tenantId);
  }

  @Get(':id/pdf')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Preview or download authoritative invoice PDF' })
  async getInvoicePdf(
    @Param('id') invoiceId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: any,
    @Query('download') download: string,
    @Res() res: Response,
  ) {
    this.assertCanAccessInvoice(user);
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    const result = await this.invoiceDocService.generateInvoicePdf(
      invoiceId,
      tenantId,
      isSuperAdmin,
    );

    res.setHeader('Content-Type', 'application/pdf');
    const disposition = download === 'true' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${result.filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).send(result.buffer);
  }

  @Post(':id/send-email')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send invoice PDF to vendor recipient email' })
  async sendInvoiceEmail(
    @Param('id') invoiceId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: any,
    @Body() body: { recipientEmail?: string },
  ) {
    this.assertCanAccessInvoice(user);
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    return this.emailService.sendInvoiceEmail(
      invoiceId,
      body?.recipientEmail,
      user.id,
      tenantId,
      isSuperAdmin,
    );
  }

  @Get(':id/email-history')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get chronological email delivery logs for this invoice' })
  async getInvoiceEmailHistory(
    @Param('id') invoiceId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: any,
  ) {
    this.assertCanAccessInvoice(user);
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    return this.emailService.getEmailHistory(invoiceId, tenantId, isSuperAdmin);
  }
}
