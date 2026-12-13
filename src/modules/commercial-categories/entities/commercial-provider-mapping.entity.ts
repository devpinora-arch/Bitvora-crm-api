import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { CommercialCategory } from './commercial-category.entity';
import { CommercialNiche } from './commercial-niche.entity';

@Entity('commercial_provider_mappings')
export class CommercialProviderMapping {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'category_id' })
  category_id: string | null;

  @ManyToOne(() => CommercialCategory, (cat) => cat.provider_mappings, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'category_id' })
  category: CommercialCategory | null;

  @Index()
  @Column({ type: 'uuid', nullable: true, name: 'niche_id' })
  niche_id: string | null;

  @ManyToOne(() => CommercialNiche, (niche) => niche.provider_mappings, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'niche_id' })
  niche: CommercialNiche | null;

  @Column({ type: 'varchar', length: 50, default: 'GOOGLE_PLACES', name: 'provider_name' })
  provider_name: string;

  @Column({ type: 'varchar', length: 100, name: 'provider_type_id' })
  provider_type_id: string;

  @Column({ type: 'jsonb', default: () => "'[]'", name: 'search_keywords' })
  search_keywords: string[];

  @Column({ type: 'varchar', length: 20, default: 'ACTIVE', name: 'mapping_status' })
  mapping_status: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;
}
