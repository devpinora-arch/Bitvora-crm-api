import {
  Controller,
  Get,
  Post,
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
import { CommercialNichesService } from './commercial-niches.service';
import { CreateCommercialNicheDto } from './dto/create-commercial-niche.dto';
import { UpdateCommercialNicheDto } from './dto/update-commercial-niche.dto';
import { UpdateCommercialNicheStatusDto } from './dto/update-commercial-niche-status.dto';
import { QueryCommercialNicheDto } from './dto/query-commercial-niche.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RoleCode } from '../../common/enums';

@ApiTags('Commercial Niches')
@ApiBearerAuth()
@UseGuards(RolesGuard, PermissionsGuard)
@Controller('commercial-niches')
export class CommercialNichesController {
  constructor(private readonly nichesService: CommercialNichesService) {}

  @Get()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN, RoleCode.TENANT_MEMBER)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({
    summary: 'List all commercial niches with pagination, filters and search',
  })
  async findAll(@Query() query: QueryCommercialNicheDto) {
    return this.nichesService.findAll(query);
  }

  @Get('active')
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.ADMIN,
    RoleCode.TENANT_ADMIN,
    RoleCode.TENANT_MEMBER,
    RoleCode.USER,
  )
  @ApiOperation({
    summary: 'List active commercial niches under active categories for dropdowns',
  })
  async getActiveNiches(@Query('categoryId') categoryId?: string) {
    return this.nichesService.getActiveNiches(categoryId);
  }

  @Get(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN, RoleCode.TENANT_MEMBER)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({ summary: 'Get commercial niche by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.nichesService.findOne(id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({ summary: 'Create a new commercial niche' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCommercialNicheDto,
  ) {
    return this.nichesService.create(userId, dto);
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({
    summary: 'Update editable niche fields (description only, name/code/category immutable)',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateCommercialNicheDto,
    @Req() req: Request,
  ) {
    return this.nichesService.update(id, userId, dto, req.body);
  }

  @Patch(':id/status')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({
    summary: 'Activate or deactivate commercial niche with mandatory reason',
  })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateCommercialNicheStatusDto,
  ) {
    return this.nichesService.updateStatus(id, userId, dto);
  }

  @Get(':id/status-history')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({
    summary: 'Get status change audit history for a commercial niche',
  })
  async getStatusHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.nichesService.getStatusHistory(id);
  }
}

