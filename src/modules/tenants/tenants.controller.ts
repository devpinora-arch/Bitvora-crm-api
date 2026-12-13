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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import {
  TenantsService,
  CreateVendorDto,
  UpdateVendorDto,
  UpdateVendorStatusDto,
  QueryVendorDto,
} from './tenants.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RoleCode } from '../../common/enums';

@ApiTags('Platform Vendors & Tenants')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  // ---------------------------------------------------------------------------
  // /platform/vendors & /vendors endpoints (Server-side Paginated)
  // ---------------------------------------------------------------------------
  @Get('platform/vendors')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: list all vendors with live metrics' })
  async findAllVendors(@Query() query: QueryVendorDto) {
    return this.tenantsService.findAll(query);
  }

  @Get('vendors')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: list all vendors with live metrics' })
  async findAllVendorsDirect(@Query() query: QueryVendorDto) {
    return this.tenantsService.findAll(query);
  }

  @Get('vendors/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: get vendor details by ID' })
  async findOneVendorDirect(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.findOne(id);
  }

  @Get('platform/vendors/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: get vendor details by ID' })
  async findOneVendor(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.findOne(id);
  }

  @Post('platform/vendors')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: create/onboard new vendor' })
  async createVendor(
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateVendorDto,
  ) {
    return this.tenantsService.create(actorId, dto);
  }

  @Patch('platform/vendors/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: update vendor details' })
  async updateVendor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVendorDto,
  ) {
    return this.tenantsService.update(id, dto);
  }

  @Patch('platform/vendors/:id/status')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: activate or deactivate/block vendor' })
  async updateVendorStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateVendorStatusDto,
  ) {
    return this.tenantsService.updateStatus(id, actorId, dto);
  }

  @Get('platform/vendors/:id/status-history')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: get vendor status audit history' })
  async getVendorStatusHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.getStatusHistory(id);
  }

  @Post('platform/vendors/:id/account-managers')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: quick-add Account Manager for vendor during onboarding' })
  async createAccountManagerForVendor(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: { name: string; email: string; mobileNumber: string; joiningDate: string },
  ) {
    return this.tenantsService.createAccountManagerForVendor(id, actorId, dto);
  }

  @Post('platform/vendors/:id/team-members')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: quick-add Team Member for vendor during onboarding' })
  async createTeamMemberForVendor(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: { name: string; email: string; phone: string; role?: RoleCode },
  ) {
    return this.tenantsService.createTeamMemberForVendor(id, actorId, dto);
  }

  @Put('platform/vendors/:id/admin-password')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: reset Primary Vendor Admin password' })
  async resetVendorAdminPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: { newPassword: string },
  ) {
    return this.tenantsService.resetAdminPassword(id, actorId, dto.newPassword);
  }

  // ---------------------------------------------------------------------------
  // /platform/tenants aliases (Backwards compatibility)
  // ---------------------------------------------------------------------------
  @Get('platform/tenants')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: list all tenants' })
  async findAllTenants(@Query() query: QueryVendorDto) {
    return this.tenantsService.findAll(query);
  }

  @Get('platform/tenants/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: get tenant by ID' })
  async findOneTenant(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.findOne(id);
  }

  @Post('platform/tenants')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: create tenant' })
  async createTenant(
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateVendorDto,
  ) {
    return this.tenantsService.create(actorId, dto);
  }

  @Patch('platform/tenants/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: update tenant' })
  async updateTenant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVendorDto,
  ) {
    return this.tenantsService.update(id, dto);
  }

  @Patch('platform/tenants/:id/status')
  @Roles(RoleCode.SUPER_ADMIN)
  @ApiOperation({ summary: 'Platform admin: update tenant status' })
  async updateTenantStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateVendorStatusDto,
  ) {
    return this.tenantsService.updateStatus(id, actorId, dto);
  }
}
