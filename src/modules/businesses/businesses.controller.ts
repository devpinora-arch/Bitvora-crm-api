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
import { BusinessesService } from './businesses.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { QueryBusinessDto } from './dto/query-business.dto';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Businesses')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Get()
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'List businesses with pagination and search' })
  async findAll(@Query() query: QueryBusinessDto) {
    return this.businessesService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('leads.view')
  @ApiOperation({ summary: 'Get business by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.businessesService.findOne(id);
  }

  @Post()
  @RequirePermissions('leads.create')
  @ApiOperation({ summary: 'Create business (or retrieve if googlePlaceId already exists)' })
  async create(@Body() dto: CreateBusinessDto) {
    return this.businessesService.create(dto);
  }

  @Put(':id')
  @RequirePermissions('leads.edit')
  @ApiOperation({ summary: 'Update an existing business' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBusinessDto,
  ) {
    return this.businessesService.update(id, dto);
  }
}
