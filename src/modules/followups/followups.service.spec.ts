import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FollowupsService } from './followups.service';
import { LeadFollowup } from './entities/lead-followup.entity';
import { Lead } from '../leads/entities/lead.entity';
import { FollowupStatus } from '../../common/enums';
import { NotFoundException } from '@nestjs/common';

describe('FollowupsService', () => {
  let service: FollowupsService;
  let followupRepoMock: any;
  let leadRepoMock: any;
  const mockTenantId = '00000000-0000-0000-0000-000000000001';

  const mockFollowup: Partial<LeadFollowup> = {
    id: 'followup-uuid-1',
    tenant_id: mockTenantId,
    lead_id: 'lead-uuid-1',
    reason: 'BUSY_CALLBACK',
    scheduled_at: new Date('2026-10-09T10:00:00.000Z'),
    status: FollowupStatus.PENDING,
    attempt_number: 1,
    remarks: 'Customer asked to call back',
    assigned_to: 'user-uuid-1',
    created_by: 'user-uuid-1',
  };

  beforeEach(async () => {
    const qbMock: any = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[mockFollowup], 1]),
    };

    followupRepoMock = {
      createQueryBuilder: jest.fn().mockReturnValue(qbMock),
      findOne: jest.fn().mockImplementation((options) => {
        if (options?.where?.id === 'nonexistent-id') return Promise.resolve(null);
        if (options?.where?.status === FollowupStatus.PENDING && options?.where?.lead_id === 'lead-with-pending') {
          return Promise.resolve({ ...mockFollowup, id: 'existing-pending-id' });
        }
        return Promise.resolve({ ...mockFollowup });
      }),
      create: jest.fn().mockImplementation((data) => ({ ...data, id: 'new-followup-id' })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: data.id || 'saved-followup-id' })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    leadRepoMock = {
      findOne: jest.fn().mockResolvedValue({ id: 'lead-uuid-1', tenant_id: mockTenantId }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FollowupsService,
        {
          provide: getRepositoryToken(LeadFollowup),
          useValue: followupRepoMock,
        },
        {
          provide: getRepositoryToken(Lead),
          useValue: leadRepoMock,
        },
      ],
    }).compile();

    service = module.get<FollowupsService>(FollowupsService);
  });

  describe('findAll and queue filtering', () => {
    it('1. Filter by queue=today: applies Asia/Kolkata day boundary SQL and defaults to PENDING', async () => {
      const qb = followupRepoMock.createQueryBuilder();
      await service.findAll(mockTenantId, { queue: 'today' });

      expect(qb.where).toHaveBeenCalledWith(
        'followup.tenant_id = :tenantId',
        { tenantId: mockTenantId },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        "(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date",
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'followup.status = :pendingStatus',
        { pendingStatus: FollowupStatus.PENDING },
      );
    });

    it('2. Filter by queue=upcoming: applies Asia/Kolkata future date filter', async () => {
      const qb = followupRepoMock.createQueryBuilder();
      await service.findAll(mockTenantId, { queue: 'upcoming' });

      expect(qb.andWhere).toHaveBeenCalledWith(
        "(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date",
      );
    });

    it('3. Filter by queue=overdue: applies Asia/Kolkata past date filter', async () => {
      const qb = followupRepoMock.createQueryBuilder();
      await service.findAll(mockTenantId, { queue: 'overdue' });

      expect(qb.andWhere).toHaveBeenCalledWith(
        "(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date",
      );
    });
  });

  describe('create (Enforcing single active follow-up)', () => {
    it('4. If pending follow-up exists for lead, updates existing record and syncs lead.next_call_at', async () => {
      const tomorrow10am = new Date(Date.now() + 24 * 60 * 60 * 1000);
      tomorrow10am.setUTCHours(4, 30, 0, 0); // 10:00 AM IST
      const scheduledISO = tomorrow10am.toISOString();

      await service.create(mockTenantId, 'user-uuid-1', {
        leadId: 'lead-with-pending',
        reason: 'BUSY_CALLBACK',
        scheduledAt: scheduledISO,
        remarks: 'Updated schedule',
      });

      expect(followupRepoMock.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'existing-pending-id',
          reason: 'BUSY_CALLBACK',
          remarks: 'Updated schedule',
        }),
      );
      expect(leadRepoMock.update).toHaveBeenCalledWith(
        { id: 'lead-with-pending', tenant_id: mockTenantId },
        { next_call_at: new Date(scheduledISO) },
      );
    });

    it('5. If no pending follow-up exists, creates new record and syncs lead.next_call_at', async () => {
      const tomorrow11am = new Date(Date.now() + 24 * 60 * 60 * 1000);
      tomorrow11am.setUTCHours(5, 30, 0, 0); // 11:00 AM IST
      const scheduledISO = tomorrow11am.toISOString();

      followupRepoMock.findOne.mockImplementation((options) => {
        if (options?.where?.status === FollowupStatus.PENDING) return Promise.resolve(null);
        return Promise.resolve({ ...mockFollowup, id: 'new-followup-id' });
      });

      await service.create(mockTenantId, 'user-uuid-1', {
        leadId: 'lead-without-pending',
        reason: 'INITIAL_FOLLOWUP',
        scheduledAt: scheduledISO,
      });

      expect(followupRepoMock.create).toHaveBeenCalled();
      expect(leadRepoMock.update).toHaveBeenCalledWith(
        { id: 'lead-without-pending', tenant_id: mockTenantId },
        { next_call_at: new Date(scheduledISO) },
      );
    });
  });

  describe('update (Rescheduling and Lead synchronization)', () => {
    it('6. Reschedule date updates follow-up and syncs parent lead.next_call_at', async () => {
      const tomorrow2pm = new Date(Date.now() + 24 * 60 * 60 * 1000);
      tomorrow2pm.setUTCHours(8, 30, 0, 0); // 02:00 PM IST
      const newDate = tomorrow2pm.toISOString();

      await service.update(mockTenantId, 'followup-uuid-1', {
        scheduledAt: newDate,
      });

      expect(followupRepoMock.save).toHaveBeenCalled();
      expect(leadRepoMock.update).toHaveBeenCalledWith(
        { id: 'lead-uuid-1', tenant_id: mockTenantId },
        { next_call_at: new Date(newDate) },
      );
    });

    it('7. Completing follow-up clears lead.next_call_at when no remaining pending follow-up exists', async () => {
      followupRepoMock.findOne.mockImplementation((options) => {
        if (options?.where?.id === 'followup-uuid-1') {
          return Promise.resolve({ ...mockFollowup });
        }
        if (options?.where?.status === FollowupStatus.PENDING) {
          return Promise.resolve(null);
        }
        return Promise.resolve({ ...mockFollowup, status: FollowupStatus.COMPLETED });
      });

      await service.update(mockTenantId, 'followup-uuid-1', {
        status: FollowupStatus.COMPLETED,
      });

      expect(leadRepoMock.update).toHaveBeenCalledWith(
        { id: 'lead-uuid-1', tenant_id: mockTenantId },
        { next_call_at: null },
      );
    });

    it('8. Nonexistent follow-up throws NotFoundException', async () => {
      await expect(service.update(mockTenantId, 'nonexistent-id', { remarks: 'Test' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
