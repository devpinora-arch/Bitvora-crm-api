import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { LeadCallHistory } from '../leads/entities/lead-call-history.entity';
import { User } from '../users/entities/user.entity';
import { BusinessCategory } from '../categories/entities/business-category.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Lead,
      Client,
      LeadFollowup,
      LeadCallHistory,
      User,
      BusinessCategory,
      CommercialCategory,
      CommercialNiche,
    ]),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
