import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Lead } from './lead.entity';
import { User } from '../../users/entities/user.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('lead_assignment_history')
export class LeadAssignmentHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Index()
  @Column({ type: 'uuid', name: 'lead_id' })
  lead_id: string;

  @ManyToOne(() => Lead, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lead_id' })
  lead: Lead;

  @Column({ type: 'uuid', nullable: true, name: 'previous_assigned_to' })
  previous_assigned_to: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'previous_assigned_to' })
  previous_assignee: User | null;

  @Index()
  @Column({ type: 'uuid', name: 'new_assigned_to' })
  new_assigned_to: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'new_assigned_to' })
  new_assignee: User;

  @Column({ type: 'uuid', name: 'assigned_by' })
  assigned_by: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assigned_by' })
  assigner: User;

  @Column({ type: 'varchar', length: 50, default: 'ADMIN_ASSIGN', name: 'assignment_type' })
  assignment_type: 'SELF_CLAIM' | 'ADMIN_ASSIGN';

  @Index()
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;
}
