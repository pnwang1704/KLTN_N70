jest.mock('pdfkit', () => jest.fn());

import { BadRequestException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { PayrollService, DEFAULT_VN_HOLIDAY_DATES_2026 } from './payroll.service';
import { PayrollExportService } from './payroll-export.service';
import { EmployeeService } from '../employee/employee.service';
import { PayrollPeriod, PayrollPeriodStatus } from './entities/payroll-period.entity';
import { PayrollItem } from './entities/payroll-item.entity';
import { Expense } from '../order/entities/expense.entity';
import { getVnDateParts, computeShiftPunctuality } from '../common/utils/vn-time.util';

describe('Payroll & Attendance Core Suite (Mốc 3 — 6 Ca Trọng Tâm)', () => {
  const makeRepo = () => ({
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn((x) => ({ ...x })),
    save: jest.fn(async (x) => x),
    update: jest.fn(async () => ({ affected: 1 })),
    query: jest.fn(async () => []),
    createQueryBuilder: jest.fn(),
    manager: { transaction: jest.fn() },
  });

  const defaultSettings = (overrides: Record<string, any> = {}) => ({
    id: 'DEFAULT',
    standardWorkDays: 26,
    standardHoursPerDay: 8,
    otMinThresholdMinutes: 30,
    otMultiplierWeekday: 1.5,
    otMultiplierWeekend: 2.0,
    otMultiplierHoliday: 3.0,
    requireOtApproval: false,
    fullTimeMaxOneDayPerDate: true,
    freeLateCountPerMonth: 0,
    latePenaltyAmount: 20000,
    earlyLeavePenaltyAmount: 20000,
    attendanceBonusAmount: 300000,
    attendanceBonusMinDays: 22,
    maxShiftHoursAnomaly: 14,
    holidayDates: [...DEFAULT_VN_HOLIDAY_DATES_2026],
    ...overrides,
  });

  const buildPayrollService = () => {
    const settingRepo = makeRepo();
    const periodRepo = makeRepo();
    const itemRepo = makeRepo();
    const employeeRepo = makeRepo();
    const attendanceRepo = makeRepo();
    const expenseRepo = makeRepo();
    const shiftRepo = makeRepo();
    const telegramService = { sendAdminNotification: jest.fn(async () => true) };

    const service = new PayrollService(
      settingRepo as any,
      periodRepo as any,
      itemRepo as any,
      employeeRepo as any,
      attendanceRepo as any,
      expenseRepo as any,
      shiftRepo as any,
      telegramService as any,
    );

    return {
      service,
      settingRepo,
      periodRepo,
      itemRepo,
      employeeRepo,
      attendanceRepo,
      expenseRepo,
      shiftRepo,
      telegramService,
    };
  };

  // ============================================================================
  // CA 1: Lương Ngày lễ 3.0x cho cả HOURLY & MONTHLY (không nhân chồng hệ số)
  // ============================================================================
  it('Ca 1: calculates 3.0x holiday pay + holiday OT accurately for both HOURLY and MONTHLY without double-multiplying', async () => {
    const { service, settingRepo, periodRepo, itemRepo, employeeRepo, attendanceRepo } =
      buildPayrollService();

    // Giả lập cả ngày thường lễ (2026-04-30 T5) và ngày cuối tuần trùng lễ (2026-04-26 CN Giỗ Tổ)
    settingRepo.findOne.mockResolvedValue(defaultSettings({ requireOtApproval: false }));

    const period = {
      id: 'period-hol',
      branchId: '1',
      month: 4,
      year: 2026,
      status: PayrollPeriodStatus.DRAFT,
    };
    periodRepo.findOne.mockResolvedValue(period);

    const empHourly = {
      id: 'emp-pt',
      branchId: '1',
      employeeCode: 'NV01',
      fullName: 'Part-time Lễ',
      role: 'BARISTA',
      salaryType: 'HOURLY',
      hourlyRate: 30000,
      monthlySalary: 0,
      defaultAllowance: 0,
      isActive: true,
    };
    const empMonthly = {
      id: 'emp-ft',
      branchId: '1',
      employeeCode: 'NV02',
      fullName: 'Full-time Lễ',
      role: 'MANAGER',
      salaryType: 'MONTHLY',
      hourlyRate: 0,
      monthlySalary: 7800000, // 7,800,000 / (26 * 8) = 37,500 đ/h
      defaultAllowance: 0,
      isActive: true,
    };

    employeeRepo.find.mockResolvedValue([empHourly, empMonthly]);

    // Cả 2 làm 10h (8h chuẩn + 2h OT) vào Chủ nhật 2026-04-26 (trùng ngày lễ Giỗ Tổ Hùng Vương!)
    // Chứng minh: chỉ nhân 3.0x ngày lễ, KHÔNG nhân chồng thêm 2.0x cuối tuần!
    const holidayAttendances = [
      {
        id: 'att-pt',
        employeeId: 'emp-pt',
        branchId: '1',
        shiftCode: 'CA_1',
        checkInAt: new Date('2026-04-26T08:00:00+07:00'),
        checkOutAt: new Date('2026-04-26T18:00:00+07:00'),
        workingHours: 10,
        status: 'ON_TIME',
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
      },
      {
        id: 'att-ft',
        employeeId: 'emp-ft',
        branchId: '1',
        shiftCode: 'CA_1',
        checkInAt: new Date('2026-04-26T08:00:00+07:00'),
        checkOutAt: new Date('2026-04-26T18:00:00+07:00'),
        workingHours: 10,
        status: 'ON_TIME',
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
      },
    ];
    attendanceRepo.find.mockResolvedValue(holidayAttendances);

    const savedItems: any[] = [];
    itemRepo.find.mockImplementation(async () => savedItems);
    itemRepo.save.mockImplementation(async (it) => {
      savedItems.push(it);
      return it;
    });

    const res = await service.generateOrRecalculate({ branchId: '1', month: 4, year: 2026 });
    const pt = res.items.find((i) => i.employeeCode === 'NV01')!;
    const ft = res.items.find((i) => i.employeeCode === 'NV02')!;

    // Part-time: 8h chuẩn (1.0x trong basePay = 240k + 2.0x trong holidayPay = 480k = 720k) + 2h OT lễ (3.0x = 180k) = 900k
    expect(pt.holidayHours).toBe(10);
    expect(pt.basePay).toBe(240000);
    expect(pt.holidayPay).toBe(480000);
    expect(pt.otPay).toBe(180000);
    expect(pt.netSalary).toBe(900000);
    expect(pt.calculationSnapshot?.rawHolidayOtHours).toBe(2);
    expect(pt.calculationSnapshot?.rawWeekendOtHours).toBe(0); // Không nhân chồng cuối tuần!
    expect(pt.calculationSnapshot?.holidayDatesApplied).toEqual(['2026-04-26']);

    // Full-time: 1 công chuẩn = 300k + phụ trội lễ 8h * 37.5k * (3-1) = 600k + 2h OT lễ * 37.5k * 3 = 225k => 1,125,000đ
    expect(ft.holidayHours).toBe(10);
    expect(ft.basePay).toBe(300000);
    expect(ft.holidayPay).toBe(600000);
    expect(ft.otPay).toBe(225000);
    expect(ft.netSalary).toBe(1125000);
    expect(res.period.totalGross).toBe(900000 + 1125000);
  });

  // ============================================================================
  // CA 2: Đi trễ + Về sớm trong cùng 1 ca (kể cả ca đêm 22:00 -> 05:30) & giờ VN 05:30
  // ============================================================================
  it('Ca 2: computes independent lateMinutes & earlyLeaveMinutes on overnight shifts and preserves VN date at 05:30 AM', async () => {
    // Mốc 05:30 sáng VN (tức 22:30 tối hôm trước theo UTC!) không được lệch sang ngày UTC hôm trước
    const earlyMorningVn = new Date('2026-04-30T05:30:00+07:00');
    const parts = getVnDateParts(earlyMorningVn);
    expect(parts.dateKey).toBe('2026-04-30');
    expect(parts.year).toBe(2026);
    expect(parts.month).toBe(4);
    expect(parts.day).toBe(30);
    expect(parts.hour).toBe(5);
    expect(parts.minute).toBe(30);

    // Ca đêm 22:00 -> 06:00 (grace 15p), check-in 22:25 (trễ 10p sau grace), check-out 05:30 sáng hôm sau (về sớm 30p)
    const p = computeShiftPunctuality({
      shiftStartTime: '22:00',
      shiftEndTime: '06:00',
      gracePeriodMinutes: 15,
      checkInAt: '2026-12-31T22:25:00+07:00',
      checkOutAt: '2027-01-01T05:30:00+07:00',
    });
    expect(p.lateMinutes).toBe(10);
    expect(p.earlyLeaveMinutes).toBe(30);
    expect(p.status).toBe('LATE');

    // Khi tính lương, ca này bị đếm ĐỘC LẬP cả lateCount = 1 lẫn earlyLeaveCount = 1
    const { service, settingRepo, periodRepo, itemRepo, employeeRepo, attendanceRepo } =
      buildPayrollService();
    settingRepo.findOne.mockResolvedValue(
      defaultSettings({ freeLateCountPerMonth: 0, latePenaltyAmount: 20000, earlyLeavePenaltyAmount: 25000 }),
    );
    periodRepo.findOne.mockResolvedValue({
      id: 'p-night',
      branchId: '1',
      month: 12,
      year: 2026,
      status: PayrollPeriodStatus.DRAFT,
    });
    employeeRepo.find.mockResolvedValue([
      {
        id: 'emp-n',
        branchId: '1',
        employeeCode: 'NV09',
        fullName: 'Ca Đêm',
        role: 'BARISTA',
        salaryType: 'HOURLY',
        hourlyRate: 30000,
        defaultAllowance: 0,
        isActive: true,
      },
    ]);
    attendanceRepo.find.mockResolvedValue([
      {
        id: 'att-night',
        employeeId: 'emp-n',
        branchId: '1',
        shiftCode: 'CA_DEM',
        checkInAt: new Date('2026-12-31T22:25:00+07:00'),
        checkOutAt: new Date('2027-01-01T05:30:00+07:00'),
        workingHours: 7.08,
        status: p.status,
        lateMinutes: p.lateMinutes,
        earlyLeaveMinutes: p.earlyLeaveMinutes,
      },
    ]);
    const saved: any[] = [];
    itemRepo.find.mockImplementation(async () => saved);
    itemRepo.save.mockImplementation(async (it) => {
      saved.push(it);
      return it;
    });

    const res = await service.generateOrRecalculate({ branchId: '1', month: 12, year: 2026 });
    expect(res.items[0].lateCount).toBe(1);
    expect(res.items[0].earlyLeaveCount).toBe(1);
    expect(res.items[0].latePenalty).toBe(45000); // 20k trễ + 25k về sớm
  });

  // ============================================================================
  // CA 3: Mở lại kỳ CONFIRMED -> DRAFT (giữ khoản nhập tay, chặn PAID) & fixAttendanceAnomaly chặn tháng khóa
  // ============================================================================
  it('Ca 3: reopenPeriod resets CONFIRMED to DRAFT, clears snapshots, preserves manual edits on recalc, blocks PAID, and fixAnomaly blocks locked months', async () => {
    const { service, settingRepo, periodRepo, itemRepo, employeeRepo, attendanceRepo } =
      buildPayrollService();

    // 3a. Chặn mở lại khi PAID
    const paidPeriod = { id: 'p-paid', branchId: '1', month: 11, year: 2026, status: PayrollPeriodStatus.PAID };
    periodRepo.manager.transaction.mockImplementationOnce(async (cb: any) =>
      cb({ findOne: jest.fn(async () => paidPeriod) }),
    );
    await expect(
      service.reopenPeriod('p-paid', 'Muốn sửa', { role: 'ADMIN', userId: 'u1' }),
    ).rejects.toThrow('Kỳ lương đã chi trả, không thể mở lại');

    // 3b. Mở lại CONFIRMED -> DRAFT thành công, xóa snapshot
    const confirmedPeriod: any = {
      id: 'p-conf',
      branchId: '1',
      month: 12,
      year: 2026,
      status: PayrollPeriodStatus.CONFIRMED,
      confirmedAt: new Date(),
      confirmedBy: 'ADMIN',
    };
    const updateMock = jest.fn(async () => ({ affected: 1 }));
    periodRepo.manager.transaction.mockImplementationOnce(async (cb: any) =>
      cb({
        findOne: jest.fn(async () => confirmedPeriod),
        update: updateMock,
        save: jest.fn(async (_ent: any, obj: any) => obj),
      }),
    );

    const reopened = await service.reopenPeriod('p-conf', 'Chốt nhầm giữa tháng', {
      role: 'ADMIN',
      username: 'superadmin',
    });
    expect(reopened.status).toBe(PayrollPeriodStatus.DRAFT);
    expect(reopened.reopenReason).toBe('Chốt nhầm giữa tháng');
    expect(reopened.confirmedAt).toBeNull();
    expect(updateMock).toHaveBeenCalledWith(PayrollItem, { periodId: 'p-conf' }, { calculationSnapshot: null });

    // 3c. Khi tính lại sau reopen, giữ nguyên toàn bộ khoản nhập tay
    settingRepo.findOne.mockResolvedValue(defaultSettings({ requireOtApproval: true }));
    periodRepo.findOne.mockResolvedValue(reopened);
    employeeRepo.find.mockResolvedValue([
      { id: 'e1', branchId: '1', employeeCode: 'NV01', fullName: 'A', role: 'CASHIER', salaryType: 'HOURLY', hourlyRate: 30000, defaultAllowance: 300000, isActive: true },
    ]);
    attendanceRepo.find.mockResolvedValue([
      { id: 'a1', employeeId: 'e1', branchId: '1', checkInAt: new Date('2026-12-05T08:00:00+07:00'), checkOutAt: new Date('2026-12-05T18:00:00+07:00'), workingHours: 10, status: 'ON_TIME', lateMinutes: 0, earlyLeaveMinutes: 0 },
    ]);
    const existingItem = {
      id: 'it-1',
      periodId: 'p-conf',
      employeeId: 'e1',
      workDays: 1,
      approvedOtHours: 1.5,
      allowance: 450000,
      manualBonus: 200000,
      manualDeduction: 50000,
      advanceAmount: 500000,
      note: 'Tạm ứng giữa tháng',
      calculationSnapshot: null,
    };
    itemRepo.find.mockResolvedValue([existingItem]);
    itemRepo.save.mockImplementation(async (x) => x);

    const recalc = await service.generateOrRecalculate({ branchId: '1', month: 12, year: 2026 });
    expect(recalc.items[0]).toMatchObject({
      approvedOtHours: 1.5,
      allowance: 450000,
      manualBonus: 200000,
      manualDeduction: 50000,
      advanceAmount: 500000,
      note: 'Tạm ứng giữa tháng',
    });

    // 3d. fixAttendanceAnomaly chặn chuyển checkInAt sang tháng đã chốt
    attendanceRepo.findOne.mockResolvedValue({
      id: 'att-anom',
      branchId: '1',
      checkInAt: new Date('2026-12-02T08:00:00+07:00'),
      checkOutAt: null,
    });
    periodRepo.findOne
      .mockResolvedValueOnce({ status: PayrollPeriodStatus.DRAFT }) // Tháng gốc T12 chưa khóa
      .mockResolvedValueOnce({ status: PayrollPeriodStatus.CONFIRMED }); // Tháng mới T11 ĐÃ KHÓA
    await expect(
      service.fixAttendanceAnomaly('att-anom', {
        checkInAt: '2026-11-30T08:00:00+07:00',
        checkOutAt: '2026-11-30T16:00:00+07:00',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // ============================================================================
  // CA 4: payPeriod khóa pessimistic_write tạo đúng 1 Expense (COMPANY_FUND + idempotencyKey)
  // ============================================================================
  it('Ca 4: concurrent payPeriod calls serialize via pessimistic_write and create exactly 1 COMPANY_FUND PAYROLL Expense', async () => {
    const { service, periodRepo, telegramService } = buildPayrollService();

    const periodState: any = {
      id: 'period-pay-1',
      branchId: '1',
      month: 12,
      year: 2026,
      status: PayrollPeriodStatus.CONFIRMED,
      employeeCount: 4,
      totalNet: 18500000,
      expenseId: null,
    };

    const createdExpenses: any[] = [];
    let lockChain = Promise.resolve();

    periodRepo.manager.transaction.mockImplementation((cb: any) => {
      const run = lockChain.then(async () => {
        const manager = {
          findOne: jest.fn(async (entity: any) => {
            if (entity === PayrollPeriod) return periodState;
            if (entity === Expense) return createdExpenses[0] || null;
            return null;
          }),
          create: jest.fn((_entity: any, data: any) => ({ id: 'exp-uuid-1', ...data })),
          save: jest.fn(async (entity: any, obj: any) => {
            if (entity === Expense) createdExpenses.push(obj);
            return obj;
          }),
        };
        return cb(manager);
      });
      lockChain = run.then(() => undefined, () => undefined);
      return run;
    });

    const [r1, r2] = await Promise.all([
      service.payPeriod('period-pay-1', 'ADMIN_A', true, { role: 'ADMIN' }),
      service.payPeriod('period-pay-1', 'ADMIN_B', true, { role: 'ADMIN' }),
    ]);

    expect(createdExpenses).toHaveLength(1);
    expect(createdExpenses[0]).toMatchObject({
      branchId: '1',
      amount: 18500000,
      category: 'PAYROLL',
      fundingSource: 'COMPANY_FUND',
      idempotencyKey: 'payroll-period-period-pay-1',
    });
    expect(r1.period.status).toBe(PayrollPeriodStatus.PAID);
    expect(r2.period.status).toBe(PayrollPeriodStatus.PAID);
    expect(r2.expense?.id).toBe('exp-uuid-1');
    expect(telegramService.sendAdminNotification).toHaveBeenCalledTimes(1);
  });

  // ============================================================================
  // CA 5: RBAC IDOR — MANAGER CN1 bị chặn truy cập CN2 & bị chặn settings / reopen
  // ============================================================================
  it('Ca 5: blocks cross-branch IDOR by MANAGER CN1 on CN2 payroll, anomalies, exports, employees, and blocks ADMIN-only settings/reopen', async () => {
    const { service, periodRepo, itemRepo, attendanceRepo } = buildPayrollService();
    const mgrCn1 = { userId: 'm1', username: 'mgr1', role: 'MANAGER', branchId: '1' };

    // Chặn sửa settings và reopenPeriod
    await expect(service.updateSettings({ latePenaltyAmount: 50000 }, mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.reopenPeriod('p-cn1', 'Thích mở', mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    // Chặn truy cập/sửa kỳ lương & item CN2
    const periodCn2 = { id: 'p-cn2', branchId: '2', month: 12, year: 2026, status: PayrollPeriodStatus.DRAFT };
    periodRepo.findOne.mockResolvedValue(periodCn2);
    await expect(service.getPeriodDetail('p-cn2', mgrCn1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.confirmPeriod('p-cn2', 'mgr1', mgrCn1)).rejects.toBeInstanceOf(ForbiddenException);

    itemRepo.findOne.mockResolvedValue({ id: 'it-cn2', periodId: 'p-cn2' });
    await expect(service.updateItem('it-cn2', { manualBonus: 100000 }, mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    // Chặn sửa anomaly CN2
    attendanceRepo.findOne.mockResolvedValue({ id: 'att-cn2', branchId: '2', checkInAt: new Date() });
    await expect(
      service.fixAttendanceAnomaly('att-cn2', { checkOutAt: new Date().toISOString() }, mgrCn1),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Chặn xuất Excel & PDF CN2
    const exportService = new PayrollExportService(periodRepo as any, itemRepo as any);
    await expect(exportService.buildExcelBuffer('p-cn2', mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    itemRepo.findOne.mockResolvedValue({ id: 'it-cn2', period: periodCn2 });
    await expect(exportService.buildPayslipPdfBuffer('it-cn2', 'a5', mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    // Chặn sửa nhân viên CN2
    const empRepo = makeRepo();
    empRepo.findOne.mockResolvedValue({ id: 'emp-cn2', branchId: '2', employeeCode: 'NV99' });
    const empService = new EmployeeService(empRepo as any);
    await expect(empService.findOne('emp-cn2', mgrCn1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(empService.update('emp-cn2', { fullName: 'Hack' } as any, mgrCn1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // ============================================================================
  // CA 6: DB Kiosk PIN Lock (pinFailedAttempts & pinLockedUntil -> HTTP 429 sau 5 lần sai)
  // ============================================================================
  it('Ca 6: locks Kiosk PIN lookup in PostgreSQL with HTTP 429 for 15m after 5 consecutive failures and resets on valid login', async () => {
    const { service, employeeRepo, itemRepo } = buildPayrollService();

    const empState: any = {
      id: 'emp-kiosk',
      branchId: '1',
      employeeCode: 'NV01',
      fullName: 'Nguyễn Văn A',
      role: 'CASHIER',
      pinCode: '2468',
      pinFailedAttempts: 0,
      pinLockedUntil: null,
      salaryType: 'HOURLY',
      bankName: 'VCB',
      bankAccount: '1012345678',
    };

    employeeRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn(async () => empState),
    });
    employeeRepo.save.mockImplementation(async (e) => e);
    itemRepo.createQueryBuilder.mockReturnValue({
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn(async () => []),
    });

    // 4 lần sai đầu -> 400 và tăng pinFailedAttempts trong DB
    for (let i = 1; i <= 4; i++) {
      await expect(
        service.kioskLookupPayslips({ employeeCode: 'NV01', pinCode: '0000' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(empState.pinFailedAttempts).toBe(i);
      expect(empState.pinLockedUntil).toBeNull();
    }

    // Lần sai thứ 5 -> HTTP 429 và khóa 15 phút trong DB
    try {
      await service.kioskLookupPayslips({ employeeCode: 'NV01', pinCode: '0000' });
      fail('Expected HTTP 429 on 5th wrong PIN');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    expect(empState.pinFailedAttempts).toBe(5);
    expect(empState.pinLockedUntil).toBeInstanceOf(Date);
    expect(empState.pinLockedUntil.getTime()).toBeGreaterThan(Date.now() + 14 * 60 * 1000);

    // Kể cả nhập ĐÚNG PIN khi đang bị khóa vẫn phải trả 429
    try {
      await service.kioskLookupPayslips({ employeeCode: 'NV01', pinCode: '2468' });
      fail('Expected HTTP 429 while locked');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }

    // Hết thời gian khóa -> nhập đúng PIN -> thành công và reset bộ đếm về 0 trong DB
    empState.pinLockedUntil = new Date(Date.now() - 1000);
    const ok = await service.kioskLookupPayslips({ employeeCode: 'NV01', pinCode: '2468' });
    expect(ok.employee.employeeCode).toBe('NV01');
    expect(ok.employee.bankAccountMasked).toBe('******5678');
    expect(empState.pinFailedAttempts).toBe(0);
    expect(empState.pinLockedUntil).toBeNull();
  });
});
