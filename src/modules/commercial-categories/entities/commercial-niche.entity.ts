import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { CommercialMasterStatus } from '../../../common/enums';
import { CommercialCategory } from './commercial-category.entity';
import { CommercialNicheStatusHistory } from './commercial-niche-status-history.entity';
import { CommercialProviderMapping } from './commercial-provider-mapping.entity';

@Entity('commercial_niches')
export class CommercialNiche {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'category_id' })
  category_id: string;

  @ManyToOne(() => CommercialCategory, (cat) => cat.niches, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: CommercialCategory;

  @Column({ type: 'varchar', length: 150 })
  name: string;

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

  @OneToMany(() => CommercialNicheStatusHistory, (history) => history.niche)
  status_history: CommercialNicheStatusHistory[];

  @OneToMany(() => CommercialProviderMapping, (mapping) => mapping.niche)
  provider_mappings: CommercialProviderMapping[];
}
