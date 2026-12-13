import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Search } from './search.entity';

@Entity('search_pincodes')
@Index(['search_id', 'pincode'], { unique: true })
export class SearchPincode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'search_id' })
  search_id: string;

  @Column({ type: 'varchar', length: 6 })
  pincode: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  created_at: Date;

  @ManyToOne(() => Search, (search) => search.pincodes, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'search_id' })
  search: Search;
}
