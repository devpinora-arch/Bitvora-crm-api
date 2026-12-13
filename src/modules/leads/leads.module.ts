import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LeadsService } from './leads.service';
import { LeadWorkflowService } from './lead-workflow.service';
import { LeadsController } from './leads.controller';
import { Lead } from './entities/lead.entity';
import { LeadStatusHistory } from './entities/lead-status-history.entity';
import { LeadNote } from './entities/lead-note.entity';
import { LeadCallHistory } from './entities/lead-call-history.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { Client } from '../clients/entities/client.entity';
import { ClientStatusHistory } from '../clients/entities/client-status-history.entity';
import { Business } from '../businesses/entities/business.entity';

import { BusinessCategory } from '../categories/entities/business-category.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';
import { LeadAssignmentHistory } from './entities/lead-assignment-history.entity';
import { LeadActivityHistory } from './entities/lead-activity-history.entity';
import { LeadCreationService } from './services/lead-creation.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Lead,
      LeadStatusHistory,
      LeadNote,
      LeadCallHistory,
      LeadFollowup,
      LeadAssignmentHistory,
      LeadActivityHistory,
      Client,
      ClientStatusHistory,
      Business,
      BusinessCategory,
      CommercialCategory,
      CommercialNiche,
    ]),
  ],
  controllers: [LeadsController],
  providers: [LeadsService, LeadWorkflowService, LeadCreationService],
  exports: [LeadsService, LeadWorkflowService, LeadCreationService, TypeOrmModule],
})
export class LeadsModule {}
