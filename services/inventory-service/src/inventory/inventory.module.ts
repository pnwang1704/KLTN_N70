import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { InventoryService } from './inventory.service';
import { StocktakeWastageService } from './stocktake-wastage.service';
import { ProcurementTransferService } from './procurement-transfer.service';
import { InventoryController } from './inventory.controller';
import { Ingredient } from './entities/ingredient.entity';
import { Recipe } from './entities/recipe.entity';
import { RecipeItem } from './entities/recipe-item.entity';
import { Stock } from './entities/stock.entity';
import { InventoryTransaction } from './entities/inventory-transaction.entity';
import { InventorySetting } from './entities/inventory-setting.entity';
import { StocktakeSession } from './entities/stocktake-session.entity';
import { StocktakeItem } from './entities/stocktake-item.entity';
import { WastageRecord } from './entities/wastage-record.entity';
import { WastageItem } from './entities/wastage-item.entity';
import { Supplier } from './entities/supplier.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PoReceipt } from './entities/po-receipt.entity';
import { StockTransfer } from './entities/stock-transfer.entity';
import { StockTransferItem } from './entities/stock-transfer-item.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Ingredient,
      Recipe,
      RecipeItem,
      Stock,
      InventoryTransaction,
      InventorySetting,
      StocktakeSession,
      StocktakeItem,
      WastageRecord,
      WastageItem,
      Supplier,
      PurchaseOrder,
      PurchaseOrderItem,
      PoReceipt,
      StockTransfer,
      StockTransferItem,
    ]),
    ClientsModule.register([
      {
        name: 'ORDER_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://user:password@localhost:5672'],
          queue: 'order_queue',
          queueOptions: { durable: false },
        },
      },
    ]),
  ],
  controllers: [InventoryController],
  providers: [InventoryService, StocktakeWastageService, ProcurementTransferService],
  exports: [InventoryService, StocktakeWastageService, ProcurementTransferService],
})
export class InventoryModule {}
