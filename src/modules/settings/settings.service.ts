import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppSetting } from './entities/app-setting.entity';
import { SetSettingDto } from './dto/set-setting.dto';

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AppSetting)
    private settingRepository: Repository<AppSetting>,
  ) {}

  async findAll(): Promise<AppSetting[]> {
    return this.settingRepository.find({
      relations: ['updater'],
      order: { key: 'ASC' },
    });
  }

  async findByKey(key: string): Promise<AppSetting> {
    const setting = await this.settingRepository.findOne({
      where: { key },
      relations: ['updater'],
    });
    if (!setting) {
      throw new NotFoundException(`Setting with key "${key}" not found`);
    }
    return setting;
  }

  async set(userId: string, dto: SetSettingDto): Promise<AppSetting> {
    let setting = await this.settingRepository.findOne({ where: { key: dto.key } });

    if (!setting) {
      setting = this.settingRepository.create({
        key: dto.key,
        value: dto.value,
        description: dto.description || null,
        updated_by: userId,
      });
    } else {
      setting.value = dto.value;
      if (dto.description !== undefined) setting.description = dto.description;
      setting.updated_by = userId;
    }

    return this.settingRepository.save(setting);
  }
}
