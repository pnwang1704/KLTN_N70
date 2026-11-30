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
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { Public } from './common/decorators/public.decorator';
import { Roles } from './common/decorators/roles.decorator';

@Controller('customers')
export class CustomerController {
  constructor(
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
  ) {}

  @Public()
  @Get('loyalty-settings')
  getSettings() {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_loyalty_settings' }, {}).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('loyalty-settings')
  updateSettings(@Body() body: any) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'update_loyalty_settings' }, body).pipe(timeout(10000)),
    );
  }

  @Public()
  @Get('telegram-info')
  getTelegramInfo() {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_telegram_bot_info' }, {}).pipe(timeout(5000)),
    );
  }

  @Public()
  @Get('lookup')
  lookupByPhone(@Query('phone') phone: string) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'lookup_customer_phone' }, { phone }).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER', 'CASHIER', 'STAFF')
  @Get()
  findAll(@Query('search') search?: string) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_customers' }, { search }).pipe(timeout(8000)),
    );
  }

  @Public()
  @Get(':id')
  findById(@Param('id') id: string) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_customer_by_id' }, { id }).pipe(timeout(8000)),
    );
  }

  @Public()
  @Get(':id/points')
  getPoints(@Param('id') id: string) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'get_customer_points' }, { id }).pipe(timeout(8000)),
    );
  }

  @Public()
  @Post()
  create(@Body() body: any) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'create_customer' }, body).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER', 'CASHIER', 'STAFF')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: any) {
    return firstValueFrom(
      this.orderClient.send({ cmd: 'update_customer' }, { id, body }).pipe(timeout(8000)),
    );
  }

  @Public()
  @Post(':id/redeem')
  redeem(@Param('id') id: string, @Body() body: { packageId: string }) {
    return firstValueFrom(
      this.orderClient
        .send({ cmd: 'redeem_customer_voucher' }, { id, packageId: body?.packageId })
        .pipe(timeout(10000)),
    );
  }
}
