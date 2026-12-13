import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { Client } from './entities/client.entity';
import { ClientStatusHistory } from './entities/client-status-history.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { ClientStatus, AccountManagerStatus } from '../../common/enums';

describe('ClientsService', () => {
  let service: ClientsService;
  let clientRepoMock: any;
  let historyRepoMock: any;
  let dataSourceMock: any;
  let managerMock: any;

  let currentClient: any;
  let statusHistories: any[];

  beforeEach(async () => {
    currentClient = {
      id: 'client-uuid-1',
      client_number: 'CL-2026-0001',
      source_lead_id: 'lead-uuid-1',
      business_id: 'biz-uuid-1',
      contact_person: 'Dr. Ramesh Kumar',
      email: 'ramesh@dentalclinic.com',
      phone: '+91 9876543210',
      status: ClientStatus.OPEN,
      quoted_amount: 50000,
      final_amount: 45000,
      start_date: '2026-10-01',
      expected_completion_date: '2026-11-30',
      completed_date: null,
      status_history: [],
      business: { name: 'Dental Care' },
    };

    statusHistories = [];

    managerMock = {
      findOne: jest.fn().mockImplementation((entity, options) => {
        if (entity === Client) {
          if (options?.where?.id === currentClient.id) {
            return Promise.resolve({ ...currentClient });
          }
          return Promise.resolve(null);
        }
        if (entity === AccountManager) {
          return Promise.resolve({
            id: options?.where?.id || 'am-uuid-1',
            name: 'Rohan Sharma',
            status: AccountManagerStatus.ACTIVE,
          });
        }
        return Promise.resolve(null);
      }),
      save: jest.fn().mockImplementation((entity, data) => {
        const item = data || entity;
        if (entity === Client || item.client_number) {
          Object.assign(currentClient, item);
          return Promise.resolve({ ...currentClient });
        }
        if (entity === ClientStatusHistory || item.to_status) {
          statusHistories.push(item);
          return Promise.resolve(item);
        }
        return Promise.resolve(item);
      }),
      create: jest.fn().mockImplementation((entity, data) => ({
        id: `mock-${entity.name || 'id'}-${Date.now()}`,
        ...data,
      })),
    };

    clientRepoMock = {
      findOne: jest.fn().mockImplementation((options) => {
        if (options?.where?.id === currentClient.id) {
          return Promise.resolve({
            ...currentClient,
            status_history: [...statusHistories],
          });
        }
        if (options?.where?.source_lead_id === 'existing-lead-id') {
          return Promise.resolve({ ...currentClient });
        }
        return Promise.resolve(null);
      }),
      count: jest.fn().mockResolvedValue(1),
      createQueryBuilder: jest.fn().mockReturnValue({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[currentClient], 1]),
      }),
    };

    historyRepoMock = {
      find: jest.fn().mockResolvedValue([]),
    };

    dataSourceMock = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(managerMock)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsService,
        { provide: getRepositoryToken(Client), useValue: clientRepoMock },
        { provide: getRepositoryToken(ClientStatusHistory), useValue: historyRepoMock },
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    service = module.get<ClientsService>(ClientsService);
  });

  describe('findAll', () => {
    it('should query clients and apply multi-status filtering', async () => {
      const result = await service.findAll('mock-tenant-id', {
        status: 'CANCELLED_BY_CLIENT,CANCELLED_BY_BTS',
        page: 1,
        limit: 20,
      });

      expect(result.items).toBeDefined();
      expect(result.total).toBe(1);
      expect(clientRepoMock.createQueryBuilder).toHaveBeenCalledWith('client');
    });
  });

  describe('update status transitions', () => {
    it('should transition status from OPEN to COMPLETED and set completed_date', async () => {
      await service.update('mock-tenant-id', 'client-uuid-1', 'user-uuid-1', {
        status: ClientStatus.COMPLETED,
        statusReason: 'Client sign-off achieved and verified.',
      });

      expect(currentClient.status).toBe(ClientStatus.COMPLETED);
      expect(currentClient.completed_date).toBeDefined();
      expect(statusHistories.length).toBe(1);
      expect(statusHistories[0].from_status).toBe(ClientStatus.OPEN);
      expect(statusHistories[0].to_status).toBe(ClientStatus.COMPLETED);
      expect(statusHistories[0].reason).toBe('Client sign-off achieved and verified.');
      expect(statusHistories[0].changed_by).toBe('user-uuid-1');
    });

    it('should transition status from OPEN to CANCELLED_BY_CLIENT with reason', async () => {
      await service.update('mock-tenant-id', 'client-uuid-1', 'user-uuid-1', {
        status: ClientStatus.CANCELLED_BY_CLIENT,
        statusReason: 'Budget Reallocation',
      });

      expect(currentClient.status).toBe(ClientStatus.CANCELLED_BY_CLIENT);
      expect(statusHistories.length).toBe(1);
      expect(statusHistories[0].from_status).toBe(ClientStatus.OPEN);
      expect(statusHistories[0].to_status).toBe(ClientStatus.CANCELLED_BY_CLIENT);
      expect(statusHistories[0].reason).toBe('Budget Reallocation');
    });

    it('should transition status from OPEN to CANCELLED_BY_BTS with reason', async () => {
      await service.update('mock-tenant-id', 'client-uuid-1', 'user-uuid-1', {
        status: ClientStatus.CANCELLED_BY_BTS,
        statusReason: 'Non-Responsive Client (30+ Days)',
      });

      expect(currentClient.status).toBe(ClientStatus.CANCELLED_BY_BTS);
      expect(statusHistories.length).toBe(1);
      expect(statusHistories[0].from_status).toBe(ClientStatus.OPEN);
      expect(statusHistories[0].to_status).toBe(ClientStatus.CANCELLED_BY_BTS);
      expect(statusHistories[0].reason).toBe('Non-Responsive Client (30+ Days)');
    });

    it('should not duplicate history if status did not change', async () => {
      await service.update('mock-tenant-id', 'client-uuid-1', 'user-uuid-1', {
        status: ClientStatus.OPEN,
        contactPerson: 'Updated Name',
      });

      expect(currentClient.contact_person).toBe('Updated Name');
      expect(statusHistories.length).toBe(0);
    });

    it('should throw NotFoundException if client does not exist', async () => {
      await expect(
        service.update('mock-tenant-id', 'non-existent-client', 'user-uuid-1', {
          status: ClientStatus.COMPLETED,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
