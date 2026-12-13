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
import { BillingInvoice } from './billing-invoice.entity';
import { User } from '../../users/entities/user.entity';
import { PaymentMethod, PaymentStatus } from '../../../common/enums';

@Entity('billing_payments')
export class BillingPayment {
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

  @Column({
    type: 'varchar',
    length: 50,
    default: PaymentMethod.MANUAL_UPI,
  })
  payment_method: PaymentMethod | string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 10, default: 'INR' })
  currency: string;

  @Index()
  @Column({ type: 'varchar', length: 100 })
  reference_number: string; // UTR or Bank Reference Number

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  payment_date: Date;

  @Column({
    type: 'varchar',
    length: 50,
    default: PaymentStatus.PENDING_RECONCILIATION,
  })
  status: PaymentStatus | string;

  @Column({ type: 'uuid', nullable: true })
  verified_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'verified_by' })
  verifier: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  verified_at: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  rejection_reason: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'uuid', nullable: true })
  receipt_id: string | null;

  @Column({ type: 'varchar', length: 20, default: 'PRODUCTION' })
  payment_environment: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  receiving_vpa_reference: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  submitted_amount: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  verified_amount: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  payment_proof_reference: string | null;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  submitted_at: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
