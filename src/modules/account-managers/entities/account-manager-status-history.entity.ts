import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AccountManager } from './account-manager.entity';
import { User } from '../../users/entities/user.entity';

@Entity('account_manager_status_history')
export class AccountManagerStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'account_manager_id' })
  account_manager_id: string;

  @ManyToOne(() => AccountManager, (am) => am.status_history, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_manager_id' })
  account_manager: AccountManager;

  @Column({ type: 'varchar', length: 20, nullable: true, name: 'previous_status' })
  previous_status: string | null;

  @Column({ type: 'varchar', length: 20, name: 'new_status' })
  new_status: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'changed_by' })
  changed_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by' })
  changer?: User | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'changed_at' })
  changed_at: Date;
}
