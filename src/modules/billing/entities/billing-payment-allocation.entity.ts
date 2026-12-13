import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { BillingPayment } from './billing-payment.entity';
import { BillingInvoice } from './billing-invoice.entity';

@Entity('billing_payment_allocations')
export class BillingPaymentAllocation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  payment_id: string;

  @ManyToOne(() => BillingPayment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'payment_id' })
  payment: BillingPayment;

  @Index()
  @Column({ type: 'uuid' })
  invoice_id: string;

  @ManyToOne(() => BillingInvoice, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invoice_id' })
  invoice: BillingInvoice;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
