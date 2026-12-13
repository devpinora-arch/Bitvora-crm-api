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
import { Exclude } from 'class-transformer';
import { UserRole } from '../../roles/entities/user-role.entity';
import { AuthSession } from '../../auth/entities/auth-session.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { UserPermission } from '../../permissions/entities/user-permission.entity';
import { UserStatusHistory } from './user-status-history.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'tenant_id' })
  tenant_id: string | null;

  @ManyToOne(() => Tenant, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Exclude()
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'password_hash' })
  password_hash: string | null;

  @Column({ type: 'varchar', length: 100, name: 'first_name' })
  first_name: string;

  @Column({ type: 'varchar', length: 100, nullable: true, name: 'last_name' })
  last_name: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'boolean', default: true, name: 'is_active' })
  is_active: boolean;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_login_at' })
  last_login_at: Date | null;

  @Column({ type: 'boolean', default: true, name: 'is_email_verified' })
  is_email_verified: boolean;

  @Exclude()
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'email_verification_token_hash' })
  email_verification_token_hash: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'email_verification_expires_at' })
  email_verification_expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'email_verification_sent_at' })
  email_verification_sent_at: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'unverified_new_email' })
  unverified_new_email: string | null;

  @Exclude()
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'invitation_token_hash' })
  invitation_token_hash: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'invitation_expires_at' })
  invitation_expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'invitation_sent_at' })
  invitation_sent_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'activated_at' })
  activated_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'deactivated_at' })
  deactivated_at: Date | null;

  @Column({ type: 'text', nullable: true, name: 'deactivation_reason' })
  deactivation_reason: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'deactivated_by' })
  deactivated_by: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;

  @OneToMany(() => UserRole, (userRole) => userRole.user)
  user_roles: UserRole[];

  @OneToMany(() => AuthSession, (session) => session.user)
  sessions: AuthSession[];

  @OneToMany(() => UserPermission, (userPerm) => userPerm.user)
  permissions: UserPermission[];

  @OneToMany(() => UserStatusHistory, (history) => history.user)
  status_history: UserStatusHistory[];
}
