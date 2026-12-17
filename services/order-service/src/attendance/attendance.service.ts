import { Injectable, NotFoundException, BadRequestException, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Attendance } from './entities/attendance.entity';
import { PayrollPeriod, PayrollPeriodStatus } from '../payroll/entities/payroll-period.entity';
import { CheckInDto } from './dto/check-in.dto';
import { CheckOutDto } from './dto/check-out.dto';
import { GetTimesheetDto } from './dto/get-timesheet.dto';
import { EmployeeService } from '../employee/employee.service';
import { ShiftService } from '../shift/shift.service';
import { Shift } from '../shift/entities/shift.entity';
import {
  getVnDateParts,
  getVnDayRange,
  isSameVnDate,
  parseTimeToMinutes,
  computeShiftPunctuality,
} from '../common/utils/vn-time.util';
import { ActorContext, resolveScopedBranchId } from '../common/types/actor.type';

@Injectable()
export class AttendanceService implements OnModuleInit {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(PayrollPeriod)
    private readonly payrollPeriodRepository: Repository<PayrollPeriod>,
    private readonly employeeService: EmployeeService,
    private readonly shiftService: ShiftService,
  ) {}

  async onModuleInit() {
    try {
      await this.attendanceRepository.query(
        `UPDATE attendances SET "lateMinutes" = 1 WHERE status = 'LATE' AND ("lateMinutes" IS NULL OR "lateMinutes" = 0)`,
      );
      await this.attendanceRepository.query(
        `UPDATE attendances SET "earlyLeaveMinutes" = 1 WHERE status = 'EARLY_LEAVE' AND ("earlyLeaveMinutes" IS NULL OR "earlyLeaveMinutes" = 0)`,
      );
    } catch (err: any) {
      this.logger.warn(`Attendance late/early backfill warning: ${err?.message}`);
    }
  }

  private async assertAttendanceMonthNotLocked(branchId: string, date: Date): Promise<void> {
    const { month, year } = getVnDateParts(date);
    const locked = await this.payrollPeriodRepository.findOne({
      where: { branchId: String(branchId), month, year },
    });
    if (
      locked &&
      (locked.status === PayrollPeriodStatus.CONFIRMED ||
        locked.status === PayrollPeriodStatus.PAID)
    ) {
      throw new BadRequestException(
        `Kỳ lương tháng ${month}/${year} của chi nhánh này đã chốt (${locked.status}) — không thể ghi nhận hoặc thay đổi chấm công!`,
      );
    }
  }

  private findMatchingShift(shifts: Shift[], now: Date): Shift {
    if (!shifts || shifts.length === 0) {
      const fallback = new Shift();
      fallback.code = 'CA_1';
      fallback.name = 'Ca 1 (06:00 - 14:00)';
      fallback.startTime = '06:00';
      fallback.endTime = '14:00';
      fallback.gracePeriodMinutes = 15;
      return fallback;
    }

    const currentMinutes = getVnDateParts(now).minuteOfDay;

    // Check which shift the current time falls into (theo giờ VN +07:00)
    for (const shift of shifts) {
      const startMin = parseTimeToMinutes(shift.startTime);
      const endMin = parseTimeToMinutes(shift.endTime);

      if (startMin <= endMin) {
        if (currentMinutes >= startMin && currentMinutes <= endMin) {
          return shift;
        }
      } else {
        // Shift wraps past midnight (e.g. 22:00 -> 06:00)
        if (currentMinutes >= startMin || currentMinutes <= endMin) {
          return shift;
        }
      }
    }

    // If none directly match, pick the closest one (circular 1440-minute distance)
    let closestShift = shifts[0];
    let minDiff = 24 * 60;
    for (const shift of shifts) {
      const startMin = parseTimeToMinutes(shift.startTime);
      const rawDiff = Math.abs(currentMinutes - startMin);
      const diff = Math.min(rawDiff, 1440 - rawDiff);
      if (diff < minDiff) {
        minDiff = diff;
        closestShift = shift;
      }
    }

    return closestShift;
  }

  async checkIn(dto: CheckInDto): Promise<Attendance> {
    const employee = await this.employeeService.findByCode(dto.employeeCode, dto.branchId);
    if (!employee) {
      throw new NotFoundException(`Không tìm thấy nhân viên có mã "${dto.employeeCode}" tại chi nhánh này`);
    }

    if (!employee.isActive) {
      throw new BadRequestException(`Tài khoản nhân viên "${employee.fullName}" đang bị khóa hoặc tạm ngưng`);
    }

    // Check PIN if provided and face not verified
    if (dto.faceVerified === false && dto.pinCode && employee.pinCode !== dto.pinCode) {
      throw new BadRequestException('Mã PIN xác thực không chính xác');
    }

    const now = new Date();
    await this.assertAttendanceMonthNotLocked(dto.branchId, now);

    // Check if employee already has an open check-in (not checked out yet)
    const openAttendance = await this.attendanceRepository.findOne({
      where: { employeeId: employee.id, checkOutAt: IsNull() },
      order: { checkInAt: 'DESC' },
    });

    if (openAttendance) {
      const checkInDate = new Date(openAttendance.checkInAt);
      const isSameDay = isSameVnDate(checkInDate, now);

      const diffHours = (now.getTime() - checkInDate.getTime()) / (1000 * 60 * 60);
      if (!isSameDay || diffHours > 16) {
        // Giữ nguyên bản ghi quên Check-out của ngày cũ (không tự bịa giờ, không chạm vào kỳ lương đã khóa)
        // để bộ quét Anomaly trong Bảng lương cảnh báo cho Manager xác nhận giờ tan ca thực tế.
        this.logger.warn(
          `NV ${employee.employeeCode} còn 1 ca ngày cũ (${checkInDate.toISOString()}) chưa Check-out — cho phép mở ca mới và giữ anomaly để Manager xử lý.`,
        );
      } else {
        const inParts = getVnDateParts(checkInDate);
        const inTimeStr = `${String(inParts.hour).padStart(2, '0')}:${String(inParts.minute).padStart(2, '0')}`;
        throw new BadRequestException(
          `Nhân viên ${employee.fullName} (${employee.employeeCode}) đã vào ca lúc ${inTimeStr} và chưa hoàn tất tan ca (Check-out).`,
        );
      }
    }

    // Determine shift (theo giờ VN +07:00)
    const activeShifts = await this.shiftService.findAll({
      branchId: dto.branchId,
      activeOnly: true,
    });
    const currentShift = this.findMatchingShift(activeShifts, now);

    // Tính số phút đi trễ độc lập (hỗ trợ cả ca đêm qua 00:00)
    const punctuality = computeShiftPunctuality({
      shiftStartTime: currentShift.startTime,
      shiftEndTime: currentShift.endTime,
      gracePeriodMinutes: currentShift.gracePeriodMinutes || 15,
      checkInAt: now,
    });

    const attendance = new Attendance();
    attendance.employeeId = employee.id;
    attendance.branchId = dto.branchId;
    attendance.shiftId = currentShift.id || null;
    attendance.shiftCode = currentShift.code;
    attendance.checkInAt = now;
    attendance.checkInPhoto = dto.snapshotPhoto || null;
    attendance.status = punctuality.status;
    attendance.lateMinutes = punctuality.lateMinutes;
    attendance.earlyLeaveMinutes = 0;
    attendance.isFaceVerified = dto.faceVerified !== false;

    const saved = await this.attendanceRepository.save(attendance);
    saved.employee = employee;

    this.logger.log(
      `Check-in thành công: NV ${employee.employeeCode} (${employee.fullName}) - Ca: ${currentShift.code} - Trạng thái: ${punctuality.status} (trễ ${punctuality.lateMinutes}p)`,
    );

    return saved;
  }

  async checkOut(dto: CheckOutDto): Promise<Attendance> {
    const employee = await this.employeeService.findByCode(dto.employeeCode, dto.branchId);
    if (!employee) {
      throw new NotFoundException(`Không tìm thấy nhân viên có mã "${dto.employeeCode}" tại chi nhánh này`);
    }

    const openAttendance = await this.attendanceRepository.findOne({
      where: { employeeId: employee.id, checkOutAt: IsNull() },
      order: { checkInAt: 'DESC' },
    });

    if (!openAttendance) {
      throw new BadRequestException(
        `Không tìm thấy lượt vào ca (Check-in) chưa hoàn tất của nhân viên ${employee.fullName}.`,
      );
    }

    await this.assertAttendanceMonthNotLocked(
      openAttendance.branchId,
      new Date(openAttendance.checkInAt),
    );

    const now = new Date();
    await this.assertAttendanceMonthNotLocked(dto.branchId, now);
    const diffMs = now.getTime() - new Date(openAttendance.checkInAt).getTime();
    const hours = Math.max(0, Math.round((diffMs / 3600000) * 100) / 100);

    openAttendance.checkOutAt = now;
    openAttendance.checkOutPhoto = dto.snapshotPhoto;
    openAttendance.workingHours = hours;

    // Kiểm tra đi trễ + về sớm ĐỘC LẬP (hỗ trợ cả ca qua đêm vắt qua 00:00)
    try {
      const shifts = await this.shiftService.findAll({
        branchId: openAttendance.branchId,
        activeOnly: false,
      });
      const matchedShift = shifts.find(
        (s) =>
          (openAttendance.shiftId && s.id === openAttendance.shiftId) ||
          s.code === openAttendance.shiftCode,
      );
      if (matchedShift) {
        const punctuality = computeShiftPunctuality({
          shiftStartTime: matchedShift.startTime,
          shiftEndTime: matchedShift.endTime,
          gracePeriodMinutes: Number(matchedShift.gracePeriodMinutes ?? 15),
          checkInAt: openAttendance.checkInAt,
          checkOutAt: now,
        });
        openAttendance.lateMinutes = Math.max(
          Number(openAttendance.lateMinutes || 0),
          punctuality.lateMinutes,
        );
        openAttendance.earlyLeaveMinutes = punctuality.earlyLeaveMinutes;
        openAttendance.status =
          openAttendance.lateMinutes > 0
            ? 'LATE'
            : openAttendance.earlyLeaveMinutes > 0
              ? 'EARLY_LEAVE'
              : 'ON_TIME';
      }
    } catch {}

    if (dto.faceVerified !== undefined) {
      openAttendance.isFaceVerified = dto.faceVerified;
    }

    const saved = await this.attendanceRepository.save(openAttendance);
    saved.employee = employee;

    this.logger.log(
      `Check-out thành công: NV ${employee.employeeCode} (${employee.fullName}) - Tổng giờ: ${hours}h (trễ ${saved.lateMinutes}p, về sớm ${saved.earlyLeaveMinutes}p)`,
    );

    return saved;
  }

  async getTimesheet(dto: GetTimesheetDto, actor?: ActorContext): Promise<Attendance[]> {
    const scopedBranchId = resolveScopedBranchId(actor, dto.branchId);
    const query = this.attendanceRepository
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.employee', 'employee');

    if (scopedBranchId && scopedBranchId.toUpperCase() !== 'ALL') {
      query.andWhere('attendance.branchId = :branchId', { branchId: scopedBranchId });
    }

    if (dto.employeeId) {
      query.andWhere('attendance.employeeId = :employeeId', { employeeId: dto.employeeId });
    }

    if (dto.fromDate) {
      const { start } = getVnDayRange(dto.fromDate);
      query.andWhere('attendance.checkInAt >= :from', { from: start });
    }

    if (dto.toDate) {
      const { end } = getVnDayRange(dto.toDate);
      query.andWhere('attendance.checkInAt <= :to', { to: end });
    }

    query.orderBy('attendance.checkInAt', 'DESC');
    return query.getMany();
  }
}
