import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FollowupsService } from './followups.service';
import { FollowupsController } from './followups.controller';
import { LeadFollowup } from './entities/lead-followup.entity';
import { Lead } from '../leads/entities/lead.entity';

@Module({
  imports: [TypeOrmModule.forFeature([LeadFollowup, Lead])],
  controllers: [FollowupsController],
  providers: [FollowupsService],
  exports: [FollowupsService, TypeOrmModule],
})
export class FollowupsModule {}
