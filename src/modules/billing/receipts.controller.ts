import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { InvoiceDocumentService } from './services';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';
import { RoleCode } from '../../common/enums';

@ApiTags('Receipts')
@Controller('receipts')
@UseGuards(PermissionsGuard)
export class ReceiptsController {
  constructor(private readonly invoiceDocService: InvoiceDocumentService) {}

  private assertCanAccessReceipt(user: any): void {
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    const isDirectVendorAdmin =
      Boolean(user.tenantId) &&
      Boolean(user.roles?.includes(RoleCode.TENANT_ADMIN));

    if (!isSuperAdmin && !isDirectVendorAdmin) {
      throw new ForbiddenException(
        'Access denied: Only the direct Vendor Administrator or Platform Super Admin can access receipt documents.',
      );
    }
  }

  @Get(':id/pdf')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Preview or download verified payment receipt PDF' })
  async getReceiptPdf(
    @Param('id') receiptId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: any,
    @Query('download') download: string,
    @Res() res: Response,
  ) {
    this.assertCanAccessReceipt(user);
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    const result = await this.invoiceDocService.generateReceiptPdf(
      receiptId,
      tenantId,
      isSuperAdmin,
    );

    res.setHeader('Content-Type', 'application/pdf');
    const disposition = download === 'true' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${result.filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).send(result.buffer);
  }
}
