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

export enum EmailLogStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  ACCEPTED = 'ACCEPTED',
  FAILED = 'FAILED',
}

@Entity('billing_email_logs')
export class BillingEmailLog {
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

  @Column({ type: 'varchar', length: 255 })
  recipient_email: string;

  @Column({ type: 'varchar', length: 255 })
  sender_email: string;

  @Column({ type: 'varchar', length: 50, default: 'INVOICE' })
  email_type: string;

  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  provider_message_id: string | null;

  @Index()
  @Column({
    type: 'varchar',
    length: 50,
    default: EmailLogStatus.QUEUED,
  })
  status: EmailLogStatus | string;

  @Column({ type: 'int', default: 1 })
  attempt_count: number;

  @Column({ type: 'uuid', nullable: true })
  requested_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requested_by' })
  requester: User | null;

  @Index()
  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  requested_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  accepted_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  failed_at: Date | null;

  @Column({ type: 'text', nullable: true })
  failure_reason: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
