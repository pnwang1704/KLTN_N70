import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { StocktakeSession } from './stocktake-session.entity';

@Entity('stocktake_items')
@Unique(['sessionId', 'ingredientId'])
export class StocktakeItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sessionId: string;

  @ManyToOne(() => StocktakeSession, (session) => session.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: StocktakeSession;

  @Column({ type: 'varchar' })
  ingredientId: string;

  @Column({ type: 'varchar', nullable: true })
  ingredientName: string | null;

  @Column({ type: 'varchar', nullable: true })
  unit: string | null;

  // Chụp tồn lý thuyết tại đúng thời điểm nhân viên đếm (countedAt)
  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  systemQtyAtCount: number;

  @Column('decimal', { precision: 12, scale: 2, nullable: true })
  actualQty: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  countedAt: Date | null;

  // Tổng quantityChange phát sinh trong khoảng (countedAt, approvedAt]
  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  deltaAfterCount: number;

  // varianceQty = actualQty - systemQtyAtCount
  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  varianceQty: number;

  @Column('decimal', { precision: 8, scale: 2, default: 0 })
  variancePercent: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  unitCostSnapshot: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  varianceValue: number;

  @Column({ type: 'boolean', default: false })
  isOverThreshold: boolean;

  @Column({ type: 'text', nullable: true })
  note: string | null;
}
