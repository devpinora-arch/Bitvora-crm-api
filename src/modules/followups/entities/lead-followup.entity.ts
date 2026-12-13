import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { FollowupStatus } from '../../../common/enums';
import { Lead } from '../../leads/entities/lead.entity';
import { User } from '../../users/entities/user.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('lead_followups')
@Index('IDX_lead_followups_lead_id_pending', ['lead_id'], {
  unique: true,
  where: "status = 'PENDING'",
})
export class LeadFollowup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Column({ type: 'uuid', name: 'lead_id' })
  lead_id: string;

  @ManyToOne(() => Lead, (lead) => lead.followups, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lead_id' })
  lead: Lead;

  @Column({ type: 'varchar', length: 255 })
  reason: string;

  @Index()
  @Column({ type: 'timestamptz', name: 'scheduled_at' })
  scheduled_at: Date;

  @Index()
  @Column({ type: 'varchar', length: 50, default: FollowupStatus.PENDING })
  status: FollowupStatus | string;

  @Column({ type: 'integer', default: 1, name: 'attempt_number' })
  attempt_number: number;

  @Column({ type: 'text', nullable: true })
  remarks: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'assigned_to' })
  assigned_to: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignee: User | null;

  @Column({ type: 'uuid', name: 'created_by' })
  created_by: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'timestamptz', nullable: true, name: 'completed_at' })
  completed_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;
}
