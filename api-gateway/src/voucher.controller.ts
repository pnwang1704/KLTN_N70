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
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { Roles } from './common/decorators/roles.decorator';

@Controller('vouchers')
export class VoucherController {
  constructor(@Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy) {}

  @Roles('ADMIN', 'MANAGER', 'CASHIER')
  @Get()
  getVouchers(
    @Query('branchId') branchId?: string,
    @Query('customerId') customerId?: string,
    @Query('includePersonal') includePersonal?: string,
  ) {
    return firstValueFrom(
      this.orderClient
        .send('get_vouchers', {
          branchId,
          customerId,
          includePersonal: includePersonal === 'true',
        })
        .pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post()
  createVoucher(@Body() body: any) {
    return firstValueFrom(
      this.orderClient.send('create_voucher', body).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Put(':id')
  updateVoucher(@Param('id') id: string, @Body() body: any) {
    return firstValueFrom(
      this.orderClient.send('update_voucher', { id, dto: body }).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch(':id/toggle')
  toggleVoucher(@Param('id') id: string) {
    return firstValueFrom(
      this.orderClient.send('toggle_voucher', { id }).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Delete(':id')
  deleteVoucher(@Param('id') id: string) {
    return firstValueFrom(
      this.orderClient.send('delete_voucher', { id }).pipe(timeout(8000)),
    );
  }

  @Roles('ADMIN', 'MANAGER', 'CASHIER')
  @Post('validate')
  validateVoucher(
    @Body() body: { code: string; subtotal: number; branchId?: string; customerId?: string },
  ) {
    return firstValueFrom(
      this.orderClient.send('validate_voucher', body).pipe(timeout(8000)),
    );
  }
}
