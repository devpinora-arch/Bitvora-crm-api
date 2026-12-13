import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { SetSettingDto } from './dto/set-setting.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'List all dynamic app settings' })
  async findAll() {
    return this.settingsService.findAll();
  }

  @Get(':key')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Get app setting by key' })
  async findByKey(@Param('key') key: string) {
    return this.settingsService.findByKey(key);
  }

  @Post()
  @RequirePermissions('settings.edit')
  @ApiOperation({ summary: 'Create or update an app setting' })
  async set(
    @CurrentUser('id') userId: string,
    @Body() dto: SetSettingDto,
  ) {
    return this.settingsService.set(userId, dto);
  }
}
