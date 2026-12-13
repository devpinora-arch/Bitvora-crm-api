import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { CommercialCategory } from './entities/commercial-category.entity';
import { CommercialCategoryStatusHistory } from './entities/commercial-category-status-history.entity';
import { CreateCommercialCategoryDto } from './dto/create-commercial-category.dto';
import { UpdateCommercialCategoryDto } from './dto/update-commercial-category.dto';
import { UpdateCommercialCategoryStatusDto } from './dto/update-commercial-category-status.dto';
import { QueryCommercialCategoryDto } from './dto/query-commercial-category.dto';
import { CommercialMasterStatus } from '../../common/enums';

@Injectable()
export class CommercialCategoriesService {
  constructor(
    @InjectRepository(CommercialCategory)
    private readonly categoryRepository: Repository<CommercialCategory>,
    @InjectRepository(CommercialCategoryStatusHistory)
    private readonly statusHistoryRepository: Repository<CommercialCategoryStatusHistory>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: QueryCommercialCategoryDto): Promise<{
    items: CommercialCategory[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    const qb = this.categoryRepository
      .createQueryBuilder('category')
      .loadRelationCountAndMap(
        'category.niches_count',
        'category.niches',
      )
      .orderBy('category.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status && query.status.toUpperCase() !== 'ALL') {
      const statusUpper = query.status.trim().toUpperCase();
      qb.andWhere('UPPER(category.status) = :status', { status: statusUpper });
    }

    if (query.search && query.search.trim()) {
      const search = `%${query.search.trim()}%`;
      qb.andWhere(
        '(category.name ILIKE :search OR category.code ILIKE :search)',
        { search },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async getActiveCategories(): Promise<CommercialCategory[]> {
    return this.categoryRepository
      .createQueryBuilder('category')
      .leftJoinAndSelect(
        'category.niches',
        'niche',
        'niche.status = :nicheStatus',
        { nicheStatus: CommercialMasterStatus.ACTIVE },
      )
      .where('category.status = :catStatus', {
        catStatus: CommercialMasterStatus.ACTIVE,
      })
      .orderBy('category.name', 'ASC')
      .addOrderBy('niche.name', 'ASC')
      .getMany();
  }

  async findOne(id: string): Promise<CommercialCategory> {
    const qb = this.categoryRepository
      .createQueryBuilder('category')
      .leftJoinAndSelect('category.creator', 'creator')
      .leftJoinAndSelect('category.updater', 'updater')
      .leftJoinAndSelect('category.niches', 'niches')
      .leftJoinAndSelect('category.status_history', 'status_history')
      .leftJoinAndSelect('status_history.changer', 'changer')
      .loadRelationCountAndMap('category.niches_count', 'category.niches')
      .where('category.id = :id', { id })
      .orderBy('status_history.changed_at', 'DESC');

    const category = await qb.getOne();

    if (!category) {
      throw new NotFoundException(`Commercial Category with ID ${id} not found`);
    }

    return category;
  }

  async create(
    userId: string,
    dto: CreateCommercialCategoryDto,
  ): Promise<CommercialCategory> {
    const normalizedName = dto.name.trim();
    const normalizedCode = dto.code.trim().toUpperCase();

    // 1. Case-insensitive duplicate check for name
    const existingName = await this.categoryRepository
      .createQueryBuilder('cat')
      .where('LOWER(cat.name) = LOWER(:name)', { name: normalizedName })
      .getOne();

    if (existingName) {
      throw new ConflictException({
        statusCode: 409,
        message: `A commercial category with name "${normalizedName}" already exists`,
        error: 'Conflict',
        code: 'COMMERCIAL_CATEGORY_NAME_EXISTS',
      });
    }

    // 2. Case-insensitive duplicate check for code
    const existingCode = await this.categoryRepository
      .createQueryBuilder('cat')
      .where('LOWER(cat.code) = LOWER(:code)', { code: normalizedCode })
      .getOne();

    if (existingCode) {
      throw new ConflictException({
        statusCode: 409,
        message: `A commercial category with code "${normalizedCode}" already exists`,
        error: 'Conflict',
        code: 'COMMERCIAL_CATEGORY_CODE_EXISTS',
      });
    }

    // 3. Status and reason validation
    const status = dto.status || CommercialMasterStatus.ACTIVE;
    if (
      status === CommercialMasterStatus.INACTIVE &&
      (!dto.inactiveReason || dto.inactiveReason.trim().length < 5)
    ) {
      throw new BadRequestException(
        'Inactive reason is required when status is INACTIVE (minimum 5 characters)',
      );
    }

    let savedId: string;

    try {
      await this.dataSource.transaction(async (manager) => {
        const cat = manager.create(CommercialCategory, {
          name: normalizedName,
          code: normalizedCode,
          description: dto.description?.trim() || null,
          status,
          inactive_reason:
            status === CommercialMasterStatus.INACTIVE
              ? dto.inactiveReason?.trim() || null
              : null,
          created_by: userId,
          updated_by: userId,
        });

        const savedCat = await manager.save(CommercialCategory, cat);
        savedId = savedCat.id;

        // Append initial status history
        const history = manager.create(CommercialCategoryStatusHistory, {
          category_id: savedCat.id,
          previous_status: null,
          new_status: status,
          reason:
            status === CommercialMasterStatus.INACTIVE
              ? dto.inactiveReason?.trim() || 'Created as INACTIVE'
              : 'Initial category creation',
          changed_by: userId,
        });
        await manager.save(CommercialCategoryStatusHistory, history);
      });
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        error?.message?.toLowerCase().includes('unique')
      ) {
        throw new ConflictException({
          statusCode: 409,
          message: 'Category with this name or code already exists',
          error: 'Conflict',
          code: 'COMMERCIAL_CATEGORY_DUPLICATE',
        });
      }
      throw error;
    }

    return this.findOne(savedId!);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateCommercialCategoryDto,
    rawBody?: any,
  ): Promise<CommercialCategory> {
    // Strictly reject changes to immutable fields (name, code) or status through edit
    if (rawBody) {
      if (rawBody.name !== undefined) {
        throw new BadRequestException(
          'Category Name is immutable and cannot be updated after creation',
        );
      }
      if (rawBody.code !== undefined) {
        throw new BadRequestException(
          'Category Code is immutable and cannot be updated after creation',
        );
      }
      if (rawBody.status !== undefined) {
        throw new BadRequestException(
          'Status cannot be changed via edit; use dedicated activate/deactivate actions',
        );
      }
    }

    const category = await this.categoryRepository.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Commercial Category with ID ${id} not found`);
    }

    if (dto.description !== undefined) {
      category.description = dto.description ? dto.description.trim() : null;
    }

    category.updated_by = userId;
    await this.categoryRepository.save(category);

    return this.findOne(id);
  }

  async updateStatus(
    id: string,
    userId: string,
    dto: UpdateCommercialCategoryStatusDto,
  ): Promise<CommercialCategory> {
    const category = await this.categoryRepository.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Commercial Category with ID ${id} not found`);
    }

    // Prevent duplicate activation/deactivation actions producing duplicate audit logs
    if (category.status === dto.status) {
      throw new BadRequestException(
        `Commercial category is already in ${dto.status} status`,
      );
    }

    // Validate reason for deactivation
    if (dto.status === CommercialMasterStatus.INACTIVE) {
      if (!dto.reason || dto.reason.trim().length < 5) {
        throw new BadRequestException(
          'A mandatory reason with at least 5 characters is required for deactivation',
        );
      }
    }

    const previousStatus = category.status;

    await this.dataSource.transaction(async (manager) => {
      const catInTx = await manager.findOne(CommercialCategory, { where: { id } });
      if (!catInTx) {
        throw new NotFoundException(`Commercial Category with ID ${id} not found`);
      }

      catInTx.status = dto.status;
      if (dto.status === CommercialMasterStatus.INACTIVE) {
        catInTx.inactive_reason = dto.reason!.trim();
      } else {
        catInTx.inactive_reason = null;
      }
      catInTx.updated_by = userId;

      await manager.save(CommercialCategory, catInTx);

      // Save audit record
      const history = manager.create(CommercialCategoryStatusHistory, {
        category_id: id,
        previous_status: previousStatus,
        new_status: dto.status,
        reason: dto.reason ? dto.reason.trim() : 'Category reactivated',
        changed_by: userId,
      });
      await manager.save(CommercialCategoryStatusHistory, history);
    });

    return this.findOne(id);
  }

  async getStatusHistory(id: string): Promise<CommercialCategoryStatusHistory[]> {
    const exists = await this.categoryRepository.count({ where: { id } });
    if (!exists) {
      throw new NotFoundException(`Commercial Category with ID ${id} not found`);
    }

    return this.statusHistoryRepository.find({
      where: { category_id: id },
      relations: ['changer'],
      order: { changed_at: 'DESC' },
    });
  }
}
