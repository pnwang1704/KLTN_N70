import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import { columnNumericTransformer, columnDecimalTransformer } from '../../common/transformers/numeric.transformer';
import { PayrollPeriod } from './payroll-period.entity';

export interface PayrollCalculationSnapshot {
  employeeCode: string;
  employeeName: string;
  role: string;
  bankName?: string | null;
  bankAccount?: string | null;
  bankAccountMasked?: string | null;
  salaryType: string; // 'HOURLY' | 'MONTHLY'
  appliedHourlyRate: number;
  appliedMonthlySalary: number;
  appliedDefaultAllowance: number;
  appliedStandardWorkDays: number;
  appliedStandardHoursPerDay: number;
  appliedOtMinThresholdMinutes: number;
  appliedOtMultiplierWeekday: number;
  appliedOtMultiplierWeekend: number;
  appliedOtMultiplierHoliday?: number;
  holidayDatesApplied?: string[];
  holidayRegularHours?: number;
  rawWeekdayOtHours?: number;
  rawWeekendOtHours?: number;
  rawHolidayOtHours?: number;
  holidayPay?: number;
  appliedRequireOtApproval: boolean;
  appliedFullTimeMaxOneDayPerDate: boolean;
  appliedFreeLateCountPerMonth: number;
  appliedLatePenaltyAmount: number;
  appliedEarlyLeavePenaltyAmount: number;
  appliedAttendanceBonusAmount: number;
  appliedAttendanceBonusMinDays: number;
  snapshotAt: string;
}

@Entity('payroll_items')
@Unique(['periodId', 'employeeId'])
export class PayrollItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  periodId: string;

  @ManyToOne(() => PayrollPeriod, (period) => period.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'periodId' })
  period: PayrollPeriod;

  @Column({ type: 'uuid' })
  employeeId: string;

  @Column({ type: 'varchar' })
  employeeCode: string;

  @Column({ type: 'varchar' })
  employeeName: string;

  @Column({ type: 'varchar', default: 'WAITER' })
  role: string;

  @Column({ type: 'varchar', default: 'HOURLY' })
  salaryType: string;

  @Column({ type: 'decimal', precision: 6, scale: 2, default: 0, transformer: columnDecimalTransformer })
  workDays: number;

  @Column({ type: 'int', default: 0 })
  totalShifts: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, default: 0, transformer: columnDecimalTransformer })
  totalWorkingHours: number;

  // Giờ OT phát sinh thực tế vượt ngưỡng (raw) vs giờ OT được Manager duyệt (approved)
  @Column({ type: 'decimal', precision: 8, scale: 2, default: 0, transformer: columnDecimalTransformer })
  rawOtHours: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, default: 0, transformer: columnDecimalTransformer })
  approvedOtHours: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, default: 0, transformer: columnDecimalTransformer })
  holidayHours: number;

  @Column({ type: 'int', default: 0 })
  lateCount: number;

  @Column({ type: 'int', default: 0 })
  earlyLeaveCount: number;

  // Các khoản thu nhập & khấu trừ (VNĐ)
  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  basePay: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  otPay: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  holidayPay: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  allowance: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  attendanceBonus: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  manualBonus: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  latePenalty: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  manualDeduction: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  advanceAmount: number;

  @Column('decimal', { precision: 12, scale: 2, default: 0, transformer: columnNumericTransformer })
  netSalary: number;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  // Đóng băng toàn bộ thông số tại thời điểm tính/chốt lương để không bao giờ bị lệch lịch sử
  @Column({ type: 'jsonb', nullable: true })
  calculationSnapshot?: PayrollCalculationSnapshot | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
