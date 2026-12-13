import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { ReportsService } from './reports.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { QueryTeamPerformanceDto } from './dto/query-team-performance.dto';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('sidebar-counts')
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'Get live consolidated sidebar queue counts' })
  async getSidebarCounts(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
  ) {
    return this.reportsService.getSidebarCounts(tenantId, userId, roles);
  }

  @Get('dashboard')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Get aggregated dashboard summary data' })
  async getDashboard(@CurrentTenant() tenantId: string) {
    return this.reportsService.getDashboardData(tenantId);
  }

  @Get('telemetry')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Get full reporting telemetry and analytics data' })
  async getTelemetry(@CurrentTenant() tenantId: string) {
    return this.reportsService.getTelemetryData(tenantId);
  }

  @Get('team-performance')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Get tenant team performance metrics across all 18 dimensions' })
  async getTeamPerformance(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryTeamPerformanceDto,
    @CurrentUser() user: any,
  ) {
    return this.reportsService.getTeamPerformance(tenantId, query, user);
  }

  @Get('team-performance/export')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Export team performance report to Excel/CSV' })
  async exportTeamPerformance(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryTeamPerformanceDto,
    @CurrentUser() user: any,
    @Res() res: Response,
  ) {
    const csvData = await this.reportsService.exportTeamPerformanceCsv(tenantId, query, user);
    const filename = `team-performance-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvData);
  }
}
