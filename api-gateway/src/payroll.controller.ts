import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Param,
  Body,
  Query,
  Inject,
  Req,
  Res,
  Headers,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { JwtService } from '@nestjs/jwt';
import { firstValueFrom, timeout } from 'rxjs';
import type { Response } from 'express';
import { Public } from './common/decorators/public.decorator';
import { Roles } from './common/decorators/roles.decorator';

@Controller('payroll')
export class PayrollController {
  constructor(
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
    private readonly jwtService: JwtService,
  ) {}

  @Roles('ADMIN', 'MANAGER')
  @Get('settings')
  getSettings() {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_payroll_settings' }, {}).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('settings')
  updateSettings(@Body() body: any) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'update_payroll_settings' }, body).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('periods')
  listPeriods(
    @Req() req: any,
    @Query('branchId') branchId?: string,
    @Query('year') year?: string,
  ) {
    // Khóa đa chi nhánh: MANAGER chỉ được xem bảng lương chi nhánh của mình
    const scopedBranchId =
      req.user?.role === 'MANAGER' && req.user?.branchId
        ? String(req.user.branchId)
        : branchId;
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'list_payroll_periods' },
          { branchId: scopedBranchId, year: year ? Number(year) : undefined },
        )
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('periods/:id')
  getPeriodDetail(@Param('id') id: string) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_payroll_period_detail' }, { id }).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/generate')
  generatePeriod(
    @Req() req: any,
    @Body() body: { branchId: string; month: number; year: number },
  ) {
    const scopedBranchId =
      req.user?.role === 'MANAGER' && req.user?.branchId
        ? String(req.user.branchId)
        : body.branchId;
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'generate_payroll_period' }, { ...body, branchId: scopedBranchId })
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('items/:itemId')
  updateItem(@Param('itemId') itemId: string, @Body() body: any) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'update_payroll_item' }, { itemId, body }).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/:id/confirm')
  confirmPeriod(@Param('id') id: string, @Req() req: any) {
    const confirmedBy = req.user?.username || req.user?.sub || req.user?.id || 'ADMIN';
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'confirm_payroll_period' }, { id, confirmedBy })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/:id/pay')
  payPeriod(
    @Param('id') id: string,
    @Body() body: { createExpense?: boolean },
    @Req() req: any,
  ) {
    const paidBy = req.user?.username || req.user?.sub || req.user?.id || 'ADMIN';
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'pay_payroll_period' },
          { id, paidBy, createExpense: body?.createExpense !== false },
        )
        .pipe(timeout(12000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('anomalies/:attendanceId/fix')
  fixAnomaly(
    @Param('attendanceId') attendanceId: string,
    @Body() body: { checkInAt?: string; checkOutAt: string; status?: string },
  ) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'fix_attendance_anomaly' }, { attendanceId, ...body })
        .pipe(timeout(8000)),
    );
  }

  // Kiosk xem phiếu lương bằng Mã NV + PIN (trả kèm kioskToken ngắn hạn 5 phút để tải PDF bảo mật)
  @Public()
  @Post('kiosk/lookup')
  async kioskLookup(@Body() body: { employeeCode: string; pinCode: string; branchId?: string }) {
    const result = await firstValueFrom(
      this.orderClient.send({ cmd: 'kiosk_lookup_payslips' }, body).pipe(timeout(8000)),
    );
    const kioskToken = this.jwtService.sign(
      { sub: result.employee.id, scope: 'KIOSK_PAYSLIP' },
      { expiresIn: '5m' },
    );
    return { ...result, kioskToken };
  }

  // Xuất file Excel (.xlsx) chuẩn công thức =SUM(...)
  @Roles('ADMIN', 'MANAGER')
  @Get('periods/:id/export/excel')
  async exportExcel(@Param('id') id: string, @Res() res: Response) {
    const result = await firstValueFrom(
      this.orderClient.send({ cmd: 'export_payroll_excel' }, { id }).pipe(timeout(20000)),
    );
    const buffer = Buffer.from(result.base64, 'base64');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(buffer);
  }

  // Xuất phiếu lương PDF A5 hoặc in nhiệt 80mm (chỉ cho ADMIN/MANAGER qua Bearer JWT hoặc đúng chủ phiếu qua kioskToken 5 phút)
  @Public()
  @Get('items/:itemId/export/pdf')
  async exportPdf(
    @Param('itemId') itemId: string,
    @Query('format') format: string,
    @Query('kioskToken') kioskToken: string | undefined,
    @Headers('authorization') authHeader: string | undefined,
    @Res() res: Response,
  ) {
    let isAuthorizedAdmin = false;
    let kioskEmployeeId: string | null = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded: any = this.jwtService.verify(authHeader.slice(7).trim());
        if (decoded?.role === 'ADMIN' || decoded?.role === 'MANAGER') {
          isAuthorizedAdmin = true;
        }
      } catch {}
    }

    if (!isAuthorizedAdmin && kioskToken) {
      try {
        const decoded: any = this.jwtService.verify(kioskToken.trim());
        if (decoded?.scope === 'KIOSK_PAYSLIP' && decoded?.sub) {
          kioskEmployeeId = String(decoded.sub);
        }
      } catch {}
    }

    if (!isAuthorizedAdmin && !kioskEmployeeId) {
      throw new UnauthorizedException('Vui lòng đăng nhập Quản trị hoặc xác thực PIN Kiosk để tải phiếu lương');
    }

    const result = await firstValueFrom(
      this.orderClient
        .send({ cmd: 'export_payslip_pdf' }, { itemId, format: format === 'thermal' ? 'thermal' : 'a5' })
        .pipe(timeout(20000)),
    );

    if (!isAuthorizedAdmin && kioskEmployeeId !== String(result.employeeId)) {
      throw new ForbiddenException('Bạn không có quyền tải phiếu lương của nhân viên khác');
    }

    const buffer = Buffer.from(result.base64, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(buffer);
  }
}
