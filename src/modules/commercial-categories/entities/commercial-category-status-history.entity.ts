import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { CommercialCategory } from './commercial-category.entity';
import { User } from '../../users/entities/user.entity';

@Entity('commercial_category_status_history')
export class CommercialCategoryStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'category_id' })
  category_id: string;

  @ManyToOne(() => CommercialCategory, (cat) => cat.status_history, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'category_id' })
  category: CommercialCategory;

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
