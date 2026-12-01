import { Controller, Post, Body, Inject, Headers, UnauthorizedException } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { PaymentService } from './payment.service';
import { Public } from './common/decorators/public.decorator';

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Public()
  @Post('payos/create')
  async createPayOSPayment(
    @Body() body: { orderId: string; orderCode: number; totalAmount: number; returnUrl?: string; cancelUrl?: string }
  ) {
    return this.paymentService.createPaymentLink(body);
  }

  @Public()
  @Post('payos/status')
  async checkPayOSStatus(
    @Body() body: { orderCode: number }
  ) {
    return this.paymentService.checkPaymentStatus(body.orderCode);
  }
}

@Controller('webhooks')
export class WebhookController {
  constructor(
    private readonly paymentService: PaymentService,
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
  ) {}

  @Public()
  @Post('payos')
  async handlePayOSWebhook(@Body() body: any) {
    return this.paymentService.handleWebhook(body);
  }

  @Public()
  @Post('telegram')
  async handleTelegramWebhook(
    @Body() body: any,
    @Headers('x-telegram-bot-api-secret-token') secretHeader?: string,
  ) {
    const expectedSecret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    if (expectedSecret && secretHeader !== expectedSecret) {
      throw new UnauthorizedException('Invalid Telegram webhook secret token');
    }
    return firstValueFrom(
      this.orderClient.send({ cmd: 'telegram_webhook_update' }, body).pipe(timeout(10000)),
    );
  }
}
