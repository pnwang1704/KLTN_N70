import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  columnNumericTransformer,
  nullableNumericTransformer,
} from '../../common/transformers/numeric.transformer';

export type VoucherDiscountType = 'PERCENT' | 'AMOUNT';

@Entity('vouchers')
export class Voucher {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: 'PERCENT' })
  discountType: VoucherDiscountType;

  @Column('decimal', { precision: 10, scale: 2, transformer: columnNumericTransformer })
  discountValue: number;

  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: nullableNumericTransformer,
  })
  maxDiscountAmount: number | null;

  @Column('decimal', {
    precision: 10,
    scale: 2,
    default: 0,
    transformer: columnNumericTransformer,
  })
  minOrderAmount: number;

  @Column({ type: 'int', nullable: true })
  maxUses: number | null;

  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  branchId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  customerId: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  customerPhone: string | null;

  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
