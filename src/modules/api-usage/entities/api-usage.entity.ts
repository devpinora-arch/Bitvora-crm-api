import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Search } from '../../searches/entities/search.entity';

@Entity('api_usage')
export class ApiUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true, name: 'user_id' })
  user_id: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  @Column({ type: 'uuid', nullable: true, name: 'search_id' })
  search_id: string | null;

  @ManyToOne(() => Search, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'search_id' })
  search: Search | null;

  @Column({ type: 'varchar', length: 100 })
  provider: string;

  @Column({ type: 'varchar', length: 100 })
  operation: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'place_id' })
  place_id: string | null;

  @Column({ type: 'integer', default: 1, name: 'request_count' })
  request_count: number;

  @Column({ type: 'numeric', precision: 10, scale: 4, nullable: true, name: 'estimated_cost' })
  estimated_cost: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  status: string | null;

  @Index()
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;
}
