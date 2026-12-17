import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { StockTransfer } from './stock-transfer.entity';

@Entity('stock_transfer_items')
export class StockTransferItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  transferId: string;

  @ManyToOne(() => StockTransfer, (t) => t.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transferId' })
  transfer: StockTransfer;

  @Column()
  ingredientId: string;

  @Column({ type: 'varchar', nullable: true })
  ingredientName: string | null;

  @Column({ type: 'varchar', nullable: true })
  unit: string | null;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  requestedQty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  shippedQty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  receivedQty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  lossQty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  unitCostSnapshot: number;
}
