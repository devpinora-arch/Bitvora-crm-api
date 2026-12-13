import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
  ParseUUIDPipe,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ReconciliationService, PaymentsService } from './services';
import { BillingPayment } from './entities';
import { ReconcilePaymentDto } from './dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RoleCode, PaymentStatus } from '../../common/enums';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';

@ApiTags('Admin Billing & Reconciliation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin')
export class AdminBillingController {
  constructor(
    private readonly reconciliationService: ReconciliationService,
    private readonly paymentsService: PaymentsService,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
  ) {}

  @Get('payments/pending')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Get all pending reconciliation payments' })
  async getPendingPayments(@Query() query: any) {
    return this.reconciliationService.listPayments({
      ...query,
      status: PaymentStatus.PENDING_RECONCILIATION,
    });
  }

  @Post('payments/:id/verify')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Independently verify vendor payment' })
  async verifyPayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: { verifiedAmount?: number; notes?: string },
    @CurrentUser() adminUser: any,
  ) {
    return this.paymentsService.reconcilePayment(paymentId, adminUser, {
      status: PaymentStatus.VERIFIED,
      verifiedAmount: body.verifiedAmount,
      notes: body.notes,
    });
  }

  @Post('payments/:id/reject')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Reject vendor payment with reason' })
  async rejectPayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: { rejectionReason: string; notes?: string },
    @CurrentUser() adminUser: any,
  ) {
    return this.paymentsService.reconcilePayment(paymentId, adminUser, {
      status: PaymentStatus.REJECTED,
      rejectionReason: body.rejectionReason,
      notes: body.notes,
    });
  }

  @Get('payments/:id/proof')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Securely stream uploaded payment proof' })
  async getAdminPaymentProof(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Res() res: Response,
  ) {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });

    if (!payment || !payment.payment_proof_reference) {
      throw new NotFoundException('Payment proof file not found.');
    }

    const uploadDir = path.join(process.cwd(), 'uploads', 'payment-proofs');
    const filePath = path.join(uploadDir, payment.payment_proof_reference);

    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Payment proof file is missing on storage.');
    }

    res.sendFile(filePath);
  }

  @Get('vendors/:vendorId/payment-history')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Get per-vendor complete payment history & summary' })
  async getVendorPaymentHistory(
    @Param('vendorId', ParseUUIDPipe) vendorId: string,
    @Query() query: any,
  ) {
    return this.reconciliationService.getVendorPaymentHistory(vendorId, query);
  }

  @Get('vendor-payments/:paymentId')
  @Roles(RoleCode.SUPER_ADMIN)
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Platform Super Admin: Get vendor payment details, audit timeline, and breakdown' })
  async getPaymentDetails(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    return this.reconciliationService.getPaymentDetails(paymentId);
  }
}
