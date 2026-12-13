import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LeadsService } from './leads.service';
import { LeadWorkflowService } from './lead-workflow.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { IngestLeadDto } from './dto/ingest-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { QueryLeadDto } from './dto/query-lead.dto';
import { RecordCallDto } from './dto/record-call.dto';
import { AddLeadNoteDto } from './dto/lead-note.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Leads')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('leads')
export class LeadsController {
  constructor(
    private readonly leadsService: LeadsService,
    private readonly workflowService: LeadWorkflowService,
  ) {}

  @Get()
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'List leads with filtering and pagination' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryLeadDto,
    @CurrentUser() user: { id: string; roles: string[]; permissions: string[] },
  ) {
    return this.leadsService.findAll(tenantId, query, user);
  }

  @Get(':id')
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'Get complete lead profile by ID' })
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string; roles: string[]; permissions: string[] },
  ) {
    return this.leadsService.findOne(tenantId, id, user);
  }

  @Post()
  @RequirePermissions('leads.create')
  @ApiOperation({ summary: 'Create a new lead' })
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateLeadDto,
  ) {
    return this.leadsService.create(tenantId, userId, dto);
  }

  @Post('ingest')
  @RequirePermissions('leads.create')
  @ApiOperation({ summary: 'Ingest lead directly from search/discovery with business deduplication' })
  async ingest(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: IngestLeadDto,
  ) {
    return this.leadsService.ingestLead(tenantId, userId, dto);
  }

  @Put(':id')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Update lead details or assignment' })
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user: { id: string; roles: string[]; permissions: string[] },
  ) {
    return this.leadsService.update(tenantId, id, dto, user);
  }

  @Post(':id/assign')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Admin assign or reassign lead to a team member' })
  async assignLead(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('assignedTo', ParseUUIDPipe) assignedTo: string,
    @CurrentUser() user: { id: string; roles: string[]; permissions: string[] },
  ) {
    return this.leadsService.assignLead(tenantId, id, assignedTo, user);
  }

  @Post(':id/assign-to-me')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Team member self-claim an unassigned lead' })
  async assignToMe(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string; roles: string[]; permissions: string[] },
  ) {
    return this.leadsService.assignToMe(tenantId, id, user);
  }

  @Get(':id/assignment-history')
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'Get audit history of lead assignments and claims' })
  async getAssignmentHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.leadsService.getAssignmentHistory(tenantId, id);
  }

  @Get(':id/activity-history')
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'Get audit history of lead activities and status updates' })
  async getActivityHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.leadsService.getActivityHistory(tenantId, id);
  }

  @Post(':id/calls')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Record call outcome and trigger workflow state transitions (BUSY, NOT_ATTEND, INTERESTED, NOT_INTERESTED)' })
  async recordCall(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RecordCallDto,
  ) {
    return this.workflowService.processCallOutcome(tenantId, id, userId, dto);
  }

  @Post(':id/notes')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Add a note to a lead' })
  async addNote(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: AddLeadNoteDto,
  ) {
    return this.leadsService.addNote(tenantId, id, userId, dto);
  }
}
