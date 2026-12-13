import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { InvoiceStatus } from '../../../common/enums';
import { BillingInvoiceItem } from './billing-invoice-item.entity';

@Entity('billing_invoices')
export class BillingInvoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true })
  invoice_number: string;

  @Index()
  @Column({ type: 'uuid' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Column({ type: 'uuid', nullable: true })
  subscription_id: string | null;

  @Column({ type: 'timestamptz' })
  billing_period_start: Date;

  @Column({ type: 'timestamptz' })
  billing_period_end: Date;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  subtotal: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  tax_amount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  late_penalty: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  total_amount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  paid_amount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0.0 })
  balance_due: number;

  @Column({ type: 'timestamptz' })
  due_date: Date;

  @Column({
    type: 'varchar',
    length: 50,
    default: InvoiceStatus.ISSUED,
  })
  status: InvoiceStatus | string;

  @Column({ type: 'boolean', default: false })
  is_overdue: boolean;

  @Column({ type: 'boolean', default: false })
  penalty_applied: boolean;

  @Column({ type: 'boolean', default: false })
  is_test: boolean;

  @Column({ type: 'varchar', length: 20, default: 'PRODUCTION' })
  environment: string;

  @OneToMany(() => BillingInvoiceItem, (item) => item.invoice, { cascade: true })
  items: BillingInvoiceItem[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
