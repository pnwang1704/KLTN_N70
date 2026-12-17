import { Controller, Get, Post, Patch, Put, Param, Body, Query, Res, Headers } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { Response } from 'express';
import { PayrollService } from './payroll.service';
import { PayrollExportService } from './payroll-export.service';
import { ActorContext } from '../common/types/actor.type';

@Controller('payroll')
export class PayrollController {
  constructor(
    private readonly payrollService: PayrollService,
    private readonly exportService: PayrollExportService,
  ) {}

  private extractHttpActor(headers?: Record<string, any>, fallback?: ActorContext): ActorContext | undefined {
    if (fallback && (fallback.role || fallback.branchId || fallback.userId)) return fallback;
    if (!headers) return undefined;
    const role = headers['x-actor-role'];
    const branchId = headers['x-actor-branch-id'];
    const userId = headers['x-actor-user-id'];
    if (!role && !branchId && !userId) return undefined;
    return {
      role: role ? String(role) : undefined,
      branchId: branchId ? String(branchId) : null,
      userId: userId ? String(userId) : undefined,
    };
  }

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
  updateSettingsHttp(@Body() body: any, @Headers() headers?: Record<string, any>) {
    const { actor, ...dto } = body || {};
    return this.payrollService.updateSettings(dto, this.extractHttpActor(headers, actor));
  }

  @Get('periods')
  listPeriodsHttp(
    @Query('branchId') branchId?: string,
    @Query('year') year?: string,
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.listPeriods(
      { branchId, year: year ? Number(year) : undefined },
      this.extractHttpActor(headers),
    );
  }

  @Get('periods/:id')
  getPeriodDetailHttp(@Param('id') id: string, @Headers() headers?: Record<string, any>) {
    return this.payrollService.getPeriodDetail(id, this.extractHttpActor(headers));
  }

