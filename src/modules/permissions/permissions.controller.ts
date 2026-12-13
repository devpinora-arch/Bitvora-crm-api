import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Permissions')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller()
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get('permissions')
  @ApiOperation({ summary: 'List all available system permissions' })
  async findAll() {
    return this.permissionsService.findAll();
  }

  @Get('modules/permissions')
  @ApiOperation({ summary: 'List module permission catalog for team management' })
  async getModulesCatalog() {
    return this.permissionsService.getModulesCatalog();
  }
}
