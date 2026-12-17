import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  IsBoolean,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateIngredientDto {
  @IsString()
  name: string;

  @IsString()
  unit: string;

  @IsOptional()
  @IsNumber()
  currentStock?: number;

  @IsOptional()
  @IsNumber()
  minStock?: number;

  @IsOptional()
  @IsNumber()
  minStockThreshold?: number;

  @IsOptional()
  @IsNumber()
  costPerUnit?: number;

  @IsOptional()
  @IsString()
  purchaseUnit?: string | null;

  @IsOptional()
  @IsNumber()
  conversionFactor?: number;

  @IsOptional()
  @IsNumber()
  allowedVariancePercent?: number | null;

  @IsOptional()
  @IsString()
  defaultSupplierId?: string | null;
}

export class UpdateIngredientDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber()
  currentStock?: number;

  @IsOptional()
  @IsNumber()
  minStock?: number;

  @IsOptional()
  @IsNumber()
  minStockThreshold?: number;

  @IsOptional()
  @IsNumber()
  costPerUnit?: number;

  @IsOptional()
  @IsString()
  purchaseUnit?: string | null;

  @IsOptional()
  @IsNumber()
  conversionFactor?: number;

  @IsOptional()
  @IsNumber()
  allowedVariancePercent?: number | null;

  @IsOptional()
  @IsString()
  defaultSupplierId?: string | null;
}

export class RecipeItemDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  quantityNeeded: number;
}

export class CreateRecipeDto {
  @IsString()
  productId: string;

  @IsOptional()
  @IsString()
  size?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemDto)
  items: RecipeItemDto[];
}

export class UpdateRecipeDto {
  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsString()
  size?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemDto)
  items?: RecipeItemDto[];
}

export class StockInDto {
  @IsString()
  branchId: string;

  @IsString()
  ingredientId: string;

  @IsNumber()
  quantity: number;
}

// ============================================================================
// ĐỢT 2 DTOs: SUPPLIERS, PURCHASE ORDERS, PO RECEIPTS, STOCK TRANSFERS
// ============================================================================

export class CreateSupplierDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  phone?: string | null;

  @IsOptional()
  @IsString()
  email?: string | null;

  @IsOptional()
  @IsString()
  address?: string | null;

  @IsOptional()
  @IsString()
  paymentTerms?: string | null;
}

export class UpdateSupplierDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string | null;

  @IsOptional()
  @IsString()
  email?: string | null;

  @IsOptional()
  @IsString()
  address?: string | null;

  @IsOptional()
  @IsString()
  paymentTerms?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PurchaseOrderItemInputDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0.0001)
  orderedPackQty: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expectedPackPrice?: number;

  @IsOptional()
  @IsString()
  purchaseUnit?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  conversionFactor?: number;
}

export class CreatePurchaseOrderDto {
  @IsString()
  branchId: string;

  @IsOptional()
  @IsString()
  supplierId?: string | null;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  expectedDate?: string | null;

  @IsOptional()
  @IsBoolean()
  createExpense?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemInputDto)
  items: PurchaseOrderItemInputDto[];
}

export class ForecastPurchaseItemDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0.0001)
  suggestedBaseQty: number;
}

export class CreatePurchaseOrderFromForecastDto {
  @IsString()
  branchId: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ForecastPurchaseItemDto)
  items: ForecastPurchaseItemDto[];
}

export class UpdateDraftPurchaseOrderDto {
  @IsOptional()
  @IsString()
  supplierId?: string | null;

  @IsOptional()
  @IsBoolean()
  createExpense?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  expectedDate?: string | null;
}

export class ReceivePurchaseOrderItemDto {
  @IsOptional()
  @IsString()
  poItemId?: string;

  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0)
  deltaPackQty: number;

  @IsNumber()
  @Min(0)
  actualPackPrice: number;
}

export class ReceivePurchaseOrderDto {
  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseOrderItemDto)
  items: ReceivePurchaseOrderItemDto[];
}

export class StockTransferItemInputDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0.0001)
  requestedQty: number;
}

export class CreateStockTransferDto {
  @IsString()
  fromBranchId: string;

  @IsString()
  toBranchId: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockTransferItemInputDto)
  items: StockTransferItemInputDto[];
}

export class ShipStockTransferItemDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0.0001)
  shippedQty: number;
}

export class ShipStockTransferDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShipStockTransferItemDto)
  items?: ShipStockTransferItemDto[];
}

export class ReceiveStockTransferItemDto {
  @IsString()
  ingredientId: string;

  @IsNumber()
  @Min(0)
  receivedQty: number;
}

export class ReceiveStockTransferDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveStockTransferItemDto)
  items?: ReceiveStockTransferItemDto[];
}
