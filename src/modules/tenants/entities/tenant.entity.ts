import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { TenantStatus } from '../../../common/enums';
import { VendorStatusHistory } from './vendor-status-history.entity';
import { User } from '../../users/entities/user.entity';

@Entity('tenants')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true, nullable: true, name: 'vendor_code' })
  vendor_code: string | null;

  @Column({ type: 'varchar', length: 255, name: 'business_name' })
  business_name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, unique: true, name: 'business_email' })
  business_email: string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'business_phone' })
  business_phone: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  state: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  pincode: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    default: TenantStatus.PENDING_SETUP,
  })
  status: TenantStatus | string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'deactivation_reason' })
  deactivation_reason: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'deactivated_at' })
  deactivated_at: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'deactivated_by' })
  deactivated_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'deactivated_by' })
  deactivator: User | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'activated_at' })
  activated_at: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by' })
  created_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;

  @OneToMany(() => VendorStatusHistory, (history) => history.tenant)
  status_history: VendorStatusHistory[];
}
