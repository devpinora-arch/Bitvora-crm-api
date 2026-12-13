import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { CommercialNiche } from './entities/commercial-niche.entity';
import { CommercialCategory } from './entities/commercial-category.entity';
import { CommercialNicheStatusHistory } from './entities/commercial-niche-status-history.entity';
import { CreateCommercialNicheDto } from './dto/create-commercial-niche.dto';
import { UpdateCommercialNicheDto } from './dto/update-commercial-niche.dto';
import { UpdateCommercialNicheStatusDto } from './dto/update-commercial-niche-status.dto';
import { QueryCommercialNicheDto } from './dto/query-commercial-niche.dto';
import { CommercialMasterStatus } from '../../common/enums';

@Injectable()
export class CommercialNichesService {
  constructor(
    @InjectRepository(CommercialNiche)
    private readonly nicheRepository: Repository<CommercialNiche>,
    @InjectRepository(CommercialCategory)
    private readonly categoryRepository: Repository<CommercialCategory>,
    @InjectRepository(CommercialNicheStatusHistory)
    private readonly statusHistoryRepository: Repository<CommercialNicheStatusHistory>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: QueryCommercialNicheDto): Promise<{
    items: CommercialNiche[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    const qb = this.nicheRepository
      .createQueryBuilder('niche')
      .leftJoinAndSelect('niche.category', 'category')
      .orderBy('niche.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.categoryId) {
      qb.andWhere('niche.category_id = :catId', { catId: query.categoryId });
    }

    if (query.status && query.status.toUpperCase() !== 'ALL') {
      const statusUpper = query.status.trim().toUpperCase();
      qb.andWhere('UPPER(niche.status) = :status', { status: statusUpper });
    }

    if (query.search && query.search.trim()) {
      const search = `%${query.search.trim()}%`;
      qb.andWhere(
        '(niche.name ILIKE :search OR niche.code ILIKE :search)',
        { search },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async getActiveNiches(categoryId?: string): Promise<CommercialNiche[]> {
    const qb = this.nicheRepository
      .createQueryBuilder('niche')
      .innerJoinAndSelect('niche.category', 'category')
      .where('niche.status = :nicheStatus', {
        nicheStatus: CommercialMasterStatus.ACTIVE,
      })
      .andWhere('category.status = :catStatus', {
        catStatus: CommercialMasterStatus.ACTIVE,
      })
      .orderBy('niche.name', 'ASC');

    if (categoryId) {
      qb.andWhere('niche.category_id = :categoryId', { categoryId });
    }

    return qb.getMany();
  }

  async findOne(id: string): Promise<CommercialNiche> {
    const qb = this.nicheRepository
      .createQueryBuilder('niche')
      .leftJoinAndSelect('niche.category', 'category')
      .leftJoinAndSelect('niche.creator', 'creator')
      .leftJoinAndSelect('niche.updater', 'updater')
      .leftJoinAndSelect('niche.status_history', 'status_history')
      .leftJoinAndSelect('status_history.changer', 'changer')
      .where('niche.id = :id', { id })
      .orderBy('status_history.changed_at', 'DESC');

    const niche = await qb.getOne();

    if (!niche) {
      throw new NotFoundException(`Commercial Niche with ID ${id} not found`);
    }

    return niche;
  }

  async create(
    userId: string,
    dto: CreateCommercialNicheDto,
  ): Promise<CommercialNiche> {
    // 1. Validate parent Category exists and is ACTIVE
    const parentCategory = await this.categoryRepository.findOne({
      where: { id: dto.categoryId },
    });

    if (!parentCategory) {
      throw new NotFoundException(
        `Parent commercial category with ID ${dto.categoryId} not found`,
      );
    }

    if (parentCategory.status !== CommercialMasterStatus.ACTIVE) {
      throw new BadRequestException(
        `Cannot create niche under inactive category "${parentCategory.name}". Activate the category first.`,
      );
    }

    const normalizedName = dto.name.trim();
    const normalizedCode = dto.code.trim().toUpperCase();

    // 2. Case-insensitive duplicate check for name within category
    const existingName = await this.nicheRepository
      .createQueryBuilder('niche')
      .where('niche.category_id = :catId AND LOWER(niche.name) = LOWER(:name)', {
        catId: dto.categoryId,
        name: normalizedName,
      })
      .getOne();

    if (existingName) {
      throw new ConflictException({
        statusCode: 409,
        message: `A niche with name "${normalizedName}" already exists within this category`,
        error: 'Conflict',
        code: 'COMMERCIAL_NICHE_NAME_EXISTS',
      });
    }

    // 3. Case-insensitive duplicate check for code within category
    const existingCode = await this.nicheRepository
      .createQueryBuilder('niche')
      .where('niche.category_id = :catId AND LOWER(niche.code) = LOWER(:code)', {
        catId: dto.categoryId,
        code: normalizedCode,
      })
      .getOne();

    if (existingCode) {
      throw new ConflictException({
        statusCode: 409,
        message: `A niche with code "${normalizedCode}" already exists within this category`,
        error: 'Conflict',
        code: 'COMMERCIAL_NICHE_CODE_EXISTS',
      });
    }

    // 4. Status and reason validation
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
        const niche = manager.create(CommercialNiche, {
          category_id: dto.categoryId,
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

        const savedNiche = await manager.save(CommercialNiche, niche);
        savedId = savedNiche.id;

        // Append initial status history
        const history = manager.create(CommercialNicheStatusHistory, {
          niche_id: savedNiche.id,
          previous_status: null,
          new_status: status,
          reason:
            status === CommercialMasterStatus.INACTIVE
              ? dto.inactiveReason?.trim() || 'Created as INACTIVE'
              : 'Initial niche creation',
          changed_by: userId,
        });
        await manager.save(CommercialNicheStatusHistory, history);
      });
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        error?.message?.toLowerCase().includes('unique')
      ) {
        throw new ConflictException({
          statusCode: 409,
          message: 'Niche with this name or code already exists in this category',
          error: 'Conflict',
          code: 'COMMERCIAL_NICHE_DUPLICATE',
        });
      }
      throw error;
    }

    return this.findOne(savedId!);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateCommercialNicheDto,
    rawBody?: any,
  ): Promise<CommercialNiche> {
    // Strictly reject changes to immutable fields or status through edit
    if (rawBody) {
      if (rawBody.name !== undefined) {
        throw new BadRequestException(
          'Niche Name is immutable and cannot be updated after creation',
        );
      }
      if (rawBody.code !== undefined) {
        throw new BadRequestException(
          'Niche Code is immutable and cannot be updated after creation',
        );
      }
      if (rawBody.categoryId !== undefined || rawBody.category_id !== undefined) {
        throw new BadRequestException(
          'Parent Category is immutable and cannot be changed after creation',
        );
      }
      if (rawBody.status !== undefined) {
        throw new BadRequestException(
          'Status cannot be changed via edit; use dedicated activate/deactivate actions',
        );
      }
    }

    const niche = await this.nicheRepository.findOne({ where: { id } });
    if (!niche) {
      throw new NotFoundException(`Commercial Niche with ID ${id} not found`);
    }

    if (dto.description !== undefined) {
      niche.description = dto.description ? dto.description.trim() : null;
    }

    niche.updated_by = userId;
    await this.nicheRepository.save(niche);

    return this.findOne(id);
  }

  async updateStatus(
    id: string,
    userId: string,
    dto: UpdateCommercialNicheStatusDto,
  ): Promise<CommercialNiche> {
    const niche = await this.nicheRepository.findOne({
      where: { id },
      relations: ['category'],
    });

    if (!niche) {
      throw new NotFoundException(`Commercial Niche with ID ${id} not found`);
    }

    // Prevent duplicate activation/deactivation actions
    if (niche.status === dto.status) {
      throw new BadRequestException(
        `Commercial niche is already in ${dto.status} status`,
      );
    }

    // If activating niche, verify parent category is ACTIVE
    if (dto.status === CommercialMasterStatus.ACTIVE) {
      if (niche.category.status !== CommercialMasterStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot activate niche "${niche.name}" because its parent category "${niche.category.name}" is currently INACTIVE. Reactivate the parent category first.`,
        );
      }
    }

    // Validate reason for deactivation
    if (dto.status === CommercialMasterStatus.INACTIVE) {
      if (!dto.reason || dto.reason.trim().length < 5) {
        throw new BadRequestException(
          'A mandatory reason with at least 5 characters is required for deactivation',
        );
      }
    }

    const previousStatus = niche.status;

    await this.dataSource.transaction(async (manager) => {
      const nicheInTx = await manager.findOne(CommercialNiche, { where: { id } });
      if (!nicheInTx) {
        throw new NotFoundException(`Commercial Niche with ID ${id} not found`);
      }

      nicheInTx.status = dto.status;
      if (dto.status === CommercialMasterStatus.INACTIVE) {
        nicheInTx.inactive_reason = dto.reason!.trim();
      } else {
        nicheInTx.inactive_reason = null;
      }
      nicheInTx.updated_by = userId;

      await manager.save(CommercialNiche, nicheInTx);

      // Save audit record
      const history = manager.create(CommercialNicheStatusHistory, {
        niche_id: id,
        previous_status: previousStatus,
        new_status: dto.status,
        reason: dto.reason ? dto.reason.trim() : 'Niche reactivated',
        changed_by: userId,
      });
      await manager.save(CommercialNicheStatusHistory, history);
    });

    return this.findOne(id);
  }

  async getStatusHistory(id: string): Promise<CommercialNicheStatusHistory[]> {
    const exists = await this.nicheRepository.count({ where: { id } });
    if (!exists) {
      throw new NotFoundException(`Commercial Niche with ID ${id} not found`);
    }

    return this.statusHistoryRepository.find({
      where: { niche_id: id },
      relations: ['changer'],
      order: { changed_at: 'DESC' },
    });
  }
}
