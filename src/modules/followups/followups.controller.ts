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
import { FollowupsService } from './followups.service';
import { CreateFollowupDto } from './dto/create-followup.dto';
import { UpdateFollowupDto } from './dto/update-followup.dto';
import { QueryFollowupDto } from './dto/query-followup.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Follow Ups')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('followups')
export class FollowupsController {
  constructor(private readonly followupsService: FollowupsService) {}

  @Get()
  @RequirePermissions('followups.view')
  @ApiOperation({ summary: 'List follow ups for authenticated organization' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: QueryFollowupDto,
    @CurrentUser() user: any,
  ) {
    return this.followupsService.findAll(tenantId, query, user);
  }

  @Get(':id')
  @RequirePermissions('followups.view')
  @ApiOperation({ summary: 'Get follow up by ID' })
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ) {
    return this.followupsService.findOne(tenantId, id, user);
  }

  @Post()
  @RequirePermissions('followups.create')
  @ApiOperation({ summary: 'Create a new follow up task' })
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateFollowupDto,
  ) {
    return this.followupsService.create(tenantId, userId, dto);
  }

  @Put(':id')
  @RequirePermissions('followups.edit')
  @ApiOperation({ summary: 'Update follow up status, schedule or remarks' })
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFollowupDto,
    @CurrentUser() user: any,
  ) {
    return this.followupsService.update(tenantId, id, dto, user);
  }
}
