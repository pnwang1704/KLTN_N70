import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

export enum InventoryTransactionType {
  ORDER_DEDUCT = 'ORDER_DEDUCT',
  ORDER_RESTORE = 'ORDER_RESTORE',
  MANUAL_IMPORT = 'MANUAL_IMPORT',
  MANUAL_ADJUST = 'MANUAL_ADJUST',
  STOCKTAKE_ADJUST = 'STOCKTAKE_ADJUST',
  WASTAGE = 'WASTAGE',
  PO_RECEIPT = 'PO_RECEIPT',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_LOSS = 'TRANSFER_LOSS',
}

export enum InventoryReasonCode {
  EXPIRED = 'EXPIRED',
  DAMAGED = 'DAMAGED',
  BARISTA_ERROR = 'BARISTA_ERROR',
  SPOILED = 'SPOILED',
  TRANSFER_LOSS = 'TRANSFER_LOSS',
  OTHER = 'OTHER',
}

export enum InventoryReferenceType {
  ORDER = 'ORDER',
  PO_RECEIPT = 'PO_RECEIPT',
  STOCKTAKE = 'STOCKTAKE',
  TRANSFER = 'TRANSFER',
  WASTAGE = 'WASTAGE',
  MANUAL = 'MANUAL',
}

@Entity('inventory_transactions')
export class InventoryTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ default: '1' })
  branchId: string;

  @Column()
  itemId: string; // ingredientId

  @Column({ nullable: true })
  ingredientId: string;

  @Column({ nullable: true })
  itemName: string;

  @Column({ nullable: true })
  unit: string;

  @Column({ nullable: true })
  orderId: string;

  @Column({ type: 'varchar', nullable: true })
  orderCode: string;

  @Column('decimal', { precision: 10, scale: 2 })
  changeQuantity: number; // âm khi xuất bán (-), dương khi hoàn trả/nhập kho (+)

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  changeAmount: number;

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  balanceAfter: number;

  // Snapshot giá vốn tại thời điểm phát sinh & giá trị tuyệt đối (VNĐ)
  @Column('decimal', { precision: 12, scale: 2, default: 0 })
  unitCost: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalValue: number;

  @Column({
    type: 'varchar',
    default: InventoryTransactionType.MANUAL_IMPORT,
  })
  type: InventoryTransactionType;

  @Column({ type: 'varchar', nullable: true })
  reasonCode: InventoryReasonCode | string | null;

  @Column({ type: 'varchar', nullable: true })
  referenceType: InventoryReferenceType | string | null;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  referenceId: string | null;

  @Column({ type: 'text', nullable: true })
  note: string;

  @CreateDateColumn()
  createdAt: Date;
}
