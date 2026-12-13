import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { LeadCallOutcome } from '../../../common/enums';
import { Lead } from './lead.entity';
import { User } from '../../users/entities/user.entity';

@Entity('lead_call_history')
export class LeadCallHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'lead_id' })
  lead_id: string;

  @ManyToOne(() => Lead, (lead) => lead.call_history, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lead_id' })
  lead: Lead;

  @Column({ type: 'varchar', length: 50 })
  outcome: LeadCallOutcome | string;

  @Column({ type: 'integer', name: 'attempt_number' })
  attempt_number: number;

  @Column({ type: 'text', nullable: true })
  remarks: string | null;

  @Column({ type: 'uuid', name: 'called_by' })
  called_by: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'called_by' })
  caller: User;

  @Column({ type: 'timestamptz', name: 'called_at' })
  called_at: Date;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;
}
