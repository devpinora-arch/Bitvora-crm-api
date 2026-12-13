import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { ClientStatus } from '../../../common/enums';
import { Lead } from '../../leads/entities/lead.entity';
import { Business } from '../../businesses/entities/business.entity';
import { User } from '../../users/entities/user.entity';
import { AccountManager } from '../../account-managers/entities/account-manager.entity';
import { CommercialCategory } from '../../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../../commercial-categories/entities/commercial-niche.entity';
import { ClientStatusHistory } from './client-status-history.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('clients')
export class Client {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true, name: 'client_number' })
  client_number: string;

  @Index({ unique: true })
  @Column({ type: 'uuid', unique: true, name: 'source_lead_id' })
  source_lead_id: string;

  @OneToOne(() => Lead, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'source_lead_id' })
  source_lead: Lead;

  @Column({ type: 'uuid', name: 'business_id' })
  business_id: string;

  @ManyToOne(() => Business, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'business_id' })
  business: Business;

  @Column({ type: 'varchar', length: 150, nullable: true, name: 'contact_person' })
  contact_person: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'interested_service' })
  interested_service: string | null;

  @Column({ type: 'text', nullable: true })
  requirement: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, name: 'quoted_amount' })
  quoted_amount: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, name: 'final_amount' })
  final_amount: number | null;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'assigned_to' })
  assigned_to: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignee: User | null;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'account_manager_id' })
  account_manager_id: string | null;

  @ManyToOne(() => AccountManager, (am) => am.clients, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'account_manager_id' })
  account_manager: AccountManager | null;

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
  @Column({ type: 'varchar', length: 50, default: ClientStatus.OPEN })
  status: ClientStatus | string;

  @Column({ type: 'date', nullable: true, name: 'start_date' })
  start_date: string | null;

  @Column({ type: 'date', nullable: true, name: 'expected_completion_date' })
  expected_completion_date: string | null;

  @Column({ type: 'date', nullable: true, name: 'completed_date' })
  completed_date: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'converted_by' })
  converted_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'converted_by' })
  converter: User | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'converted_at' })
  converted_at: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'completed_by' })
  completed_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'completed_by' })
  completer: User | null;

  @Column({ type: 'uuid', nullable: true, name: 'cancelled_by' })
  cancelled_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cancelled_by' })
  canceller: User | null;

  @Column({ type: 'text', nullable: true, name: 'cancellation_reason' })
  cancellation_reason: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;

  @OneToMany(() => ClientStatusHistory, (history) => history.client)
  status_history: ClientStatusHistory[];
}
