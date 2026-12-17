import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';
import { columnNumericTransformer, columnDecimalTransformer } from '../../common/transformers/numeric.transformer';

@Entity('payroll_settings')
export class PayrollSetting {
  @PrimaryColumn({ type: 'varchar', default: 'DEFAULT' })
  id: string;

  // Số công chuẩn 1 tháng cho nhân viên Full-time (MONTHLY)
  @Column({ type: 'int', default: 26 })
  standardWorkDays: number;

  // Số giờ chuẩn mỗi ngày công (làm cơ sở tính OT)
  @Column({ type: 'decimal', precision: 4, scale: 2, default: 8, transformer: columnDecimalTransformer })
  standardHoursPerDay: number;

  // Ngưỡng tối thiểu (phút) vượt quá giờ chuẩn mới bắt đầu tính OT (tránh trục lợi 15-30p)
  @Column({ type: 'int', default: 30 })
  otMinThresholdMinutes: number;

  // Hệ số OT ngày thường / cuối tuần / ngày lễ
  @Column({ type: 'decimal', precision: 4, scale: 2, default: 1.5, transformer: columnDecimalTransformer })
  otMultiplierWeekday: number;

  @Column({ type: 'decimal', precision: 4, scale: 2, default: 2.0, transformer: columnDecimalTransformer })
  otMultiplierWeekend: number;

  @Column({ type: 'decimal', precision: 4, scale: 2, default: 3.0, transformer: columnDecimalTransformer })
  otMultiplierHoliday: number;

  // Yêu cầu quản lý duyệt giờ OT ở trạng thái DRAFT trước khi tính tiền OT
  @Column({ type: 'boolean', default: true })
  requireOtApproval: boolean;

  // Quy ước Full-time: tối đa 1 công/ngày, phần giờ vượt đẩy sang OT
  @Column({ type: 'boolean', default: true })
  fullTimeMaxOneDayPerDate: boolean;

  // Chính sách phạt đi trễ / về sớm
  @Column({ type: 'int', default: 2 })
  freeLateCountPerMonth: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 20000, transformer: columnNumericTransformer })
  latePenaltyAmount: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 20000, transformer: columnNumericTransformer })
  earlyLeavePenaltyAmount: number;

  // Thưởng chuyên cần (đủ số công tối thiểu & không đi trễ/về sớm)
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 300000, transformer: columnNumericTransformer })
  attendanceBonusAmount: number;

  @Column({ type: 'int', default: 22 })
  attendanceBonusMinDays: number;

  // Ngưỡng cảnh báo ca bất thường (quên check-out từ hôm trước -> > 14 tiếng)
  @Column({ type: 'int', default: 14 })
  maxShiftHoursAnomaly: number;

  // Danh sách ngày lễ chuẩn VN (YYYY-MM-DD) lưu động trong DB để áp dụng hệ số otMultiplierHoliday (3.0x)
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  holidayDates: string[];

  @UpdateDateColumn()
  updatedAt: Date;
}
