import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';
import { Client } from './entities/client.entity';
import { ClientStatusHistory } from './entities/client-status-history.entity';
import { ClientAssignmentHistory } from './entities/client-assignment-history.entity';
import { ClientLifecycleHistory } from './entities/client-lifecycle-history.entity';
import { Lead } from '../leads/entities/lead.entity';
import { Business } from '../businesses/entities/business.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Client,
      ClientStatusHistory,
      ClientAssignmentHistory,
      ClientLifecycleHistory,
      Lead,
      Business,
    ]),
  ],
  controllers: [ClientsController],
  providers: [ClientsService],
  exports: [ClientsService, TypeOrmModule],
})
export class ClientsModule {}
