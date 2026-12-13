import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AccountManagerStatus } from '../../../common/enums';
import { User } from '../../users/entities/user.entity';
import { AccountManagerStatusHistory } from './account-manager-status-history.entity';
import { Client } from '../../clients/entities/client.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('account_managers')
export class AccountManager {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Index()
  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 10, name: 'mobile_number' })
  mobile_number: string;

  @Column({ type: 'date', name: 'joining_date' })
  joining_date: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 20,
    default: AccountManagerStatus.ACTIVE,
  })
  status: AccountManagerStatus | string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'inactive_reason' })
  inactive_reason: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;

  @Column({ type: 'uuid', nullable: true, name: 'created_by' })
  created_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator?: User | null;

  @Column({ type: 'uuid', nullable: true, name: 'updated_by' })
  updated_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by' })
  updater?: User | null;

  @OneToMany(() => AccountManagerStatusHistory, (history) => history.account_manager)
  status_history: AccountManagerStatusHistory[];

  @OneToMany(() => Client, (client) => client.account_manager)
  clients: Client[];

  // Non-persisted virtual field for counts
  assigned_clients_count?: number;
}
