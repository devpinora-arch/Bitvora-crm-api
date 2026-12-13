import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BusinessCategory } from './entities/business-category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(BusinessCategory)
    private categoryRepository: Repository<BusinessCategory>,
  ) {}

  async findAll(activeOnly = false): Promise<BusinessCategory[]> {
    const where = activeOnly ? { is_active: true } : {};
    return this.categoryRepository.find({
      where,
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<BusinessCategory> {
    const category = await this.categoryRepository.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Category with ID ${id} not found`);
    }
    return category;
  }

  async create(dto: CreateCategoryDto): Promise<BusinessCategory> {
    const existing = await this.categoryRepository.findOne({
      where: { name: dto.name },
    });
    if (existing) {
      throw new ConflictException(`Category "${dto.name}" already exists`);
    }

    const category = this.categoryRepository.create({
      name: dto.name,
      description: dto.description || null,
      search_keywords: dto.searchKeywords || [],
      is_active: dto.isActive !== undefined ? dto.isActive : true,
    });

    return this.categoryRepository.save(category);
  }

  async update(id: string, dto: UpdateCategoryDto): Promise<BusinessCategory> {
    const category = await this.findOne(id);

    if (dto.name && dto.name !== category.name) {
      const existing = await this.categoryRepository.findOne({
        where: { name: dto.name },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(`Category "${dto.name}" already exists`);
      }
      category.name = dto.name;
    }

    if (dto.description !== undefined) category.description = dto.description;
    if (dto.searchKeywords !== undefined) category.search_keywords = dto.searchKeywords;
    if (dto.isActive !== undefined) category.is_active = dto.isActive;

    return this.categoryRepository.save(category);
  }
}
