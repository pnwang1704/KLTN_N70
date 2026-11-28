import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from './entities/customer.entity';
import { PointTransaction } from './entities/point-transaction.entity';
import { LoyaltySetting } from './entities/loyalty-setting.entity';
import { CustomerService } from './customer.service';
import { TelegramLoyaltyService } from './telegram-loyalty.service';
import { CustomerController } from './customer.controller';
import { VoucherModule } from '../voucher/voucher.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Customer, PointTransaction, LoyaltySetting]),
    VoucherModule,
  ],
  controllers: [CustomerController],
  providers: [CustomerService, TelegramLoyaltyService],
  exports: [CustomerService, TelegramLoyaltyService],
})
export class CustomerModule {}
