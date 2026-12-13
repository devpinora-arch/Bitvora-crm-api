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
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientDto } from './dto/query-client.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Clients')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('clients')
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Get()
  @RequirePermissions('clients.view')
  @ApiOperation({ summary: 'List clients for authenticated organization' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryClientDto,
    @CurrentUser() user: any,
  ) {
    return this.clientsService.findAll(tenantId, query, user);
  }

  @Get(':id')
  @RequirePermissions('clients.view')
  @ApiOperation({ summary: 'Get client profile with history by ID' })
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ) {
    return this.clientsService.findOne(tenantId, id, user);
  }

  @Post()
  @RequirePermissions('clients.create')
  @ApiOperation({ summary: 'Create a new client account' })
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateClientDto,
  ) {
    return this.clientsService.create(tenantId, userId, dto);
  }

  @Put(':id')
  @RequirePermissions('clients.edit')
  @ApiOperation({ summary: 'Update client details and track status history' })
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateClientDto,
    @CurrentUser() user: any,
  ) {
    return this.clientsService.update(tenantId, id, userId, dto, user);
  }

  @Get(':id/assignment-history')
  @RequirePermissions('clients.view')
  @ApiOperation({ summary: 'Get audit history of client assignments and reassignments' })
  async getAssignmentHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clientsService.getAssignmentHistory(tenantId, id);
  }

  @Get(':id/lifecycle-history')
  @RequirePermissions('clients.view')
  @ApiOperation({ summary: 'Get audit history of client lifecycle status changes' })
  async getLifecycleHistory(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clientsService.getLifecycleHistory(tenantId, id);
  }
}
