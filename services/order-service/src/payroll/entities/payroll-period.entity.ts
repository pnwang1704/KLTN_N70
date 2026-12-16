import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Unique,
} from 'typeorm';
import { columnNumericTransformer } from '../../common/transformers/numeric.transformer';
import { PayrollItem } from './payroll-item.entity';

export enum PayrollPeriodStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  PAID = 'PAID',
}

@Entity('payroll_periods')
@Unique(['branchId', 'month', 'year'])
export class PayrollPeriod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  branchId: string;

  @Column({ type: 'int' })
  month: number; // 1..12

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'varchar', default: PayrollPeriodStatus.DRAFT })
  status: PayrollPeriodStatus;

  @Column({ type: 'int', default: 0 })
  employeeCount: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0, transformer: columnNumericTransformer })
  totalGross: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0, transformer: columnNumericTransformer })
  totalBonus: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0, transformer: columnNumericTransformer })
  totalDeduction: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0, transformer: columnNumericTransformer })
  totalNet: number;

  @Column({ type: 'timestamptz', nullable: true })
  confirmedAt?: Date | null;

  @Column({ type: 'varchar', nullable: true })
  confirmedBy?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt?: Date | null;

  @Column({ type: 'varchar', nullable: true })
  paidBy?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reopenedAt?: Date | null;

  @Column({ type: 'varchar', nullable: true })
  reopenedBy?: string | null;

  @Column({ type: 'text', nullable: true })
  reopenReason?: string | null;

  // Idempotency link tới bảng expenses khi chuyển CONFIRMED -> PAID
  @Column({ type: 'uuid', nullable: true })
  expenseId?: string | null;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @OneToMany(() => PayrollItem, (item) => item.period, { cascade: true })
  items: PayrollItem[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
