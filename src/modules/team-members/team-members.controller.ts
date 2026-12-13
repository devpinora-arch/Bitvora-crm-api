import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TeamMembersService } from './team-members.service';
import { CreateTeamMemberDto } from './dto/create-team-member.dto';
import { UpdateTeamMemberDto } from './dto/update-team-member.dto';
import { UpdateTeamMemberStatusDto } from './dto/update-team-member-status.dto';
import { QueryTeamMemberDto } from './dto/query-team-member.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RoleCode } from '../../common/enums';

@ApiTags('Team Members')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('team-members')
export class TeamMembersController {
  constructor(private readonly teamMembersService: TeamMembersService) {}

  @Get()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'List team members for authenticated organization' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryTeamMemberDto,
  ) {
    return this.teamMembersService.findAll(tenantId, query);
  }

  @Get(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get team member profile by ID' })
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamMembersService.findOne(tenantId, id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create a new team member and issue invitation' })
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateTeamMemberDto,
  ) {
    return this.teamMembersService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update editable team member fields (email, phone, role, moduleAccess)' })
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateTeamMemberDto,
  ) {
    return this.teamMembersService.update(tenantId, id, actorId, dto);
  }

  @Patch(':id/status')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Activate or deactivate team member with mandatory audit reason' })
  async updateStatus(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateTeamMemberStatusDto,
  ) {
    return this.teamMembersService.updateStatus(tenantId, id, actorId, dto);
  }

  @Get(':id/permissions')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get module permission codes assigned to a team member' })
  async getPermissions(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamMembersService.getPermissions(tenantId, id);
  }

  @Put(':id/permissions')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Set module permissions for a team member' })
  async updatePermissions(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body('permissions') permissions: string[],
  ) {
    return this.teamMembersService.updatePermissions(tenantId, id, actorId, permissions);
  }

  @Get(':id/status-history')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get status change audit history for a team member' })
  async getStatusHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamMembersService.getStatusHistory(tenantId, id);
  }

  @Put(':id/password')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @ApiOperation({ summary: 'Reset login password for a team member' })
  async resetPassword(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: { newPassword: string },
  ) {
    return this.teamMembersService.resetPassword(tenantId, id, actorId, dto.newPassword);
  }
}
