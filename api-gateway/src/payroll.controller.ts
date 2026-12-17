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
import {
  ReopenPayrollDto,
  RejectAnomalyDto,
  UpdatePayrollSettingsDto,
} from './dto/payroll.dto';

@Controller('payroll')
export class PayrollController {
  constructor(
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
    private readonly jwtService: JwtService,
  ) {}

  private buildActor(req: any) {
    return {
      userId: req?.user?.sub || req?.user?.id,
      username: req?.user?.username || req?.user?.name || req?.user?.sub,
      role: req?.user?.role,
      branchId: req?.user?.branchId ? String(req.user.branchId) : null,
    };
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('settings')
  getSettings() {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_payroll_settings' }, {}).pipe(timeout(8000)),
    );
  }

  // Chỉ ADMIN được chỉnh sửa chính sách lương & danh sách ngày lễ toàn chuỗi
  @Roles('ADMIN')
  @Put('settings')
  updateSettings(@Req() req: any, @Body() dto: UpdatePayrollSettingsDto) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'update_payroll_settings' }, { ...dto, actor: this.buildActor(req) })
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('periods')
  listPeriods(
    @Req() req: any,
    @Query('branchId') branchId?: string,
    @Query('year') year?: string,
  ) {
    const actor = this.buildActor(req);
    const scopedBranchId =
      actor.role === 'MANAGER' && actor.branchId ? actor.branchId : branchId;
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'list_payroll_periods' },
          { branchId: scopedBranchId, year: year ? Number(year) : undefined, actor },
        )
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('periods/:id')
  getPeriodDetail(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'get_payroll_period_detail' }, { id, actor: this.buildActor(req) })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/generate')
  generatePeriod(
    @Req() req: any,
    @Body() body: { branchId: string; month: number; year: number },
  ) {
    const actor = this.buildActor(req);
    const scopedBranchId =
      actor.role === 'MANAGER' && actor.branchId ? actor.branchId : body.branchId;
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'generate_payroll_period' },
          { ...body, branchId: scopedBranchId, actor },
        )
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('items/:itemId')
  updateItem(@Req() req: any, @Param('itemId') itemId: string, @Body() body: any) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'update_payroll_item' }, { itemId, body, actor: this.buildActor(req) })
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/:id/confirm')
  confirmPeriod(@Param('id') id: string, @Req() req: any) {
    const actor = this.buildActor(req);
    const confirmedBy = actor.username || actor.userId || 'ADMIN';
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'confirm_payroll_period' }, { id, confirmedBy, actor })
        .pipe(timeout(10000)),
    );
  }

  // Chỉ ADMIN được phép mở lại kỳ lương CONFIRMED -> DRAFT (bắt buộc nhập lý do)
  @Roles('ADMIN')
  @Post('periods/:id/reopen')
  reopenPeriod(@Param('id') id: string, @Body() dto: ReopenPayrollDto, @Req() req: any) {
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'reopen_payroll_period' },
          { id, reason: dto.reason, actor: this.buildActor(req) },
        )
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
    const actor = this.buildActor(req);
    const paidBy = actor.username || actor.userId || 'ADMIN';
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'pay_payroll_period' },
          { id, paidBy, createExpense: body?.createExpense !== false, actor },
        )
        .pipe(timeout(12000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('anomalies/:attendanceId/fix')
  fixAnomaly(
    @Req() req: any,
    @Param('attendanceId') attendanceId: string,
    @Body() body: { checkInAt?: string; checkOutAt: string; status?: string },
  ) {
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'fix_attendance_anomaly' },
          { attendanceId, ...body, actor: this.buildActor(req) },
        )
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('anomalies/:attendanceId/reject')
  rejectAnomaly(
    @Req() req: any,
    @Param('attendanceId') attendanceId: string,
    @Body() dto: RejectAnomalyDto,
  ) {
    return firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'reject_attendance_anomaly' },
          { attendanceId, reason: dto?.reason, actor: this.buildActor(req) },
        )
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('periods/:id/notify-anomalies')
  notifyAnomalies(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'notify_payroll_anomalies' }, { id, actor: this.buildActor(req) })
        .pipe(timeout(10000)),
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
  async exportExcel(@Req() req: any, @Param('id') id: string, @Res() res: Response) {
    const result = await firstValueFrom(
      this.orderClient
        .send({ cmd: 'export_payroll_excel' }, { id, actor: this.buildActor(req) })
        .pipe(timeout(20000)),
    );
    const buffer = Buffer.from(result.base64, 'base64');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(buffer);
  }

  // Xuất phiếu lương PDF A5 hoặc in nhiệt 80mm (chỉ cho ADMIN/MANAGER đúng chi nhánh qua Bearer JWT hoặc đúng chủ phiếu qua kioskToken 5 phút)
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
    let adminActor: any = undefined;
    let kioskEmployeeId: string | null = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded: any = this.jwtService.verify(authHeader.slice(7).trim());
        if (decoded?.role === 'ADMIN' || decoded?.role === 'MANAGER') {
          isAuthorizedAdmin = true;
          adminActor = {
            userId: decoded.sub || decoded.id,
            username: decoded.username || decoded.name,
            role: decoded.role,
            branchId: decoded.branchId ? String(decoded.branchId) : null,
          };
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
      throw new UnauthorizedException(
        'Vui lòng đăng nhập Quản trị hoặc xác thực PIN Kiosk để tải phiếu lương',
      );
    }

    const result = await firstValueFrom(
      this.orderClient
        .send(
          { cmd: 'export_payslip_pdf' },
          {
            itemId,
            format: format === 'thermal' ? 'thermal' : 'a5',
            actor: isAuthorizedAdmin ? adminActor : undefined,
          },
        )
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
