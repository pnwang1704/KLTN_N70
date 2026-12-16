import { Controller, Get, Post, Patch, Put, Param, Body, Query, Res } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { Response } from 'express';
import { PayrollService } from './payroll.service';
import { PayrollExportService } from './payroll-export.service';

@Controller('payroll')
export class PayrollController {
  constructor(
    private readonly payrollService: PayrollService,
    private readonly exportService: PayrollExportService,
  ) {}

  private wrapRpc<T>(fn: () => Promise<T>): Promise<T> {
    return fn().catch((err: any) => {
      const statusCode =
        typeof err?.getStatus === 'function'
          ? err.getStatus()
          : err?.status || err?.response?.statusCode || 400;
      const message =
        typeof err?.response === 'string'
          ? err.response
          : err?.response?.message || err?.message || 'Payroll error';
      throw new RpcException({ statusCode, message });
    });
  }

  // --- HTTP REST ---
  @Get('settings')
  getSettingsHttp() {
    return this.payrollService.getSettings();
  }

  @Put('settings')
  updateSettingsHttp(@Body() body: any) {
    return this.payrollService.updateSettings(body);
  }

  @Get('periods')
  listPeriodsHttp(@Query('branchId') branchId?: string, @Query('year') year?: string) {
    return this.payrollService.listPeriods({
      branchId,
      year: year ? Number(year) : undefined,
    });
  }

  @Get('periods/:id')
  getPeriodDetailHttp(@Param('id') id: string) {
    return this.payrollService.getPeriodDetail(id);
  }

  @Post('periods/generate')
  generateHttp(@Body() body: { branchId: string; month: number; year: number }) {
    return this.payrollService.generateOrRecalculate(body);
  }

  @Patch('items/:itemId')
  updateItemHttp(@Param('itemId') itemId: string, @Body() body: any) {
    return this.payrollService.updateItem(itemId, body);
  }

  @Post('periods/:id/confirm')
  confirmHttp(@Param('id') id: string, @Body() body: { confirmedBy?: string }) {
    return this.payrollService.confirmPeriod(id, body?.confirmedBy || 'ADMIN');
  }

  @Post('periods/:id/pay')
  payHttp(@Param('id') id: string, @Body() body: { paidBy?: string; createExpense?: boolean }) {
    return this.payrollService.payPeriod(
      id,
      body?.paidBy || 'ADMIN',
      body?.createExpense !== false,
    );
  }

  @Patch('anomalies/:attendanceId/fix')
  fixAnomalyHttp(
    @Param('attendanceId') attendanceId: string,
    @Body() body: { checkInAt?: string; checkOutAt: string; status?: string },
  ) {
    return this.payrollService.fixAttendanceAnomaly(attendanceId, body);
  }

  @Post('kiosk/lookup')
  kioskLookupHttp(@Body() body: { employeeCode: string; pinCode: string; branchId?: string }) {
    return this.payrollService.kioskLookupPayslips(body);
  }

  @Get('periods/:id/export/excel')
  async exportExcelHttp(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } = await this.exportService.buildExcelBuffer(id);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('items/:itemId/export/pdf')
  async exportPdfHttp(
    @Param('itemId') itemId: string,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    const fmt = format === 'thermal' ? 'thermal' : 'a5';
    const { filename, buffer } = await this.exportService.buildPayslipPdfBuffer(itemId, fmt);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  // --- RABBITMQ RPC ---
  @MessagePattern({ cmd: 'get_payroll_settings' })
  getSettingsRpc() {
    return this.wrapRpc(() => this.payrollService.getSettings());
  }

  @MessagePattern({ cmd: 'update_payroll_settings' })
  updateSettingsRpc(@Payload() body: any) {
    return this.wrapRpc(() => this.payrollService.updateSettings(body));
  }

  @MessagePattern({ cmd: 'list_payroll_periods' })
  listPeriodsRpc(@Payload() data: { branchId?: string; year?: number }) {
    return this.wrapRpc(() => this.payrollService.listPeriods(data || {}));
  }

  @MessagePattern({ cmd: 'get_payroll_period_detail' })
  getPeriodDetailRpc(@Payload() data: { id: string }) {
    return this.wrapRpc(() => this.payrollService.getPeriodDetail(data.id));
  }

  @MessagePattern({ cmd: 'generate_payroll_period' })
  generateRpc(@Payload() data: { branchId: string; month: number; year: number }) {
    return this.wrapRpc(() => this.payrollService.generateOrRecalculate(data));
  }

  @MessagePattern({ cmd: 'update_payroll_item' })
  updateItemRpc(@Payload() data: { itemId: string; body: any }) {
    return this.wrapRpc(() => this.payrollService.updateItem(data.itemId, data.body || {}));
  }

  @MessagePattern({ cmd: 'confirm_payroll_period' })
  confirmRpc(@Payload() data: { id: string; confirmedBy?: string }) {
    return this.wrapRpc(() => this.payrollService.confirmPeriod(data.id, data.confirmedBy || 'ADMIN'));
  }

  @MessagePattern({ cmd: 'pay_payroll_period' })
  payRpc(@Payload() data: { id: string; paidBy?: string; createExpense?: boolean }) {
    return this.wrapRpc(() =>
      this.payrollService.payPeriod(data.id, data.paidBy || 'ADMIN', data.createExpense !== false),
    );
  }

  @MessagePattern({ cmd: 'fix_attendance_anomaly' })
  fixAnomalyRpc(@Payload() data: { attendanceId: string; checkInAt?: string; checkOutAt: string; status?: string }) {
    return this.wrapRpc(() =>
      this.payrollService.fixAttendanceAnomaly(data.attendanceId, {
        checkInAt: data.checkInAt,
        checkOutAt: data.checkOutAt,
        status: data.status,
      }),
    );
  }

  @MessagePattern({ cmd: 'kiosk_lookup_payslips' })
  kioskLookupRpc(@Payload() data: { employeeCode: string; pinCode: string; branchId?: string }) {
    return this.wrapRpc(() => this.payrollService.kioskLookupPayslips(data));
  }

  @MessagePattern({ cmd: 'export_payroll_excel' })
  exportExcelRpc(@Payload() data: { id: string }) {
    return this.wrapRpc(async () => {
      const { filename, buffer } = await this.exportService.buildExcelBuffer(data.id);
      return { filename, base64: buffer.toString('base64') };
    });
  }

  @MessagePattern({ cmd: 'export_payslip_pdf' })
  exportPdfRpc(@Payload() data: { itemId: string; format?: string }) {
    return this.wrapRpc(async () => {
      const fmt = data.format === 'thermal' ? 'thermal' : 'a5';
      const { filename, buffer, employeeId } = await this.exportService.buildPayslipPdfBuffer(
        data.itemId,
        fmt,
      );
      return { filename, base64: buffer.toString('base64'), employeeId };
    });
  }
}