  @Post('periods/generate')
  generateHttp(
    @Body() body: { branchId: string; month: number; year: number; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.generateOrRecalculate(
      body,
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Patch('items/:itemId')
  updateItemHttp(
    @Param('itemId') itemId: string,
    @Body() body: any,
    @Headers() headers?: Record<string, any>,
  ) {
    const { actor, ...dto } = body || {};
    return this.payrollService.updateItem(itemId, dto, this.extractHttpActor(headers, actor));
  }

  @Post('periods/:id/confirm')
  confirmHttp(
    @Param('id') id: string,
    @Body() body: { confirmedBy?: string; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.confirmPeriod(
      id,
      body?.confirmedBy || 'ADMIN',
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Post('periods/:id/reopen')
  reopenHttp(
    @Param('id') id: string,
    @Body() body: { reason: string; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.reopenPeriod(
      id,
      body?.reason || '',
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Post('periods/:id/pay')
  payHttp(
    @Param('id') id: string,
    @Body() body: { paidBy?: string; createExpense?: boolean; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.payPeriod(
      id,
      body?.paidBy || 'ADMIN',
      body?.createExpense !== false,
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Patch('anomalies/:attendanceId/fix')
  fixAnomalyHttp(
    @Param('attendanceId') attendanceId: string,
    @Body() body: { checkInAt?: string; checkOutAt: string; status?: string; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.fixAttendanceAnomaly(
      attendanceId,
      body,
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Patch('anomalies/:attendanceId/reject')
  rejectAnomalyHttp(
    @Param('attendanceId') attendanceId: string,
    @Body() body: { reason?: string; actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.rejectAttendanceAnomaly(
      attendanceId,
      body?.reason,
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Post('periods/:id/notify-anomalies')
  notifyAnomaliesHttp(
    @Param('id') id: string,
    @Body() body?: { actor?: ActorContext },
    @Headers() headers?: Record<string, any>,
  ) {
    return this.payrollService.notifyPeriodAnomaliesToTelegram(
      id,
      this.extractHttpActor(headers, body?.actor),
    );
  }

  @Post('kiosk/lookup')
  kioskLookupHttp(@Body() body: { employeeCode: string; pinCode: string; branchId?: string }) {
    return this.payrollService.kioskLookupPayslips(body);
  }

  @Get('periods/:id/export/excel')
  async exportExcelHttp(
    @Param('id') id: string,
    @Res() res: Response,
    @Headers() headers?: Record<string, any>,
  ) {
    const { filename, buffer } = await this.exportService.buildExcelBuffer(
      id,
      this.extractHttpActor(headers),
    );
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
    @Headers() headers?: Record<string, any>,
  ) {
    const fmt = format === 'thermal' ? 'thermal' : 'a5';
    const { filename, buffer } = await this.exportService.buildPayslipPdfBuffer(
      itemId,
      fmt,
      this.extractHttpActor(headers),
    );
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
  updateSettingsRpc(@Payload() data: any) {
    const { actor, ...body } = data || {};
    return this.wrapRpc(() => this.payrollService.updateSettings(body, actor));
  }

  @MessagePattern({ cmd: 'list_payroll_periods' })
  listPeriodsRpc(@Payload() data: { branchId?: string; year?: number; actor?: ActorContext }) {
    return this.wrapRpc(() => this.payrollService.listPeriods(data || {}, data?.actor));
  }

  @MessagePattern({ cmd: 'get_payroll_period_detail' })
  getPeriodDetailRpc(@Payload() data: { id: string; actor?: ActorContext }) {
    return this.wrapRpc(() => this.payrollService.getPeriodDetail(data.id, data.actor));
  }

  @MessagePattern({ cmd: 'generate_payroll_period' })
  generateRpc(
    @Payload() data: { branchId: string; month: number; year: number; actor?: ActorContext },
  ) {
    return this.wrapRpc(() => this.payrollService.generateOrRecalculate(data, data?.actor));
  }

  @MessagePattern({ cmd: 'update_payroll_item' })
  updateItemRpc(@Payload() data: { itemId: string; body: any; actor?: ActorContext }) {
    return this.wrapRpc(() =>
      this.payrollService.updateItem(data.itemId, data.body || {}, data.actor),
    );
  }

  @MessagePattern({ cmd: 'confirm_payroll_period' })
  confirmRpc(@Payload() data: { id: string; confirmedBy?: string; actor?: ActorContext }) {
    return this.wrapRpc(() =>
      this.payrollService.confirmPeriod(data.id, data.confirmedBy || 'ADMIN', data.actor),
    );
  }

  @MessagePattern({ cmd: 'reopen_payroll_period' })
  reopenRpc(@Payload() data: { id: string; reason: string; actor?: ActorContext }) {
    return this.wrapRpc(() =>
      this.payrollService.reopenPeriod(data.id, data.reason || '', data.actor),
    );
  }

  @MessagePattern({ cmd: 'pay_payroll_period' })
  payRpc(
    @Payload() data: { id: string; paidBy?: string; createExpense?: boolean; actor?: ActorContext },
  ) {
    return this.wrapRpc(() =>
      this.payrollService.payPeriod(
        data.id,
        data.paidBy || 'ADMIN',
        data.createExpense !== false,
        data.actor,
      ),
    );
  }

  @MessagePattern({ cmd: 'fix_attendance_anomaly' })
  fixAnomalyRpc(
    @Payload()
    data: {
      attendanceId: string;
      checkInAt?: string;
      checkOutAt: string;
      status?: string;
      actor?: ActorContext;
    },
  ) {
    return this.wrapRpc(() =>
      this.payrollService.fixAttendanceAnomaly(
        data.attendanceId,
        {
          checkInAt: data.checkInAt,
          checkOutAt: data.checkOutAt,
          status: data.status,
        },
        data.actor,
      ),
    );
  }

  @MessagePattern({ cmd: 'reject_attendance_anomaly' })
  rejectAnomalyRpc(
    @Payload() data: { attendanceId: string; reason?: string; actor?: ActorContext },
  ) {
    return this.wrapRpc(() =>
      this.payrollService.rejectAttendanceAnomaly(data.attendanceId, data.reason, data.actor),
    );
  }

  @MessagePattern({ cmd: 'notify_payroll_anomalies' })
  notifyAnomaliesRpc(@Payload() data: { id: string; actor?: ActorContext }) {
    return this.wrapRpc(() =>
      this.payrollService.notifyPeriodAnomaliesToTelegram(data.id, data.actor),
    );
  }

  @MessagePattern({ cmd: 'kiosk_lookup_payslips' })
  kioskLookupRpc(@Payload() data: { employeeCode: string; pinCode: string; branchId?: string }) {
    return this.wrapRpc(() => this.payrollService.kioskLookupPayslips(data));
  }

  @MessagePattern({ cmd: 'export_payroll_excel' })
  exportExcelRpc(@Payload() data: { id: string; actor?: ActorContext }) {
    return this.wrapRpc(async () => {
      const { filename, buffer } = await this.exportService.buildExcelBuffer(data.id, data.actor);
      return { filename, base64: buffer.toString('base64') };
    });
  }

  @MessagePattern({ cmd: 'export_payslip_pdf' })
  exportPdfRpc(@Payload() data: { itemId: string; format?: string; actor?: ActorContext }) {
    return this.wrapRpc(async () => {
      const fmt = data.format === 'thermal' ? 'thermal' : 'a5';
      const { filename, buffer, employeeId } = await this.exportService.buildPayslipPdfBuffer(
        data.itemId,
        fmt,
        data.actor,
      );
      return { filename, base64: buffer.toString('base64'), employeeId };
    });
  }
}
