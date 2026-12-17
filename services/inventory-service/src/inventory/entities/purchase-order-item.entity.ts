import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PurchaseOrder } from './purchase-order.entity';

@Entity('purchase_order_items')
export class PurchaseOrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  poId: string;

  @ManyToOne(() => PurchaseOrder, (po) => po.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'poId' })
  purchaseOrder: PurchaseOrder;

  @Column()
  ingredientId: string;

  @Column({ type: 'varchar', nullable: true })
  ingredientName: string | null;

  @Column({ type: 'varchar', nullable: true })
  baseUnit: string | null;

  @Column({ type: 'varchar', nullable: true })
  purchaseUnit: string | null;

  @Column('decimal', { precision: 12, scale: 4, default: 1 })
  conversionFactor: number;

  @Column('decimal', { precision: 12, scale: 4, default: 0 })
  orderedPackQty: number;

  @Column('decimal', { precision: 12, scale: 4, default: 0 })
  receivedPackQty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  expectedPackPrice: number;

  @Column('decimal', { precision: 12, scale: 2, nullable: true })
  lastActualPackPrice: number | null;
}
