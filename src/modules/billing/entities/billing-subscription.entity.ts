import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { SubscriptionStatus } from '../../../common/enums';

@Entity('billing_subscriptions')
export class BillingSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Column({ type: 'varchar', length: 50, default: 'PRO_MONTHLY' })
  plan_code: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 660.0 })
  base_amount: number;

  @Column({ type: 'numeric', precision: 5, scale: 2, default: 18.0 })
  tax_percentage: number;

  @Column({
    type: 'varchar',
    length: 50,
    default: SubscriptionStatus.TRIALING,
  })
  status: SubscriptionStatus | string;

  @Column({ type: 'timestamptz', nullable: true })
  trial_starts_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  trial_ends_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  current_period_start: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  current_period_end: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  billing_start_date: Date | null;

  @Column({ type: 'boolean', default: false })
  is_grandfathered: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
