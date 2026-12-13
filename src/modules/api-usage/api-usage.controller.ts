import { Controller, Get, Post, Body, UseGuards, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ApiUsageService } from './api-usage.service';
import { RecordApiUsageDto } from './dto/record-api-usage.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('API Usage')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('api-usage')
export class ApiUsageController {
  constructor(private readonly apiUsageService: ApiUsageService) {}

  @Get()
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'List API usage audit records' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async findAll(@Query('limit') limit?: number) {
    return this.apiUsageService.findAll(limit ? Number(limit) : 50);
  }

  @Get('summary')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Get total API consumption and estimated cost summary' })
  async getSummary() {
    return this.apiUsageService.getSummary();
  }

  @Post('record')
  @RequirePermissions('lead_finder.search')
  @ApiOperation({ summary: 'Record external provider API call telemetry' })
  async record(
    @CurrentUser('id') userId: string,
    @Body() dto: RecordApiUsageDto,
  ) {
    return this.apiUsageService.record(userId, dto);
  }
}
