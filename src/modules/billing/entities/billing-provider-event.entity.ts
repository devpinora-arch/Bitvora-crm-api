import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { ProviderEventStatus } from '../../../common/enums';

@Entity('billing_provider_events')
export class BillingProviderEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50, default: 'YOUPI_PG' })
  provider: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 150, unique: true })
  delivery_id: string;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  provider_payment_id: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  payment_attempt_id: string | null;

  @Column({ type: 'varchar', length: 50 })
  event_type: string; // e.g. 'SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED'

  @CreateDateColumn({ type: 'timestamptz' })
  received_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  processed_at: Date | null;

  @Column({
    type: 'varchar',
    length: 50,
    default: ProviderEventStatus.RECEIVED,
  })
  processing_status: ProviderEventStatus | string;

  @Column({ type: 'jsonb', nullable: true })
  sanitized_payload: Record<string, any> | null;
}
