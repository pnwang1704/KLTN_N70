import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderService } from './order.service';
import { OrderController } from './order.controller';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { OrderItemTopping } from './entities/order-item-topping.entity';
import { Payment } from './entities/payment.entity';
import { Expense } from './entities/expense.entity';
import { Shift } from '../shift/entities/shift.entity';
import { Employee } from '../employee/entities/employee.entity';
import { EventsGateway } from '../events/events.gateway';
import { VoucherModule } from '../voucher/voucher.module';
import { CustomerModule } from '../customer/customer.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem, OrderItemTopping, Payment, Expense, Shift, Employee]),
    VoucherModule,
    CustomerModule,
    ClientsModule.register([
      {
        name: 'INVENTORY_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://user:password@localhost:5672'],
          queue: 'inventory_queue',
          queueOptions: {
            durable: false
          },
        },
      },
    ]),
  ],
  controllers: [OrderController],
  providers: [OrderService, EventsGateway],
})
export class OrderModule {}
