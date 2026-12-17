import {
  Injectable,
  Optional,
  BadRequestException,
  NotFoundException,
  HttpException,
  HttpStatus,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import { PayrollSetting } from './entities/payroll-setting.entity';
import { PayrollPeriod, PayrollPeriodStatus } from './entities/payroll-period.entity';
import { PayrollItem, PayrollCalculationSnapshot } from './entities/payroll-item.entity';
import { Employee } from '../employee/entities/employee.entity';
import { Attendance } from '../attendance/entities/attendance.entity';
import { Expense } from '../order/entities/expense.entity';
import { Shift } from '../shift/entities/shift.entity';
import { TelegramLoyaltyService } from '../customer/telegram-loyalty.service';
import {
  getVnDateParts,
  getVnMonthDateRange,
  computeShiftPunctuality,
} from '../common/utils/vn-time.util';
import {
  ActorContext,
  assertAdminOnly,
  assertManagerBranchAccess,
  resolveScopedBranchId,
} from '../common/types/actor.type';

export const DEFAULT_VN_HOLIDAY_DATES_2026: string[] = [
  '2026-01-01',
  '2026-02-16',
  '2026-02-17',
  '2026-02-18',
  '2026-02-19',
  '2026-02-20',
  '2026-04-26',
  '2026-04-30',
  '2026-05-01',
  '2026-09-01',
  '2026-09-02',
];

export interface AttendanceAnomaly {
  attendanceId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  shiftCode: string;
  checkInAt: Date;
  checkOutAt: Date | null;
  workingHours: number | null;
  reason: string;
}

@Injectable()
export class PayrollService implements OnModuleInit {
  private readonly logger = new Logger(PayrollService.name);
  private readonly MAX_PIN_ATTEMPTS = 5;
  private readonly LOCKOUT_MS = 15 * 60 * 1000;

  constructor(
    @InjectRepository(PayrollSetting)
    private readonly settingRepo: Repository<PayrollSetting>,
    @InjectRepository(PayrollPeriod)
    private readonly periodRepo: Repository<PayrollPeriod>,
    @InjectRepository(PayrollItem)
    private readonly itemRepo: Repository<PayrollItem>,
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
    @InjectRepository(Attendance)
    private readonly attendanceRepo: Repository<Attendance>,
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @Optional()
    @InjectRepository(Shift)
    private readonly shiftRepo?: Repository<Shift>,
    @Optional()
    private readonly telegramService?: TelegramLoyaltyService,
  ) {}

  async onModuleInit() {
    try {
      await this.ensureDefaultSettings();
      await this.runSafeBackfill();
    } catch (err: any) {
      this.logger.warn(`PayrollService init warning: ${err?.message}`);
    }
  }

  /**
   * Backfill idempotent khi khởi động:
   * - Chuẩn hóa fundingSource = 'COMPANY_FUND' cho các phiếu chi PAYROLL cũ đang mang 'SHIFT_CASH' hoặc NULL
   */
  async runSafeBackfill(): Promise<void> {
    await this.expenseRepo.query(
      `UPDATE expenses SET "fundingSource" = 'COMPANY_FUND' WHERE category = 'PAYROLL' AND ("fundingSource" IS NULL OR "fundingSource" = 'SHIFT_CASH')`,
    );
  }

  private normalizeHolidayDates(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const valid = new Set<string>();
    for (const entry of raw) {
      const s = String(entry || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        valid.add(s);
      }
    }
    return Array.from(valid).sort();
  }

  private async ensureDefaultSettings(): Promise<PayrollSetting> {
    let setting = await this.settingRepo.findOne({ where: { id: 'DEFAULT' } });
    if (!setting) {
      setting = this.settingRepo.create({
        id: 'DEFAULT',
        standardWorkDays: 26,
        standardHoursPerDay: 8,
        otMinThresholdMinutes: 30,
        otMultiplierWeekday: 1.5,
        otMultiplierWeekend: 2.0,
        otMultiplierHoliday: 3.0,
        requireOtApproval: true,
        fullTimeMaxOneDayPerDate: true,
        freeLateCountPerMonth: 2,
        latePenaltyAmount: 20000,
        earlyLeavePenaltyAmount: 20000,
        attendanceBonusAmount: 300000,
        attendanceBonusMinDays: 22,
        maxShiftHoursAnomaly: 14,
        holidayDates: [...DEFAULT_VN_HOLIDAY_DATES_2026],
      });
      setting = await this.settingRepo.save(setting);
      this.logger.log('Seeded default PayrollSetting (with VN 2026 holidayDates).');
    } else if (!Array.isArray(setting.holidayDates) || setting.holidayDates.length === 0) {
      setting.holidayDates = [...DEFAULT_VN_HOLIDAY_DATES_2026];
      setting = await this.settingRepo.save(setting);
      this.logger.log('Backfilled VN 2026 holidayDates into DEFAULT PayrollSetting.');
    }
    return setting;
  }

  maskBankAccount(raw?: string | null): string | null {
    const clean = String(raw || '').trim();
    if (!clean) return null;
    if (clean.length <= 4) return '****';
    return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
  }

  async getSettings(): Promise<PayrollSetting> {
    return this.ensureDefaultSettings();
  }

  async updateSettings(
    dto: Partial<PayrollSetting>,
    actor?: ActorContext,
  ): Promise<PayrollSetting> {
    assertAdminOnly(actor, 'cập nhật chính sách lương toàn chuỗi');
    const setting = await this.ensureDefaultSettings();

    if (dto.standardWorkDays !== undefined) {
      const v = Math.round(Number(dto.standardWorkDays));
      if (!Number.isFinite(v) || v < 1 || v > 31) {
        throw new BadRequestException('Số công chuẩn/tháng phải từ 1 đến 31');
      }
      setting.standardWorkDays = v;
    }
    if (dto.standardHoursPerDay !== undefined) {
      const v = Number(Number(dto.standardHoursPerDay).toFixed(2));
      if (!Number.isFinite(v) || v < 1 || v > 16) {
        throw new BadRequestException('Số giờ chuẩn/ngày phải từ 1 đến 16');
      }
      setting.standardHoursPerDay = v;
    }
    if (dto.otMinThresholdMinutes !== undefined) {
      const v = Math.max(0, Math.min(240, Math.round(Number(dto.otMinThresholdMinutes))));
      setting.otMinThresholdMinutes = v;
    }
    if (dto.otMultiplierWeekday !== undefined) {
      const v = Number(Number(dto.otMultiplierWeekday).toFixed(2));
      if (!Number.isFinite(v) || v < 1 || v > 5) {
        throw new BadRequestException('Hệ số OT ngày thường phải từ 1.0 đến 5.0');
      }
      setting.otMultiplierWeekday = v;
    }
    if (dto.otMultiplierWeekend !== undefined) {
      const v = Number(Number(dto.otMultiplierWeekend).toFixed(2));
      if (!Number.isFinite(v) || v < 1 || v > 5) {
        throw new BadRequestException('Hệ số OT cuối tuần phải từ 1.0 đến 5.0');
      }
      setting.otMultiplierWeekend = v;
    }
    if (dto.otMultiplierHoliday !== undefined) {
      const v = Number(Number(dto.otMultiplierHoliday).toFixed(2));
      if (!Number.isFinite(v) || v < 1 || v > 5) {
        throw new BadRequestException('Hệ số OT ngày lễ phải từ 1.0 đến 5.0');
      }
      setting.otMultiplierHoliday = v;
    }
    if (dto.requireOtApproval !== undefined) {
      setting.requireOtApproval = Boolean(dto.requireOtApproval);
    }
    if (dto.fullTimeMaxOneDayPerDate !== undefined) {
      setting.fullTimeMaxOneDayPerDate = Boolean(dto.fullTimeMaxOneDayPerDate);
    }
    if (dto.freeLateCountPerMonth !== undefined) {
      setting.freeLateCountPerMonth = Math.max(0, Math.round(Number(dto.freeLateCountPerMonth)));
    }
    if (dto.latePenaltyAmount !== undefined) {
      setting.latePenaltyAmount = Math.max(0, Math.round(Number(dto.latePenaltyAmount)));
    }
    if (dto.earlyLeavePenaltyAmount !== undefined) {
      setting.earlyLeavePenaltyAmount = Math.max(0, Math.round(Number(dto.earlyLeavePenaltyAmount)));
    }
    if (dto.attendanceBonusAmount !== undefined) {
      setting.attendanceBonusAmount = Math.max(0, Math.round(Number(dto.attendanceBonusAmount)));
    }
    if (dto.attendanceBonusMinDays !== undefined) {
      setting.attendanceBonusMinDays = Math.max(
        1,
        Math.min(31, Math.round(Number(dto.attendanceBonusMinDays))),
      );
    }
    if (dto.maxShiftHoursAnomaly !== undefined) {
      setting.maxShiftHoursAnomaly = Math.max(
        8,
        Math.min(24, Math.round(Number(dto.maxShiftHoursAnomaly))),
      );
    }
    if (dto.holidayDates !== undefined) {
      if (!Array.isArray(dto.holidayDates)) {
        throw new BadRequestException('holidayDates phải là mảng chuỗi YYYY-MM-DD');
      }
      for (const d of dto.holidayDates) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || '').trim())) {
          throw new BadRequestException(`Ngày lễ không đúng định dạng YYYY-MM-DD: "${d}"`);
        }
      }
      setting.holidayDates = this.normalizeHolidayDates(dto.holidayDates);
    }

    return this.settingRepo.save(setting);
  }

  async isPeriodLocked(branchId: string, date: Date): Promise<boolean> {
    const { month, year } = getVnDateParts(date);
    const period = await this.periodRepo.findOne({
      where: { branchId: String(branchId), month, year },
    });
    return Boolean(
      period &&
        (period.status === PayrollPeriodStatus.CONFIRMED ||
          period.status === PayrollPeriodStatus.PAID),
    );
  }

  async scanAnomalies(
    branchId: string,
    month: number,
    year: number,
    actor?: ActorContext,
    notifyTelegram = false,
  ): Promise<AttendanceAnomaly[]> {
    assertManagerBranchAccess(actor, branchId, 'dữ liệu chấm công');
    const settings = await this.ensureDefaultSettings();
    const { start, end } = getVnMonthDateRange(month, year);

    const records = await this.attendanceRepo.find({
      where: {
        branchId: String(branchId),
        checkInAt: Between(start, end),
      },
      relations: { employee: true },
      order: { checkInAt: 'ASC' },
    });

    const anomalies: AttendanceAnomaly[] = [];
    for (const rec of records) {
      // Bỏ qua các bản ghi đã bị Quản lý từ chối / không duyệt công (không chặn chốt lương)
      if (rec.status === 'REJECTED') continue;

      const hours =
        rec.workingHours !== null && rec.workingHours !== undefined
          ? Number(rec.workingHours)
          : null;
      let reason = '';
      if (!rec.checkOutAt) {
        reason = 'Chưa Check-out (thiếu giờ tan ca)';
      } else if (hours === null || hours <= 0) {
        reason = 'Số giờ làm việc <= 0h (nghi ngờ quên Check-in bấm bù)';
      } else if (hours < 0.25) {
        reason = `Ca làm việc quá ngắn (${Math.round(hours * 60)} phút < 15 phút — nghi ngờ quên Check-in bấm bù)`;
      } else if (hours > settings.maxShiftHoursAnomaly) {
        reason = `Ca làm việc kéo dài bất thường (${hours}h > ${settings.maxShiftHoursAnomaly}h)`;
      }

      if (reason) {
        anomalies.push({
          attendanceId: rec.id,
          employeeId: rec.employeeId,
          employeeCode: rec.employee?.employeeCode || 'N/A',
          employeeName: rec.employee?.fullName || 'Nhân viên',
          shiftCode: rec.shiftCode,
          checkInAt: rec.checkInAt,
          checkOutAt: rec.checkOutAt || null,
          workingHours: hours,
          reason,
        });
      }
    }

    if (notifyTelegram && anomalies.length > 0 && this.telegramService) {
      const esc = TelegramLoyaltyService.escapeHtml;
      const preview = anomalies
        .slice(0, 5)
        .map((a) => `• <b>${esc(a.employeeCode)}</b> (${esc(a.employeeName)}): ${esc(a.reason)}`)
        .join('\n');
      await this.telegramService.sendAdminNotification(
        `⚠️ <b>CẢNH BÁO CHẤM CÔNG BẤT THƯỜNG</b>\nChi nhánh: <b>CN ${esc(branchId)}</b> • Kỳ: <b>${month}/${year}</b>\nSố bản ghi cần xử lý: <b>${anomalies.length}</b>\n${preview}${anomalies.length > 5 ? `\n... và ${anomalies.length - 5} bản ghi khác.` : ''}`,
      );
    }

    return anomalies;
  }

  async fixAttendanceAnomaly(
    attendanceId: string,
    dto: { checkInAt?: string; checkOutAt: string; status?: string },
    actor?: ActorContext,
  ): Promise<Attendance> {
    const record = await this.attendanceRepo.findOne({
      where: { id: attendanceId },
      relations: { employee: true },
    });
    if (!record) {
      throw new NotFoundException('Không tìm thấy bản ghi chấm công');
    }
    assertManagerBranchAccess(actor, record.branchId, 'bản ghi chấm công');

    // Khóa bảng attendances: chặn sửa nếu kỳ lương tháng gốc (giờ VN) đã CONFIRMED / PAID
    const locked = await this.isPeriodLocked(record.branchId, new Date(record.checkInAt));
    if (locked) {
      const { month, year } = getVnDateParts(record.checkInAt);
      throw new BadRequestException(
        `Kỳ lương tháng ${month}/${year} đã chốt/chi trả — không được phép sửa dữ liệu chấm công!`,
      );
    }

    let effectiveCheckIn = new Date(record.checkInAt);
    if (dto.checkInAt) {
      const parsedIn = new Date(dto.checkInAt);
      if (Number.isNaN(parsedIn.getTime())) {
        throw new BadRequestException('Thời gian Check-in không hợp lệ');
      }
      const newMonthLocked = await this.isPeriodLocked(record.branchId, parsedIn);
      if (newMonthLocked) {
        const { month, year } = getVnDateParts(parsedIn);
        throw new BadRequestException(
          `Không thể chuyển giờ Check-in sang tháng ${month}/${year} vì kỳ lương tháng đó đã chốt!`,
        );
      }
      effectiveCheckIn = parsedIn;
    }

    const checkOutDate = new Date(dto.checkOutAt);
    if (Number.isNaN(checkOutDate.getTime())) {
      throw new BadRequestException('Thời gian Check-out không hợp lệ');
    }
    const diffMs = checkOutDate.getTime() - effectiveCheckIn.getTime();
    if (diffMs <= 0) {
      throw new BadRequestException('Giờ Check-out phải lớn hơn giờ Check-in');
    }

    const hours = Math.round((diffMs / 3600000) * 100) / 100;
    if (hours < 0.25) {
      throw new BadRequestException('Tổng thời lượng ca sau khi sửa phải ít nhất 15 phút (0.25h)');
    }
    const settings = await this.ensureDefaultSettings();
    if (hours > settings.maxShiftHoursAnomaly) {
      throw new BadRequestException(
        `Tổng giờ ca sau khi sửa (${hours}h) vẫn vượt ngưỡng tối đa ${settings.maxShiftHoursAnomaly}h.`,
      );
    }

    record.checkInAt = effectiveCheckIn;
    record.checkOutAt = checkOutDate;
    record.workingHours = hours;

    // Tính lại lateMinutes & earlyLeaveMinutes độc lập dựa trên ca làm việc (hỗ trợ cả ca đêm)
    let matchedShift: Shift | null = null;
    if (this.shiftRepo) {
      if (record.shiftId) {
        matchedShift = await this.shiftRepo.findOne({ where: { id: record.shiftId } });
      }
      if (!matchedShift && record.shiftCode) {
        matchedShift = await this.shiftRepo.findOne({ where: { code: record.shiftCode } });
      }
    }

    if (matchedShift) {
      const punctuality = computeShiftPunctuality({
        shiftStartTime: matchedShift.startTime,
        shiftEndTime: matchedShift.endTime,
        gracePeriodMinutes: Number(matchedShift.gracePeriodMinutes ?? 15),
        checkInAt: effectiveCheckIn,
        checkOutAt: checkOutDate,
      });
      record.lateMinutes = punctuality.lateMinutes;
      record.earlyLeaveMinutes = punctuality.earlyLeaveMinutes;
      record.status = punctuality.status;
    }

    // Cho phép Manager override status tường minh nếu cần (giữ đồng bộ với lateMinutes/earlyLeaveMinutes)
    if (dto.status && ['ON_TIME', 'LATE', 'EARLY_LEAVE'].includes(dto.status)) {
      record.status = dto.status;
      if (dto.status === 'ON_TIME') {
        record.lateMinutes = 0;
        record.earlyLeaveMinutes = 0;
      } else if (dto.status === 'LATE' && Number(record.lateMinutes || 0) === 0) {
        record.lateMinutes = 1;
      } else if (dto.status === 'EARLY_LEAVE' && Number(record.earlyLeaveMinutes || 0) === 0) {
        record.earlyLeaveMinutes = 1;
      }
    }

    return this.attendanceRepo.save(record);
  }

  /**
   * Từ chối / Không duyệt bản ghi chấm công bất thường (VD: NV bấm nhầm, không đi làm thực tế).
   * Giữ lại bản ghi với status = 'REJECTED' + rejectedReason để lưu vết kiểm toán (không xóa cứng),
   * đồng thời loại hoàn toàn khỏi danh sách bất thường và khỏi phép tính lương.
   */
  async rejectAttendanceAnomaly(
    attendanceId: string,
    reason?: string,
    actor?: ActorContext,
  ): Promise<Attendance> {
    const record = await this.attendanceRepo.findOne({
      where: { id: attendanceId },
      relations: { employee: true },
    });
    if (!record) {
      throw new NotFoundException('Không tìm thấy bản ghi chấm công');
    }
    assertManagerBranchAccess(actor, record.branchId, 'bản ghi chấm công');

    const locked = await this.isPeriodLocked(record.branchId, new Date(record.checkInAt));
    if (locked) {
      const { month, year } = getVnDateParts(record.checkInAt);
      throw new BadRequestException(
        `Kỳ lương tháng ${month}/${year} đã chốt/chi trả — không được phép từ chối chấm công!`,
      );
    }

    const cleanReason =
      String(reason || '').trim() || 'Quản lý không duyệt bản ghi chấm công bất thường';
    record.status = 'REJECTED';
    record.workingHours = 0;
    record.lateMinutes = 0;
    record.earlyLeaveMinutes = 0;
    record.rejectedReason = cleanReason;

    return this.attendanceRepo.save(record);
  }

  /**
   * Gửi nhắc xử lý chấm công bất thường sang Telegram một cách CHỦ ĐỘNG (theo yêu cầu Quản lý/Admin)
   * thay vì spam tự động mỗi lần tính lại / thử chốt lương.
   */
  async notifyPeriodAnomaliesToTelegram(
    periodId: string,
    actor?: ActorContext,
  ): Promise<{ sent: boolean; anomalyCount: number; message: string }> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) {
      throw new NotFoundException('Không tìm thấy kỳ lương');
    }
    assertManagerBranchAccess(actor, period.branchId, 'kỳ lương');
    const anomalies = await this.scanAnomalies(
      period.branchId,
      period.month,
      period.year,
      actor,
      true,
    );
    if (anomalies.length === 0) {
      return {
        sent: false,
        anomalyCount: 0,
        message: 'Kỳ lương hiện không còn bản ghi chấm công bất thường nào.',
      };
    }
    return {
      sent: true,
      anomalyCount: anomalies.length,
      message: `Đã gửi thông báo nhắc xử lý ${anomalies.length} bản ghi chấm công bất thường lên nhóm Telegram quản trị.`,
    };
  }

  async listPeriods(
    params: { branchId?: string; year?: number },
    actor?: ActorContext,
  ): Promise<PayrollPeriod[]> {
    const scopedBranchId = resolveScopedBranchId(actor, params.branchId);
    const qb = this.periodRepo.createQueryBuilder('p');
    if (scopedBranchId && scopedBranchId.toUpperCase() !== 'ALL') {
      qb.andWhere('p.branchId = :branchId', { branchId: scopedBranchId });
    }
    if (params.year) {
      qb.andWhere('p.year = :year', { year: Number(params.year) });
    }
    qb.orderBy('p.year', 'DESC').addOrderBy('p.month', 'DESC');
    return qb.getMany();
  }

  async getPeriodDetail(
    periodId: string,
    actor?: ActorContext,
  ): Promise<{
    period: PayrollPeriod;
    items: PayrollItem[];
    anomalies: AttendanceAnomaly[];
  }> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) {
      throw new NotFoundException('Không tìm thấy kỳ lương');
    }
    assertManagerBranchAccess(actor, period.branchId, 'kỳ lương');
    const items = await this.itemRepo.find({
      where: { periodId: period.id },
      order: { employeeCode: 'ASC' },
    });
    const anomalies =
      period.status === PayrollPeriodStatus.DRAFT
        ? await this.scanAnomalies(period.branchId, period.month, period.year, actor, false)
        : [];
    return { period, items, anomalies };
  }

  private computeNetAndTotals(item: PayrollItem): void {
    const gross =
      Number(item.basePay || 0) + Number(item.otPay || 0) + Number(item.holidayPay || 0);
    const bonus =
      Number(item.allowance || 0) +
      Number(item.attendanceBonus || 0) +
      Number(item.manualBonus || 0);
    const deduction =
      Number(item.latePenalty || 0) +
      Number(item.manualDeduction || 0) +
      Number(item.advanceAmount || 0);
    item.netSalary = Math.max(0, Math.round(gross + bonus - deduction));
  }

  private async recalcPeriodSummary(period: PayrollPeriod): Promise<PayrollPeriod> {
    const items = await this.itemRepo.find({ where: { periodId: period.id } });
    let totalGross = 0;
    let totalBonus = 0;
    let totalDeduction = 0;
    let totalNet = 0;

    for (const it of items) {
      totalGross +=
        Number(it.basePay || 0) + Number(it.otPay || 0) + Number(it.holidayPay || 0);
      totalBonus +=
        Number(it.allowance || 0) +
        Number(it.attendanceBonus || 0) +
        Number(it.manualBonus || 0);
      totalDeduction +=
        Number(it.latePenalty || 0) +
        Number(it.manualDeduction || 0) +
        Number(it.advanceAmount || 0);
      totalNet += Number(it.netSalary || 0);
    }

    period.employeeCount = items.length;
    period.totalGross = Math.round(totalGross);
    period.totalBonus = Math.round(totalBonus);
    period.totalDeduction = Math.round(totalDeduction);
    period.totalNet = Math.round(totalNet);
    return this.periodRepo.save(period);
  }

  async generateOrRecalculate(
    params: {
      branchId: string;
      month: number;
      year: number;
    },
    actor?: ActorContext,
  ): Promise<{
    period: PayrollPeriod;
    items: PayrollItem[];
    anomalies: AttendanceAnomaly[];
  }> {
    const branchId = String(resolveScopedBranchId(actor, params.branchId) || '').trim();
    const month = Math.round(Number(params.month));
    const year = Math.round(Number(params.year));

    if (!branchId || branchId.toUpperCase() === 'ALL') {
      throw new BadRequestException('Vui lòng chọn 1 chi nhánh cụ thể để tính bảng lương');
    }
    assertManagerBranchAccess(actor, branchId, 'kỳ lương');
    if (!Number.isFinite(month) || month < 1 || month > 12) {
      throw new BadRequestException('Tháng không hợp lệ (1–12)');
    }
    if (!Number.isFinite(year) || year < 2020 || year > 2100) {
      throw new BadRequestException('Năm không hợp lệ');
    }

    let period = await this.periodRepo.findOne({ where: { branchId, month, year } });
    if (period && period.status !== PayrollPeriodStatus.DRAFT) {
      throw new BadRequestException(
        `Kỳ lương tháng ${month}/${year} đang ở trạng thái ${period.status} (đã khóa), không thể tính lại!`,
      );
    }

    if (!period) {
      period = await this.periodRepo.save(
        this.periodRepo.create({
          branchId,
          month,
          year,
          status: PayrollPeriodStatus.DRAFT,
        }),
      );
    }

    const settings = await this.ensureDefaultSettings();
    const holidaySet = new Set(this.normalizeHolidayDates(settings.holidayDates));
    const { start, end } = getVnMonthDateRange(month, year);

    const [activeEmployees, attendances, existingItems] = await Promise.all([
      this.employeeRepo.find({
        where: { branchId, isActive: true },
        order: { employeeCode: 'ASC' },
      }),
      this.attendanceRepo.find({
        where: { branchId, checkInAt: Between(start, end) },
        order: { checkInAt: 'ASC' },
      }),
      this.itemRepo.find({ where: { periodId: period.id } }),
    ]);

    // Hợp với các nhân viên đã nghỉ việc giữa tháng (isActive=false) nhưng vẫn có chấm công trong tháng
    const activeIds = new Set(activeEmployees.map((e) => e.id));
    const missingEmpIds = Array.from(
      new Set(attendances.map((a) => a.employeeId).filter((id) => id && !activeIds.has(id))),
    );
    const inactiveWithAtt =
      missingEmpIds.length > 0
        ? await this.employeeRepo.find({ where: { id: In(missingEmpIds) } })
        : [];
    const employees = [...activeEmployees, ...inactiveWithAtt].sort((a, b) =>
      a.employeeCode.localeCompare(b.employeeCode),
    );

    const existingByEmp = new Map<string, PayrollItem>();
    for (const it of existingItems) {
      existingByEmp.set(it.employeeId, it);
    }

    const attByEmp = new Map<string, Attendance[]>();
    for (const att of attendances) {
      const list = attByEmp.get(att.employeeId) || [];
      list.push(att);
      attByEmp.set(att.employeeId, list);
    }

    const savedItems: PayrollItem[] = [];
    const nowIso = new Date().toISOString();
    const stdDays = Math.max(1, Number(settings.standardWorkDays || 26));
    const stdHours = Math.max(1, Number(settings.standardHoursPerDay || 8));
    const otThresholdHours = stdHours + Number(settings.otMinThresholdMinutes || 0) / 60;
    const weekdayMult = Number(settings.otMultiplierWeekday || 1.5);
    const weekendMult = Number(settings.otMultiplierWeekend || 2.0);
    const holidayMult = Number(settings.otMultiplierHoliday || 3.0);

    for (const emp of employees) {
      const empAtts = attByEmp.get(emp.id) || [];
      const prev = existingByEmp.get(emp.id);

      let totalShifts = 0;
      let totalWorkingHours = 0;
      let lateCount = 0;
      let earlyLeaveCount = 0;

      // Gom nhóm chấm công theo ngày VN YYYY-MM-DD của checkInAt (ca đêm luôn thuộc ngày checkInAt)
      const hoursByDate = new Map<
        string,
        { hours: number; shifts: number; isWeekend: boolean; isHoliday: boolean }
      >();

      for (const att of empAtts) {
        // Bỏ qua hoàn toàn các bản ghi bị Quản lý từ chối / không duyệt công
        if (att.status === 'REJECTED') continue;

        // Đếm ĐỘC LẬP đi trễ và về sớm (1 ca vừa đi trễ vừa về sớm bị tính đủ cả 2 lỗi)
        if (Number(att.lateMinutes || 0) > 0 || att.status === 'LATE') {
          lateCount += 1;
        }
        if (Number(att.earlyLeaveMinutes || 0) > 0 || att.status === 'EARLY_LEAVE') {
          earlyLeaveCount += 1;
        }

        const h = Number(att.workingHours || 0);
        if (!att.checkOutAt || h <= 0) continue;

        totalShifts += 1;
        totalWorkingHours += h;

        const vnParts = getVnDateParts(att.checkInAt);
        const dateKey = vnParts.dateKey;
        const isWeekend = vnParts.dayOfWeek === 0 || vnParts.dayOfWeek === 6;
        const isHoliday = holidaySet.has(dateKey);

        const cur = hoursByDate.get(dateKey) || {
          hours: 0,
          shifts: 0,
          isWeekend,
          isHoliday,
        };
        cur.hours += h;
        cur.shifts += 1;
        hoursByDate.set(dateKey, cur);
      }

      totalWorkingHours = Math.round(totalWorkingHours * 100) / 100;

      let holidayRegularHours = 0;
      let rawHolidayOtHours = 0;
      let rawWeekdayOtHours = 0;
      let rawWeekendOtHours = 0;
      let workDays = 0;
      const holidayDatesApplied: string[] = [];

      for (const [dateKey, dayInfo] of hoursByDate.entries()) {
        const regularHoursForDay = Math.min(dayInfo.hours, stdHours);
        const otForDay =
          dayInfo.hours > otThresholdHours ? dayInfo.hours - stdHours : 0;

        if (dayInfo.isHoliday) {
          // Ngày lễ: tách riêng giờ chuẩn (holidayRegularHours) & giờ OT lễ (rawHolidayOtHours), KHÔNG nhân chồng cuối tuần/ngày thường
          holidayDatesApplied.push(dateKey);
          holidayRegularHours += regularHoursForDay;
          rawHolidayOtHours += otForDay;
        } else if (dayInfo.isWeekend) {
          rawWeekendOtHours += otForDay;
        } else {
          rawWeekdayOtHours += otForDay;
        }

        if (emp.salaryType === 'MONTHLY') {
          workDays += settings.fullTimeMaxOneDayPerDate ? 1 : dayInfo.shifts;
        } else {
          workDays += 1;
        }
      }

      holidayRegularHours = Math.round(holidayRegularHours * 100) / 100;
      rawHolidayOtHours = Math.round(rawHolidayOtHours * 100) / 100;
      rawWeekdayOtHours = Math.round(rawWeekdayOtHours * 100) / 100;
      rawWeekendOtHours = Math.round(rawWeekendOtHours * 100) / 100;

      const holidayHours = Math.round((holidayRegularHours + rawHolidayOtHours) * 100) / 100;
      const rawOtHours =
        Math.round((rawWeekdayOtHours + rawWeekendOtHours + rawHolidayOtHours) * 100) / 100;

      const approvedOtHours = settings.requireOtApproval
        ? prev
          ? Number(prev.approvedOtHours || 0)
          : 0
        : rawOtHours;

      const hourlyRate = Number(emp.hourlyRate || 28000);
      const monthlySalary = Number(emp.monthlySalary || 7500000);

      // Phụ cấp ăn ca / gửi xe chỉ tự động áp dụng khi nhân viên có đi làm trong tháng (workDays > 0)
      const autoAllowance = workDays > 0 ? Number(emp.defaultAllowance || 0) : 0;
      const allowance =
        prev && !(Number(prev.workDays) === 0 && workDays > 0 && Number(prev.allowance) === 0)
          ? Number(prev.allowance ?? autoAllowance)
          : autoAllowance;

      let basePay = 0;
      let effectiveHourly = hourlyRate;
      if (emp.salaryType === 'MONTHLY') {
        basePay = Math.round((monthlySalary / stdDays) * workDays);
        effectiveHourly = monthlySalary / (stdDays * stdHours);
      } else {
        const regularHours = Math.max(0, totalWorkingHours - rawOtHours);
        basePay = Math.round(regularHours * hourlyRate);
      }

      // Phụ trội ca thường ngày lễ: phần 1.0x đã nằm trong basePay -> cộng thêm (holidayMult - 1)x để đạt trọn vẹn 3.0x
      const holidayPay = Math.round(
        holidayRegularHours * effectiveHourly * Math.max(0, holidayMult - 1),
      );

      // Tiền OT: phân bổ approvedOtHours theo tỷ trọng weekday / weekend / holiday
      const blendedOtMult =
        rawOtHours > 0
          ? (rawWeekdayOtHours * weekdayMult +
              rawWeekendOtHours * weekendMult +
              rawHolidayOtHours * holidayMult) /
            rawOtHours
          : weekdayMult;
      const otPay = Math.round(approvedOtHours * effectiveHourly * blendedOtMult);

      const chargeableLate = Math.max(0, lateCount - Number(settings.freeLateCountPerMonth || 0));
      const latePenalty = Math.round(
        chargeableLate * Number(settings.latePenaltyAmount || 0) +
          earlyLeaveCount * Number(settings.earlyLeavePenaltyAmount || 0),
      );

      const attendanceBonus =
        workDays >= Number(settings.attendanceBonusMinDays || 22) &&
        lateCount === 0 &&
        earlyLeaveCount === 0
          ? Math.round(Number(settings.attendanceBonusAmount || 0))
          : 0;

      const snapshot: PayrollCalculationSnapshot = {
        employeeCode: emp.employeeCode,
        employeeName: emp.fullName,
        role: emp.role,
        bankName: emp.bankName || null,
        bankAccount: emp.bankAccount || null,
        bankAccountMasked: this.maskBankAccount(emp.bankAccount),
        salaryType: emp.salaryType || 'HOURLY',
        appliedHourlyRate: hourlyRate,
        appliedMonthlySalary: monthlySalary,
        appliedDefaultAllowance: allowance,
        appliedStandardWorkDays: stdDays,
        appliedStandardHoursPerDay: stdHours,
        appliedOtMinThresholdMinutes: Number(settings.otMinThresholdMinutes),
        appliedOtMultiplierWeekday: weekdayMult,
        appliedOtMultiplierWeekend: weekendMult,
        appliedOtMultiplierHoliday: holidayMult,
        holidayDatesApplied: holidayDatesApplied.sort(),
        holidayRegularHours,
        rawWeekdayOtHours,
        rawWeekendOtHours,
        rawHolidayOtHours,
        holidayPay,
        appliedRequireOtApproval: Boolean(settings.requireOtApproval),
        appliedFullTimeMaxOneDayPerDate: Boolean(settings.fullTimeMaxOneDayPerDate),
        appliedFreeLateCountPerMonth: Number(settings.freeLateCountPerMonth),
        appliedLatePenaltyAmount: Number(settings.latePenaltyAmount),
        appliedEarlyLeavePenaltyAmount: Number(settings.earlyLeavePenaltyAmount),
        appliedAttendanceBonusAmount: Number(settings.attendanceBonusAmount),
        appliedAttendanceBonusMinDays: Number(settings.attendanceBonusMinDays),
        snapshotAt: nowIso,
      };

      const item =
        prev ||
        this.itemRepo.create({
          periodId: period.id,
          employeeId: emp.id,
          manualBonus: 0,
          manualDeduction: 0,
          advanceAmount: 0,
          note: null,
        });

      item.employeeCode = emp.employeeCode;
      item.employeeName = emp.fullName;
      item.role = emp.role;
      item.salaryType = emp.salaryType || 'HOURLY';
      item.workDays = workDays;
      item.totalShifts = totalShifts;
      item.totalWorkingHours = totalWorkingHours;
      item.rawOtHours = rawOtHours;
      item.approvedOtHours = approvedOtHours;
      item.holidayHours = holidayHours;
      item.lateCount = lateCount;
      item.earlyLeaveCount = earlyLeaveCount;
      item.basePay = basePay;
      item.otPay = otPay;
      item.holidayPay = holidayPay;
      item.allowance = allowance;
      item.attendanceBonus = attendanceBonus;
      item.latePenalty = latePenalty;
      item.calculationSnapshot = snapshot;
      this.computeNetAndTotals(item);

      savedItems.push(await this.itemRepo.save(item));
    }

    const updatedPeriod = await this.recalcPeriodSummary(period);
    // Không spam Telegram tự động mỗi lần tính lại; chỉ trả danh sách bất thường lên UI
    const anomalies = await this.scanAnomalies(branchId, month, year, actor, false);

    return {
      period: updatedPeriod,
      items: savedItems.sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)),
      anomalies,
    };
  }

  async updateItem(
    itemId: string,
    dto: {
      approvedOtHours?: number;
      allowance?: number;
      manualBonus?: number;
      manualDeduction?: number;
      advanceAmount?: number;
      note?: string;
    },
    actor?: ActorContext,
  ): Promise<{ item: PayrollItem; period: PayrollPeriod }> {
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) {
      throw new NotFoundException('Không tìm thấy phiếu lương nhân viên');
    }
    const period = await this.periodRepo.findOne({ where: { id: item.periodId } });
    if (!period) {
      throw new NotFoundException('Không tìm thấy kỳ lương');
    }
    assertManagerBranchAccess(actor, period.branchId, 'phiếu lương');
    if (period.status !== PayrollPeriodStatus.DRAFT) {
      throw new BadRequestException('Kỳ lương đã chốt/chi trả — không thể chỉnh sửa!');
    }

    const snap = item.calculationSnapshot;
    if (dto.approvedOtHours !== undefined) {
      const ot = Math.max(0, Number(Number(dto.approvedOtHours).toFixed(2)));
      item.approvedOtHours = ot;
      const effectiveHourly =
        item.salaryType === 'MONTHLY'
          ? Number(snap?.appliedMonthlySalary || 7500000) /
            (Math.max(1, Number(snap?.appliedStandardWorkDays || 26)) *
              Math.max(1, Number(snap?.appliedStandardHoursPerDay || 8)))
          : Number(snap?.appliedHourlyRate || 28000);
      const weekdayMult = Number(snap?.appliedOtMultiplierWeekday || 1.5);
      const weekendMult = Number(snap?.appliedOtMultiplierWeekend || 2.0);
      const holidayMult = Number(snap?.appliedOtMultiplierHoliday || 3.0);
      const rawW = Number(snap?.rawWeekdayOtHours || 0);
      const rawWe = Number(snap?.rawWeekendOtHours || 0);
      const rawH = Number(snap?.rawHolidayOtHours || 0);
      const snapRawTotal = rawW + rawWe + rawH;
      const blendedOtMult =
        snapRawTotal > 0
          ? (rawW * weekdayMult + rawWe * weekendMult + rawH * holidayMult) / snapRawTotal
          : weekdayMult;
      item.otPay = Math.round(ot * effectiveHourly * blendedOtMult);
    }
    if (dto.allowance !== undefined) item.allowance = Math.max(0, Math.round(Number(dto.allowance)));
    if (dto.manualBonus !== undefined) {
      item.manualBonus = Math.max(0, Math.round(Number(dto.manualBonus)));
    }
    if (dto.manualDeduction !== undefined) {
      item.manualDeduction = Math.max(0, Math.round(Number(dto.manualDeduction)));
    }
    if (dto.advanceAmount !== undefined) {
      item.advanceAmount = Math.max(0, Math.round(Number(dto.advanceAmount)));
    }
    if (dto.note !== undefined) item.note = dto.note?.trim() || null;

    this.computeNetAndTotals(item);
    const savedItem = await this.itemRepo.save(item);
    const updatedPeriod = await this.recalcPeriodSummary(period);

    return { item: savedItem, period: updatedPeriod };
  }

  async confirmPeriod(
    periodId: string,
    confirmedBy: string,
    actor?: ActorContext,
  ): Promise<PayrollPeriod & { warnings: string[] }> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) {
      throw new NotFoundException('Không tìm thấy kỳ lương');
    }
    assertManagerBranchAccess(actor, period.branchId, 'kỳ lương');
    if (period.status !== PayrollPeriodStatus.DRAFT) {
      throw new BadRequestException(`Kỳ lương đã ở trạng thái ${period.status}`);
    }

    // Chặn cứng nếu còn bất kỳ bản ghi chấm công bất thường nào trong tháng (không spam Telegram)
    const anomalies = await this.scanAnomalies(period.branchId, period.month, period.year, actor, false);
    if (anomalies.length > 0) {
      throw new BadRequestException(
        `Không thể chốt lương: còn ${anomalies.length} bản ghi chấm công bất thường (thiếu Check-out hoặc quá giờ) chưa được xử lý!`,
      );
    }

    // Đóng băng timestamp snapshot cuối cùng cho từng item
    const items = await this.itemRepo.find({ where: { periodId: period.id } });
    const freezeTime = new Date().toISOString();
    for (const it of items) {
      if (it.calculationSnapshot) {
        it.calculationSnapshot = { ...it.calculationSnapshot, snapshotAt: freezeTime };
        await this.itemRepo.save(it);
      }
    }

    period.status = PayrollPeriodStatus.CONFIRMED;
    period.confirmedAt = new Date();
    period.confirmedBy = confirmedBy || actor?.username || 'ADMIN';
    const saved = await this.periodRepo.save(period);

    // Cảnh báo mềm nếu chốt kỳ lương của tháng hiện tại / tương lai (chưa kết thúc tháng theo giờ VN)
    const vnNow = getVnDateParts(new Date());
    const warnings: string[] = [];
    if (period.year > vnNow.year || (period.year === vnNow.year && period.month >= vnNow.month)) {
      const mm = String(period.month).padStart(2, '0');
      warnings.push(
        `Kỳ lương tháng ${mm}/${period.year} chưa kết thúc. Nếu phát sinh chấm công sau thời điểm chốt, Admin cần mở lại kỳ lương để cập nhật.`,
      );
    }

    if (this.telegramService) {
      const esc = TelegramLoyaltyService.escapeHtml;
      await this.telegramService.sendAdminNotification(
        `🔒 <b>ĐÃ CHỐT BẢNG LƯƠNG (CONFIRMED)</b>\nChi nhánh: <b>CN ${esc(saved.branchId)}</b> • Kỳ: <b>${saved.month}/${saved.year}</b>\nSố nhân sự: <b>${saved.employeeCount} NV</b>\nTổng thực lãnh: <b>${Math.round(Number(saved.totalNet || 0)).toLocaleString('vi-VN')} đ</b>\nNgười chốt: ${esc(saved.confirmedBy)}`,
      );
    }

    return Object.assign(saved, { warnings });
  }

  /**
   * Mở lại kỳ lương đã chốt (CONFIRMED -> DRAFT) — CHỈ DÀNH CHO ADMIN, bắt buộc ghi lý do.
   * Xóa calculationSnapshot để tính lại khi cần, nhưng giữ nguyên toàn bộ thưởng/phạt/tạm ứng/phụ cấp/OT duyệt tay.
   */
  async reopenPeriod(
    periodId: string,
    reason: string,
    actor?: ActorContext,
  ): Promise<PayrollPeriod> {
    assertAdminOnly(actor, 'mở lại kỳ lương đã chốt');

    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      throw new BadRequestException('Vui lòng nhập lý do mở lại kỳ lương');
    }

    const reopened = await this.periodRepo.manager.transaction(async (manager) => {
      const period = await manager.findOne(PayrollPeriod, {
        where: { id: periodId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!period) {
        throw new NotFoundException('Không tìm thấy kỳ lương');
      }
      if (period.status === PayrollPeriodStatus.PAID) {
        throw new BadRequestException('Kỳ lương đã chi trả, không thể mở lại');
      }
      if (period.status !== PayrollPeriodStatus.CONFIRMED) {
        throw new BadRequestException(
          `Chỉ có thể mở lại kỳ lương đang ở trạng thái CONFIRMED (hiện tại: ${period.status})`,
        );
      }

      // Xóa calculationSnapshot trên tất cả payroll_items của kỳ (giữ nguyên các trường nhập tay)
      await manager.update(
        PayrollItem,
        { periodId: period.id },
        { calculationSnapshot: null },
      );

      period.status = PayrollPeriodStatus.DRAFT;
      period.confirmedAt = null;
      period.confirmedBy = null;
      period.reopenedAt = new Date();
      period.reopenedBy = actor?.username || actor?.userId || 'ADMIN';
      period.reopenReason = cleanReason;

      return manager.save(PayrollPeriod, period);
    });

    if (this.telegramService) {
      const esc = TelegramLoyaltyService.escapeHtml;
      await this.telegramService.sendAdminNotification(
        `🔓 <b>ĐÃ MỞ LẠI KỲ LƯƠNG (REOPENED)</b>\nChi nhánh: <b>CN ${esc(reopened.branchId)}</b> • Kỳ: <b>${reopened.month}/${reopened.year}</b>\nNgười mở lại: <b>${esc(reopened.reopenedBy)}</b>\nLý do: ${esc(reopened.reopenReason)}`,
      );
    }

    return reopened;
  }

  async payPeriod(
    periodId: string,
    paidBy: string,
    createExpense = true,
    actor?: ActorContext,
  ): Promise<{ period: PayrollPeriod; expense: Expense | null }> {
    // Bọc trong 1 DB Transaction + Pessimistic Write Lock để chống bấm đúp sinh 2 phiếu chi
    const result = await this.periodRepo.manager.transaction(async (manager) => {
      const period = await manager.findOne(PayrollPeriod, {
        where: { id: periodId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!period) {
        throw new NotFoundException('Không tìm thấy kỳ lương');
      }
      assertManagerBranchAccess(actor, period.branchId, 'kỳ lương');

      const idempotencyKey = `payroll-period-${period.id}`;

      if (period.status === PayrollPeriodStatus.PAID) {
        const existingExp = period.expenseId
          ? await manager.findOne(Expense, { where: { id: period.expenseId } })
          : await manager.findOne(Expense, { where: { idempotencyKey } });
        return { period, expense: existingExp, newlyPaid: false };
      }

      if (period.status !== PayrollPeriodStatus.CONFIRMED) {
        throw new BadRequestException(
          'Chỉ có thể xác nhận chi trả khi kỳ lương đã được CHỐT (CONFIRMED)',
        );
      }

      let createdExpense: Expense | null = null;
      if (createExpense && Number(period.totalNet) > 0) {
        const existingByKey = await manager.findOne(Expense, { where: { idempotencyKey } });
        if (existingByKey) {
          createdExpense = existingByKey;
          period.expenseId = existingByKey.id;
        } else if (!period.expenseId) {
          createdExpense = await manager.save(
            Expense,
            manager.create(Expense, {
              branchId: period.branchId,
              cashierId: paidBy || actor?.username || 'ADMIN',
              amount: Number(period.totalNet),
              category: 'PAYROLL',
              fundingSource: 'COMPANY_FUND',
              idempotencyKey,
              reason: `Chi lương nhân viên tháng ${period.month}/${period.year}`,
              note: `Tự động tạo từ bảng lương kỳ ${period.month}/${period.year} (${period.employeeCount} nhân viên, ID: ${period.id.split('-')[0]})`,
            }),
          );
          period.expenseId = createdExpense.id;
        }
      }

      period.status = PayrollPeriodStatus.PAID;
      period.paidAt = new Date();
      period.paidBy = paidBy || actor?.username || 'ADMIN';
      const savedPeriod = await manager.save(PayrollPeriod, period);

      return { period: savedPeriod, expense: createdExpense, newlyPaid: true };
    });

    if (result.newlyPaid && this.telegramService) {
      const esc = TelegramLoyaltyService.escapeHtml;
      await this.telegramService.sendAdminNotification(
        `💸 <b>ĐÃ CHI TRẢ LƯƠNG (PAID)</b>\nChi nhánh: <b>CN ${esc(result.period.branchId)}</b> • Kỳ: <b>${result.period.month}/${result.period.year}</b>\nSố nhân sự: <b>${result.period.employeeCount} NV</b>\nTổng chi quỹ công ty: <b>${Math.round(Number(result.period.totalNet || 0)).toLocaleString('vi-VN')} đ</b>\nNgười chi: ${esc(result.period.paidBy)}`,
      );
    }

    return { period: result.period, expense: result.expense };
  }

  /**
   * Kiosk nhân viên tự tra cứu phiếu lương bằng Mã NV + PIN.
   * Rate-limit lưu trực tiếp trong PostgreSQL (`employees.pinFailedAttempts`, `employees.pinLockedUntil`)
   * để chống brute-force bền vững ngay cả khi restart container hoặc chạy nhiều replica.
   */
  async kioskLookupPayslips(params: {
    employeeCode: string;
    pinCode: string;
    branchId?: string;
  }): Promise<{
    employee: {
      id: string;
      employeeCode: string;
      fullName: string;
      role: string;
      salaryType: string;
      bankName: string | null;
      bankAccountMasked: string | null;
    };
    payslips: Array<{
      item: PayrollItem;
      month: number;
      year: number;
      status: PayrollPeriodStatus;
      paidAt: Date | null;
    }>;
  }> {
    const code = String(params.employeeCode || '').trim().toUpperCase();
    const pin = String(params.pinCode || '').trim();
    if (!code || !pin) {
      throw new BadRequestException('Vui lòng nhập đầy đủ Mã nhân viên và mã PIN');
    }

    const employee = await this.employeeRepo
      .createQueryBuilder('e')
      .where('UPPER(e.employeeCode) = UPPER(:code)', { code })
      .getOne();

    if (!employee) {
      throw new BadRequestException('Mã nhân viên hoặc mã PIN không đúng.');
    }

    const now = Date.now();
    if (employee.pinLockedUntil && new Date(employee.pinLockedUntil).getTime() > now) {
      const remainMin = Math.ceil((new Date(employee.pinLockedUntil).getTime() - now) / 60000);
      throw new HttpException(
        `Tài khoản ${code} tạm khóa do nhập sai PIN quá ${this.MAX_PIN_ATTEMPTS} lần. Vui lòng thử lại sau ${remainMin} phút.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (employee.pinCode !== pin) {
      const nextCount = Number(employee.pinFailedAttempts || 0) + 1;
      if (nextCount >= this.MAX_PIN_ATTEMPTS) {
        employee.pinFailedAttempts = nextCount;
        employee.pinLockedUntil = new Date(now + this.LOCKOUT_MS);
        await this.employeeRepo.save(employee);
        throw new HttpException(
          `Nhập sai PIN quá ${this.MAX_PIN_ATTEMPTS} lần — tài khoản bị khóa tạm thời 15 phút.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      employee.pinFailedAttempts = nextCount;
      employee.pinLockedUntil = null;
      await this.employeeRepo.save(employee);
      const remain = Math.max(0, this.MAX_PIN_ATTEMPTS - nextCount);
      throw new BadRequestException(
        `Mã nhân viên hoặc mã PIN không đúng (còn ${remain} lần thử).`,
      );
    }

    // Đăng nhập đúng -> reset bộ đếm sai PIN trong DB
    if (Number(employee.pinFailedAttempts || 0) > 0 || employee.pinLockedUntil) {
      employee.pinFailedAttempts = 0;
      employee.pinLockedUntil = null;
      await this.employeeRepo.save(employee);
    }

    // Kiosk nhân viên chỉ hiển thị các kỳ lương đã CHỐT (CONFIRMED) hoặc ĐÃ TRẢ (PAID) — ẩn bản nháp DRAFT
    const items = await this.itemRepo
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.period', 'period')
      .where('item.employeeId = :empId', { empId: employee.id })
      .andWhere('period.status IN (:...visibleStatuses)', {
        visibleStatuses: [PayrollPeriodStatus.CONFIRMED, PayrollPeriodStatus.PAID],
      })
      .orderBy('period.year', 'DESC')
      .addOrderBy('period.month', 'DESC')
      .take(12)
      .getMany();

    // Che số tài khoản trong snapshot trả về Kiosk công cộng
    const sanitizedPayslips = items.map((it) => {
      const safeSnap = it.calculationSnapshot
        ? {
            ...it.calculationSnapshot,
            bankAccount:
              it.calculationSnapshot.bankAccountMasked ||
              this.maskBankAccount(it.calculationSnapshot.bankAccount),
          }
        : null;
      return {
        item: { ...it, calculationSnapshot: safeSnap, period: undefined as any },
        month: it.period.month,
        year: it.period.year,
        status: it.period.status,
        paidAt: it.period.paidAt || null,
      };
    });

    return {
      employee: {
        id: employee.id,
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        role: employee.role,
        salaryType: employee.salaryType || 'HOURLY',
        bankName: employee.bankName || null,
        bankAccountMasked: this.maskBankAccount(employee.bankAccount),
      },
      payslips: sanitizedPayslips,
    };
  }
}
