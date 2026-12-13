import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ReportsService } from './reports.service';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { FollowupStatus } from '../../common/enums';

describe('ReportsService', () => {
  let service: ReportsService;
  let dataSourceMock: any;

  beforeEach(async () => {
    // Generate dates relative to current Asia/Kolkata date
    const now = new Date();
    const todayKolkata = new Date(now.getTime());
    const tomorrowKolkata = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const yesterdayKolkata = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const pendingFollowupsList = [
      { id: 'f-today', scheduled_at: todayKolkata, status: FollowupStatus.PENDING, assigned_to: 'agent-1' },
      { id: 'f-upcoming', scheduled_at: tomorrowKolkata, status: FollowupStatus.PENDING, assigned_to: 'agent-1' },
      { id: 'f-overdue', scheduled_at: yesterdayKolkata, status: FollowupStatus.PENDING, assigned_to: 'agent-2' },
    ];

    const followupQbMock: any = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(pendingFollowupsList),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
    };

    const leadQbMock: any = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(10),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([{ status: 'NEW', count: '5' }]),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };

    const clientQbMock: any = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(4),
    };

    const leadRepoMock = {
      createQueryBuilder: jest.fn().mockReturnValue(leadQbMock),
      count: jest.fn().mockResolvedValue(10),
    };

    const clientRepoMock = {
      createQueryBuilder: jest.fn().mockReturnValue(clientQbMock),
      count: jest.fn().mockResolvedValue(4),
    };

    const followupRepoMock = {
      createQueryBuilder: jest.fn().mockReturnValue(followupQbMock),
      count: jest.fn().mockResolvedValue(3),
    };

    dataSourceMock = {
      getRepository: jest.fn().mockImplementation((entity) => {
        if (entity === Lead) return leadRepoMock;
        if (entity === Client) return clientRepoMock;
        if (entity === LeadFollowup) return followupRepoMock;
        return {};
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  describe('getSidebarCounts', () => {
    it('1. Calculates mutually exclusive Today, Upcoming, Overdue followups based on Asia/Kolkata date boundaries', async () => {
      const counts = await service.getSidebarCounts('mock-tenant-id');

      expect(counts.totalFollowups).toBe(3);
      expect(counts.todayFollowups).toBe(1);
      expect(counts.upcomingFollowups).toBe(1);
      expect(counts.overdueFollowups).toBe(1);
      expect(counts.todayFollowups + counts.upcomingFollowups + counts.overdueFollowups).toBe(counts.totalFollowups);
    });

    it('2. Preserves role-based filtering for sales agents (USER role)', async () => {
      await service.getSidebarCounts('mock-tenant-id', 'agent-1', ['USER']);
      const followupRepo = dataSourceMock.getRepository(LeadFollowup);
      const qb = followupRepo.createQueryBuilder();
      expect(qb.andWhere).toHaveBeenCalledWith('f.assigned_to = :userId', { userId: 'agent-1' });
    });
  });

  describe('getDashboardData', () => {
    it('3. Returns telemetry with pendingFollowups matching unique active lead count', async () => {
      const data = await service.getDashboardData('mock-tenant-id');

      expect(data.metrics.totalLeads).toBe(10);
      expect(data.metrics.pendingFollowups).toBe(3);
      expect(data.todaysFollowups).toBeDefined();
    });
  });
});
