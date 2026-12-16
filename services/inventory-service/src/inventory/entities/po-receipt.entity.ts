import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { PurchaseOrder } from './purchase-order.entity';

@Entity('po_receipts')
export class PoReceipt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  receiptCode: string;

  @Column({ type: 'uuid' })
  poId: string;

  @ManyToOne(() => PurchaseOrder, (po) => po.receipts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'poId' })
  purchaseOrder: PurchaseOrder;

  @Column({ type: 'varchar', nullable: true })
  receivedBy: string | null;

  @CreateDateColumn()
  receivedAt: Date;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalReceiptAmount: number;

  @Column({ type: 'boolean', default: false })
  expenseSynced: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;
}
