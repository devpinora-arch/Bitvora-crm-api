import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiUsage } from './entities/api-usage.entity';
import { RecordApiUsageDto } from './dto/record-api-usage.dto';

@Injectable()
export class ApiUsageService {
  constructor(
    @InjectRepository(ApiUsage)
    private apiUsageRepository: Repository<ApiUsage>,
  ) {}

  async findAll(limit = 50): Promise<ApiUsage[]> {
    return this.apiUsageRepository.find({
      relations: ['user', 'search'],
      order: { created_at: 'DESC' },
      take: limit,
    });
  }

  async getSummary(): Promise<{ totalRequests: number; totalEstimatedCost: number; byProvider: Record<string, number> }> {
    const records = await this.apiUsageRepository.find();
    let totalRequests = 0;
    let totalEstimatedCost = 0;
    const byProvider: Record<string, number> = {};

    for (const record of records) {
      totalRequests += record.request_count || 1;
      totalEstimatedCost += Number(record.estimated_cost || 0);
      byProvider[record.provider] = (byProvider[record.provider] || 0) + (record.request_count || 1);
    }

    return {
      totalRequests,
      totalEstimatedCost: Number(totalEstimatedCost.toFixed(4)),
      byProvider,
    };
  }

  async record(userId: string | null, dto: RecordApiUsageDto): Promise<ApiUsage> {
    const usage = this.apiUsageRepository.create({
      user_id: userId,
      search_id: dto.searchId || null,
      provider: dto.provider,
      operation: dto.operation,
      place_id: dto.placeId || null,
      request_count: dto.requestCount || 1,
      estimated_cost: dto.estimatedCost || null,
      status: dto.status || 'SUCCESS',
    });

    return this.apiUsageRepository.save(usage);
  }
}
