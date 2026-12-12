import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { VoucherService } from './voucher.service';

@Controller('vouchers')
export class VoucherController {
  constructor(private readonly voucherService: VoucherService) {}

  @Get()
  findAllHttp(
    @Query('branchId') branchId?: string,
    @Query('customerId') customerId?: string,
    @Query('includePersonal') includePersonal?: string,
  ) {
    return this.voucherService.findAll(branchId, customerId, includePersonal === 'true');
  }

  @Post()
  createHttp(@Body() body: any) {
    return this.voucherService.create(body);
  }

  @Put(':id')
  updateHttp(@Param('id') id: string, @Body() body: any) {
    return this.voucherService.update(id, body);
  }

  @Patch(':id/toggle')
  toggleHttp(@Param('id') id: string) {
    return this.voucherService.toggleActive(id);
  }

  @Delete(':id')
  removeHttp(@Param('id') id: string) {
    return this.voucherService.remove(id);
  }

  @Post('validate')
  validateHttp(
    @Body() body: { code: string; subtotal: number; branchId?: string; customerId?: string },
  ) {
    return this.voucherService.validateVoucher(
      body?.code,
      body?.subtotal,
      body?.branchId,
      body?.customerId,
    );
  }

  // --- RabbitMQ RPC Patterns ---
  @MessagePattern('get_vouchers')
  getVouchersRpc(
    @Payload() data?: { branchId?: string; customerId?: string; includePersonal?: boolean },
  ) {
    return this.voucherService.findAll(
      data?.branchId,
      data?.customerId,
      Boolean(data?.includePersonal),
    );
  }

  @MessagePattern('create_voucher')
  async createVoucherRpc(@Payload() dto: any) {
    try {
      return await this.voucherService.create(dto);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern('update_voucher')
  async updateVoucherRpc(@Payload() data: { id: string; dto: any }) {
    try {
      return await this.voucherService.update(data.id, data.dto);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern('toggle_voucher')
  async toggleVoucherRpc(@Payload() data: { id: string }) {
    try {
      return await this.voucherService.toggleActive(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 404, message: err?.message });
    }
  }

  @MessagePattern('delete_voucher')
  async deleteVoucherRpc(@Payload() data: { id: string }) {
    try {
      return await this.voucherService.remove(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 404, message: err?.message });
    }
  }

  @MessagePattern('validate_voucher')
  async validateVoucherRpc(
    @Payload() data: { code: string; subtotal: number; branchId?: string; customerId?: string },
  ) {
    try {
      return await this.voucherService.validateVoucher(
        data?.code,
        data?.subtotal,
        data?.branchId,
        data?.customerId,
      );
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }
}
