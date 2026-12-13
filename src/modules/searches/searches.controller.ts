import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SearchesService } from './searches.service';
import { CreateSearchDto } from './dto/create-search.dto';
import { DiscoverLeadsDto } from './dto/discover-leads.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Searches')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('searches')
export class SearchesController {
  constructor(private readonly searchesService: SearchesService) {}

  @Get('config-status')
  @RequirePermissions('lead_finder.view')
  @ApiOperation({ summary: 'Get sanitized status of Google Places and Payment integrations' })
  async getConfigStatus() {
    return this.searchesService.getIntegrationsStatus();
  }

  @Post('reload-config')
  @RequirePermissions('lead_finder.search')
  @ApiOperation({ summary: 'Reload centralized integrations configuration' })
  async reloadConfig() {
    return this.searchesService.reloadIntegrationsConfig();
  }

  @Post('discover')
  @RequirePermissions('lead_finder.search')
  @ApiOperation({ summary: 'Execute Google Places API (New) territory business discovery' })
  async discoverLeads(
    @CurrentUser('id') userId: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: DiscoverLeadsDto,
  ) {
    return this.searchesService.discoverLeads(userId, tenantId, dto);
  }

  @Get()
  @RequirePermissions('lead_finder.view')
  @ApiOperation({ summary: 'List all searches' })
  async findAll(@CurrentUser('id') userId: string) {
    return this.searchesService.findAll(userId);
  }

  @Get(':id')
  @RequirePermissions('lead_finder.view')
  @ApiOperation({ summary: 'Get search details by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.searchesService.findOne(id);
  }

  @Post()
  @RequirePermissions('lead_finder.search')
  @ApiOperation({ summary: 'Create and initialize a new lead discovery search' })
  async create(
    @CurrentUser('id') userId: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: CreateSearchDto,
  ) {
    return this.searchesService.create(userId, dto, tenantId);
  }
}
