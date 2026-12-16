import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { WastageRecord } from './wastage-record.entity';

@Entity('wastage_items')
export class WastageItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  wastageId: string;

  @ManyToOne(() => WastageRecord, (record) => record.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'wastageId' })
  wastage: WastageRecord;

  @Column({ type: 'varchar' })
  ingredientId: string;

  @Column({ type: 'varchar', nullable: true })
  ingredientName: string | null;

  @Column({ type: 'varchar', nullable: true })
  unit: string | null;

  @Column('decimal', { precision: 12, scale: 2 })
  quantity: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  unitCostSnapshot: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalValue: number;
}
