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
import { User } from '../../users/entities/user.entity';
import { CommercialMasterStatus } from '../../../common/enums';
import { CommercialNiche } from './commercial-niche.entity';
import { CommercialCategoryStatusHistory } from './commercial-category-status-history.entity';
import { CommercialProviderMapping } from './commercial-provider-mapping.entity';

@Entity('commercial_categories')
export class CommercialCategory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Index()
  @Column({
    type: 'varchar',
    length: 20,
    default: CommercialMasterStatus.ACTIVE,
  })
  status: CommercialMasterStatus | string;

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

  @OneToMany(() => CommercialNiche, (niche) => niche.category)
  niches: CommercialNiche[];

  @OneToMany(() => CommercialCategoryStatusHistory, (history) => history.category)
  status_history: CommercialCategoryStatusHistory[];

  @OneToMany(() => CommercialProviderMapping, (mapping) => mapping.category)
  provider_mappings: CommercialProviderMapping[];

  // Non-persisted virtual field for counting child niches
  niches_count?: number;
}
