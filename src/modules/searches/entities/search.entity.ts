import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { BusinessCategory } from '../../categories/entities/business-category.entity';
import { SearchPincode } from './search-pincode.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('searches')
export class Search {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Column({ type: 'uuid', name: 'created_by' })
  created_by: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'uuid', nullable: true, name: 'category_id' })
  category_id: string | null;

  @ManyToOne(() => BusinessCategory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'category_id' })
  category: BusinessCategory | null;

  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, name: 'radius_km' })
  radius_km: number | null;

  @Column({ type: 'numeric', precision: 3, scale: 2, nullable: true, name: 'minimum_rating' })
  minimum_rating: number | null;

  @Column({ type: 'integer', nullable: true, name: 'minimum_reviews' })
  minimum_reviews: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'website_filter' })
  website_filter: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'phone_filter' })
  phone_filter: string | null;

  @Column({ type: 'integer', nullable: true, name: 'max_results' })
  max_results: number | null;

  @Column({ type: 'varchar', length: 50, default: 'PENDING' })
  status: string;

  @Column({ type: 'integer', default: 0, name: 'result_count' })
  result_count: number;

  @Column({ type: 'integer', default: 0, name: 'qualified_count' })
  qualified_count: number;

  @Index()
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @Column({ type: 'timestamptz', nullable: true, name: 'completed_at' })
  completed_at: Date | null;

  @OneToMany(() => SearchPincode, (pincode) => pincode.search, { cascade: true })
  pincodes: SearchPincode[];
}
