import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';
import { columnNumericTransformer } from '../../common/transformers/numeric.transformer';

@Entity('expenses')
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  branchId: string;

  @Column()
  cashierId: string;

  @Column('decimal', { precision: 12, scale: 2, transformer: columnNumericTransformer })
  amount: number;

  @Column()
  reason: string;

  @Column({ nullable: true })
  note: string;

  // 'SHIFT_CASH' (chi tiền mặt từ két thu ngân trong ca) | 'PAYROLL' (chi lương) | 'INVENTORY_PURCHASE' (nhập hàng NCC - quỹ công ty, KHÔNG tính vào P&L hay két ca)
  @Column({ type: 'varchar', default: 'SHIFT_CASH' })
  category: string;

  // 'SHIFT_CASH' | 'COMPANY_FUND'
  @Column({ type: 'varchar', default: 'SHIFT_CASH' })
  fundingSource: string;

  // Khóa chống trùng (Idempotency Key), VD: "po-receipt-<receiptId>"
  @Column({ type: 'varchar', nullable: true, unique: true })
  idempotencyKey: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
