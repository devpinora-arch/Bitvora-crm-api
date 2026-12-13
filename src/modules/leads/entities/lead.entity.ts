import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { LeadStatus, LeadPriority, LeadSource } from '../../../common/enums';
import { Business } from '../../businesses/entities/business.entity';
import { User } from '../../users/entities/user.entity';
import { Search } from '../../searches/entities/search.entity';
import { CommercialCategory } from '../../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../../commercial-categories/entities/commercial-niche.entity';
import { LeadStatusHistory } from './lead-status-history.entity';
import { LeadNote } from './lead-note.entity';
import { LeadCallHistory } from './lead-call-history.entity';
import { LeadFollowup } from '../../followups/entities/lead-followup.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('leads')
export class Lead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true, name: 'lead_number' })
  lead_number: string;

  @Index()
  @Column({ type: 'uuid', name: 'business_id' })
  business_id: string;

  @ManyToOne(() => Business, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'business_id' })
  business: Business;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'commercial_category_id' })
  commercial_category_id: string | null;

  @ManyToOne(() => CommercialCategory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'commercial_category_id' })
  commercial_category: CommercialCategory | null;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'commercial_niche_id' })
  commercial_niche_id: string | null;

  @ManyToOne(() => CommercialNiche, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'commercial_niche_id' })
  commercial_niche: CommercialNiche | null;

  @Index()
  @Column({ type: 'varchar', length: 50, default: LeadStatus.NEW })
  status: LeadStatus | string;

  @Column({ type: 'integer', default: 0 })
  score: number;

  @Column({ type: 'varchar', length: 20, default: LeadPriority.LOW })
  priority: LeadPriority | string;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'assigned_to' })
  assigned_to: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignee: User | null;

  @Column({ type: 'uuid', nullable: true, name: 'originally_assigned_to' })
  originally_assigned_to: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'claimed_by' })
  claimed_by: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'assigned_by' })
  assigned_by: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'assigned_at' })
  assigned_at: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'source_search_id' })
  source_search_id: string | null;

  @ManyToOne(() => Search, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'source_search_id' })
  source_search: Search | null;

  @Index()
  @Column({ type: 'varchar', length: 50, default: LeadSource.LEAD_FINDER })
  source: LeadSource | string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'external_provider' })
  external_provider: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'external_place_id' })
  external_place_id: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'external_reference' })
  external_reference: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'discovered_at' })
  discovered_at: Date | null;

  @Column({ type: 'jsonb', nullable: true, name: 'source_metadata' })
  source_metadata: Record<string, any> | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_contact_at' })
  last_contact_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'next_call_at' })
  next_call_at: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by' })
  created_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @Index()
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;

  @OneToMany(() => LeadStatusHistory, (history) => history.lead)
  status_history: LeadStatusHistory[];

  @OneToMany(() => LeadNote, (note) => note.lead)
  notes: LeadNote[];

  @OneToMany(() => LeadCallHistory, (call) => call.lead)
  call_history: LeadCallHistory[];

  @OneToMany(() => LeadFollowup, (followup) => followup.lead)
  followups: LeadFollowup[];
}
