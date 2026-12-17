import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
} from 'typeorm';
import { WastageItem } from './wastage-item.entity';
import { InventoryReasonCode } from './inventory-transaction.entity';

export enum WastageStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('wastage_records')
export class WastageRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', unique: true })
  code: string;

  @Column({ type: 'varchar' })
  branchId: string;

  @Column({ type: 'varchar', default: WastageStatus.PENDING })
  status: WastageStatus;

  @Column({ type: 'varchar', default: InventoryReasonCode.OTHER })
  reasonCode: InventoryReasonCode | string;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalValue: number;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'varchar', nullable: true })
  createdBy: string | null;

  @Column({ type: 'varchar', nullable: true })
  approvedBy: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => WastageItem, (item) => item.wastage, { cascade: true })
  items: WastageItem[];
}
