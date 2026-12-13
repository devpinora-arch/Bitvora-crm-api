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
import { CommercialCategoriesService } from './commercial-categories.service';
import { CreateCommercialCategoryDto } from './dto/create-commercial-category.dto';
import { UpdateCommercialCategoryDto } from './dto/update-commercial-category.dto';
import { UpdateCommercialCategoryStatusDto } from './dto/update-commercial-category-status.dto';
import { QueryCommercialCategoryDto } from './dto/query-commercial-category.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RoleCode } from '../../common/enums';

@ApiTags('Commercial Categories')
@ApiBearerAuth()
@UseGuards(RolesGuard, PermissionsGuard)
@Controller('commercial-categories')
export class CommercialCategoriesController {
  constructor(
    private readonly categoriesService: CommercialCategoriesService,
  ) {}

  @Get()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN, RoleCode.TENANT_MEMBER)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({
    summary: 'List all commercial categories with pagination, filters and search',
  })
  async findAll(@Query() query: QueryCommercialCategoryDto) {
    return this.categoriesService.findAll(query);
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
    summary: 'List active commercial categories with active niches for selection dropdowns',
  })
  async getActiveCategories() {
    return this.categoriesService.getActiveCategories();
  }

  @Get(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN, RoleCode.TENANT_MEMBER)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({ summary: 'Get commercial category by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.findOne(id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({ summary: 'Create a new commercial category' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCommercialCategoryDto,
  ) {
    return this.categoriesService.create(userId, dto);
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({
    summary: 'Update editable category fields (description only, name/code immutable)',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateCommercialCategoryDto,
    @Req() req: Request,
  ) {
    return this.categoriesService.update(id, userId, dto, req.body);
  }

  @Patch(':id/status')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  @ApiOperation({
    summary: 'Activate or deactivate commercial category with mandatory reason',
  })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateCommercialCategoryStatusDto,
  ) {
    return this.categoriesService.updateStatus(id, userId, dto);
  }

  @Get(':id/status-history')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.TENANT_ADMIN)
  @RequirePermissions('commercial_categories.view')
  @ApiOperation({
    summary: 'Get status change audit history for a commercial category',
  })
  async getStatusHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.getStatusHistory(id);
  }
}

