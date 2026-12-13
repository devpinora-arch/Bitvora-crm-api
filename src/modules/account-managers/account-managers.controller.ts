import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { AccountManagersService } from './account-managers.service';
import { CreateAccountManagerDto } from './dto/create-account-manager.dto';
import { UpdateAccountManagerDto } from './dto/update-account-manager.dto';
import { UpdateAccountManagerStatusDto } from './dto/update-account-manager-status.dto';
import { QueryAccountManagerDto } from './dto/query-account-manager.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RoleCode } from '../../common/enums';

@ApiTags('Account Managers')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('account-managers')
export class AccountManagersController {
  constructor(
    private readonly accountManagersService: AccountManagersService,
  ) {}

  @Get()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'List all account managers for authenticated organization' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryAccountManagerDto,
  ) {
    return this.accountManagersService.findAll(tenantId, query);
  }

  @Get('active')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN, RoleCode.USER, RoleCode.TENANT_MEMBER)
  @ApiOperation({ summary: 'List active account managers for client conversion dropdown' })
  async getActiveManagers(@CurrentTenant() tenantId: string) {
    return this.accountManagersService.getActiveManagers(tenantId);
  }

  @Get(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get account manager profile and assigned clients count by ID' })
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accountManagersService.findOne(tenantId, id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create a new account manager' })
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateAccountManagerDto,
  ) {
    return this.accountManagersService.create(tenantId, userId, dto);
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update editable account manager fields (email, mobile)' })
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateAccountManagerDto,
    @Req() req: Request,
  ) {
    return this.accountManagersService.update(tenantId, id, userId, dto, req.body);
  }

  @Patch(':id/status')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Activate or deactivate account manager with mandatory reason' })
  async updateStatus(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateAccountManagerStatusDto,
  ) {
    return this.accountManagersService.updateStatus(tenantId, id, userId, dto);
  }

  @Get(':id/status-history')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get status change audit history for an account manager' })
  async getStatusHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accountManagersService.getStatusHistory(tenantId, id);
  }

  @Put(':id/password')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Reset login password for an account manager' })
  async resetPassword(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: { newPassword: string },
  ) {
    return this.accountManagersService.resetPassword(tenantId, id, actorId, dto.newPassword);
  }
}
