import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { BillingInvoice } from './billing-invoice.entity';
import { PaymentAttemptStatus } from '../../../common/enums';

@Entity('billing_payment_attempts')
export class BillingPaymentAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Index()
  @Column({ type: 'uuid' })
  invoice_id: string;

  @ManyToOne(() => BillingInvoice, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invoice_id' })
  invoice: BillingInvoice;

  @Column({ type: 'varchar', length: 50, default: 'YOUPI_PG' })
  provider: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  provider_order_id: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  provider_session_id: string | null;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  provider_payment_id: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 10, default: 'INR' })
  currency: string;

  @Column({
    type: 'varchar',
    length: 50,
    default: PaymentAttemptStatus.CREATED,
  })
  status: PaymentAttemptStatus | string;

  @Column({ type: 'text', nullable: true })
  checkout_url: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completed_at: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
