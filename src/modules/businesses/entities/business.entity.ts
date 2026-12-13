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
import { Exclude } from 'class-transformer';
import { BusinessCategory } from '../../categories/entities/business-category.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';

@Entity('businesses')
export class Business {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  tenant?: Tenant;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'google_place_id' })
  google_place_id: string | null;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'uuid', nullable: true, name: 'category_id' })
  category_id: string | null;

  @ManyToOne(() => BusinessCategory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'category_id' })
  category: BusinessCategory | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true, name: 'contact_person' })
  contact_person: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  designation: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'alt_phone' })
  alt_phone: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'whatsapp_number' })
  whatsapp_number: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'landline_number' })
  landline_number: string | null;

  @Column({ type: 'text', nullable: true, name: 'address_line1' })
  address_line1: string | null;

  @Column({ type: 'text', nullable: true, name: 'address_line2' })
  address_line2: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  area: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  district: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  state: string | null;

  @Column({ type: 'varchar', length: 100, default: 'India', nullable: true })
  country: string | null;

  @Index()
  @Column({ type: 'varchar', length: 6, nullable: true })
  pincode: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 7, nullable: true })
  latitude: number | null;

  @Column({ type: 'numeric', precision: 10, scale: 7, nullable: true })
  longitude: number | null;

  @Column({ type: 'numeric', precision: 3, scale: 2, nullable: true })
  rating: number | null;

  @Column({ type: 'integer', default: 0, name: 'review_count' })
  review_count: number;

  @Column({ type: 'text', nullable: true, name: 'website_url' })
  website_url: string | null;

  @Column({ type: 'text', nullable: true, name: 'google_maps_url' })
  google_maps_url: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'business_status' })
  business_status: string | null;

  @Column({ type: 'varchar', length: 50, default: 'GOOGLE_PLACES' })
  source: string;

  @Exclude({ toPlainOnly: true })
  @Column({ type: 'jsonb', nullable: true, name: 'raw_data' })
  raw_data: Record<string, any> | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;
}
