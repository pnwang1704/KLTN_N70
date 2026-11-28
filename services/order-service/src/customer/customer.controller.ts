import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { CustomerService } from './customer.service';
import { TelegramLoyaltyService } from './telegram-loyalty.service';

@Controller('customers')
export class CustomerController {
  constructor(
    private readonly customerService: CustomerService,
    private readonly telegramService: TelegramLoyaltyService,
  ) {}

  // --- HTTP REST ---
  @Get('loyalty-settings')
  getSettingsHttp() {
    return this.customerService.getSettings();
  }

  @Put('loyalty-settings')
  updateSettingsHttp(@Body() body: any) {
    return this.customerService.updateSettings(body);
  }

  @Get('telegram-info')
  getTelegramInfoHttp() {
    return this.telegramService.getBotInfo();
  }

  @Get('lookup')
  lookupByPhoneHttp(@Query('phone') phone: string) {
    return this.customerService.findByPhone(phone);
  }

  @Get()
  findAllHttp(@Query('search') search?: string) {
    return this.customerService.findAll(search);
  }

  @Get(':id')
  findByIdHttp(@Param('id') id: string) {
    return this.customerService.findById(id);
  }

  @Get(':id/points')
  getPointsHttp(@Param('id') id: string) {
    return this.customerService.getPointHistory(id);
  }

  @Post()
  createHttp(@Body() body: any) {
    return this.customerService.create(body);
  }

  @Patch(':id')
  updateHttp(@Param('id') id: string, @Body() body: any) {
    return this.customerService.update(id, body);
  }

  @Post(':id/redeem')
  redeemHttp(@Param('id') id: string, @Body() body: { packageId: string }) {
    return this.customerService.redeemVoucher(id, body.packageId);
  }

  // --- RABBITMQ RPC ---
  private wrapRpc<T>(fn: () => Promise<T>): Promise<T> {
    return fn().catch((err: any) => {
      throw new RpcException(
        err?.response || { statusCode: err?.status || 400, message: err?.message },
      );
    });
  }

  @MessagePattern({ cmd: 'get_loyalty_settings' })
  getSettingsRpc() {
    return this.wrapRpc(() => this.customerService.getSettings());
  }

  @MessagePattern({ cmd: 'update_loyalty_settings' })
  updateSettingsRpc(@Payload() body: any) {
    return this.wrapRpc(() => this.customerService.updateSettings(body));
  }

  @MessagePattern({ cmd: 'get_telegram_bot_info' })
  getTelegramInfoRpc() {
    return this.telegramService.getBotInfo();
  }

  @MessagePattern({ cmd: 'telegram_webhook_update' })
  handleTelegramWebhookRpc(@Payload() update: any) {
    return this.telegramService.handleWebhookUpdate(update);
  }

  @MessagePattern({ cmd: 'get_customers' })
  findAllRpc(@Payload() data?: { search?: string }) {
    return this.wrapRpc(() => this.customerService.findAll(data?.search));
  }

  @MessagePattern({ cmd: 'lookup_customer_phone' })
  lookupByPhoneRpc(@Payload() data: { phone: string }) {
    return this.wrapRpc(() => this.customerService.findByPhone(data?.phone));
  }

  @MessagePattern({ cmd: 'get_customer_by_id' })
  findByIdRpc(@Payload() data: { id: string }) {
    return this.wrapRpc(() => this.customerService.findById(data.id));
  }

  @MessagePattern({ cmd: 'get_customer_points' })
  getPointsRpc(@Payload() data: { id: string }) {
    return this.wrapRpc(() => this.customerService.getPointHistory(data.id));
  }

  @MessagePattern({ cmd: 'create_customer' })
  createRpc(@Payload() body: any) {
    return this.wrapRpc(() => this.customerService.create(body));
  }

  @MessagePattern({ cmd: 'update_customer' })
  updateRpc(@Payload() data: { id: string; body: any }) {
    return this.wrapRpc(() => this.customerService.update(data.id, data.body || {}));
  }

  @MessagePattern({ cmd: 'redeem_customer_voucher' })
  redeemRpc(@Payload() data: { id: string; packageId: string }) {
    return this.wrapRpc(() => this.customerService.redeemVoucher(data.id, data.packageId));
  }
}
