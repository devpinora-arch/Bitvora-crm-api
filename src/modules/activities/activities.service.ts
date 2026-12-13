import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Activity } from './entities/activity.entity';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { CreateActivityDto } from './dto/create-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';
import { QueryActivityDto } from './dto/query-activity.dto';
import { ActivityStatus } from '../../common/enums';

@Injectable()
export class ActivitiesService {
  constructor(
    @InjectRepository(Activity)
    private activityRepository: Repository<Activity>,
    @InjectRepository(Lead)
    private leadRepository: Repository<Lead>,
    @InjectRepository(Client)
    private clientRepository: Repository<Client>,
  ) {}

  async findAll(query: QueryActivityDto): Promise<{ items: Activity[]; total: number; page: number; limit: number }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const qb = this.activityRepository
      .createQueryBuilder('activity')
      .leftJoinAndSelect('activity.lead', 'lead')
      .leftJoinAndSelect('activity.client', 'client')
      .leftJoinAndSelect('activity.assignee', 'assignee')
      .leftJoinAndSelect('activity.creator', 'creator')
      .orderBy('activity.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.type) {
      qb.andWhere('activity.type = :type', { type: query.type });
    }

    if (query.status) {
      qb.andWhere('activity.status = :status', { status: query.status });
    }

    if (query.leadId) {
      qb.andWhere('activity.lead_id = :leadId', { leadId: query.leadId });
    }

    if (query.clientId) {
      qb.andWhere('activity.client_id = :clientId', { clientId: query.clientId });
    }

    if (query.assignedTo) {
      qb.andWhere('activity.assigned_to = :assignedTo', { assignedTo: query.assignedTo });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(id: string): Promise<Activity> {
    const activity = await this.activityRepository.findOne({
      where: { id },
      relations: ['lead', 'client', 'assignee', 'creator'],
    });
    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found`);
    }
    return activity;
  }

  async create(userId: string, dto: CreateActivityDto): Promise<Activity> {
    if (dto.leadId) {
      const leadExists = await this.leadRepository.findOne({ where: { id: dto.leadId } });
      if (!leadExists) {
        throw new BadRequestException(`Referenced Lead ID ${dto.leadId} does not exist`);
      }
    }

    if (dto.clientId) {
      const clientExists = await this.clientRepository.findOne({ where: { id: dto.clientId } });
      if (!clientExists) {
        throw new BadRequestException(`Referenced Client ID ${dto.clientId} does not exist`);
      }
    }

    const activity = this.activityRepository.create({
      type: dto.type,
      title: dto.title,
      lead_id: dto.leadId || null,
      client_id: dto.clientId || null,
      scheduled_at: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      status: dto.status || ActivityStatus.SCHEDULED,
      assigned_to: dto.assignedTo || null,
      notes: dto.notes || null,
      created_by: userId,
    });

    const saved = await this.activityRepository.save(activity);
    return this.findOne(saved.id);
  }

  async update(id: string, dto: UpdateActivityDto): Promise<Activity> {
    const activity = await this.findOne(id);

    if (dto.type !== undefined) activity.type = dto.type;
    if (dto.title !== undefined) activity.title = dto.title;
    if (dto.scheduledAt !== undefined) activity.scheduled_at = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    if (dto.status !== undefined) {
      activity.status = dto.status;
      if (dto.status === ActivityStatus.COMPLETED || dto.status === ActivityStatus.CANCELLED) {
        activity.completed_at = new Date();
      }
    }
    if (dto.assignedTo !== undefined) activity.assigned_to = dto.assignedTo;
    if (dto.notes !== undefined) activity.notes = dto.notes;

    await this.activityRepository.save(activity);
    return this.findOne(id);
  }
}
