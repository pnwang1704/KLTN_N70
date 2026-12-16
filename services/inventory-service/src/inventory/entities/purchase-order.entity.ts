import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PurchaseOrderItem } from './purchase-order-item.entity';
import { PoReceipt } from './po-receipt.entity';

export enum PurchaseOrderStatus {
  DRAFT = 'DRAFT',
  ORDERED = 'ORDERED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum PurchaseOrderSource {
  MANUAL = 'MANUAL',
  AI_FORECAST = 'AI_FORECAST',
}

@Entity('purchase_orders')
export class PurchaseOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  code: string;

  @Column()
  branchId: string;

  @Column({ type: 'uuid', nullable: true })
  supplierId: string | null;

  @Column({ type: 'varchar', nullable: true })
  supplierName: string | null;

  @Column({ type: 'varchar', default: PurchaseOrderStatus.DRAFT })
  status: PurchaseOrderStatus | string;

  @Column({ type: 'varchar', default: PurchaseOrderSource.MANUAL })
  source: PurchaseOrderSource | string;

  @Column({ type: 'timestamp', nullable: true })
  expectedDate: Date | null;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalExpectedAmount: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalReceivedAmount: number;

  @Column({ type: 'boolean', default: true })
  createExpense: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', nullable: true })
  createdBy: string | null;

  @Column({ type: 'varchar', nullable: true })
  approvedBy: string | null;

  @OneToMany(() => PurchaseOrderItem, (item) => item.purchaseOrder, { cascade: true })
  items: PurchaseOrderItem[];

  @OneToMany(() => PoReceipt, (receipt) => receipt.purchaseOrder)
  receipts: PoReceipt[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
