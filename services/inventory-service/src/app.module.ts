import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InventoryModule } from './inventory/inventory.module';
import { Ingredient } from './inventory/entities/ingredient.entity';
import { Recipe } from './inventory/entities/recipe.entity';
import { RecipeItem } from './inventory/entities/recipe-item.entity';
import { Stock } from './inventory/entities/stock.entity';
import { InventoryTransaction } from './inventory/entities/inventory-transaction.entity';
import { InventorySetting } from './inventory/entities/inventory-setting.entity';
import { StocktakeSession } from './inventory/entities/stocktake-session.entity';
import { StocktakeItem } from './inventory/entities/stocktake-item.entity';
import { WastageRecord } from './inventory/entities/wastage-record.entity';
import { WastageItem } from './inventory/entities/wastage-item.entity';
import { Supplier } from './inventory/entities/supplier.entity';
import { PurchaseOrder } from './inventory/entities/purchase-order.entity';
import { PurchaseOrderItem } from './inventory/entities/purchase-order-item.entity';
import { PoReceipt } from './inventory/entities/po-receipt.entity';
import { StockTransfer } from './inventory/entities/stock-transfer.entity';
import { StockTransferItem } from './inventory/entities/stock-transfer-item.entity';

const dbUrl = process.env.DATABASE_URL || 'postgres://user:password@localhost:5432/db';
const isSsl = process.env.DATABASE_SSL === 'true' || dbUrl.includes('sslmode=require') || dbUrl.includes('neon.tech');

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: dbUrl,
      entities: [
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
      ],
      synchronize: true, // dev only
      ssl: isSsl ? { rejectUnauthorized: false } : false,
      extra: isSsl ? { ssl: { rejectUnauthorized: false } } : undefined,
    }),
    InventoryModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

