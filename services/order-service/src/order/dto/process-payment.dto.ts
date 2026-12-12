import { IsEnum, IsNumber, IsOptional } from 'class-validator';
import { PaymentMethod } from '../entities/payment.entity';

export class ProcessPaymentDto {
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsNumber()
  amountPaid: number;

  @IsOptional()
  @IsNumber()
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  finalAmount?: number;

  @IsOptional()
  cashierId?: string;

  @IsOptional()
  customerId?: string;

  @IsOptional()
  customerPhone?: string;
}
