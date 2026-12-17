import { Controller } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { InventoryService } from './inventory.service';
import { StocktakeWastageService } from './stocktake-wastage.service';
import { ProcurementTransferService } from './procurement-transfer.service';
import { StockTransferStatus } from './entities/stock-transfer.entity';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { CreateRecipeDto } from './dto/create-recipe.dto';
import { UpdateRecipeDto } from './dto/update-recipe.dto';
import { StockInDto } from './dto/stock-in.dto';

@Controller()
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly stocktakeWastageService: StocktakeWastageService,
    private readonly procurementTransferService: ProcurementTransferService,
  ) {}

  private wrapRpc<T>(fn: () => Promise<T>): Promise<T> {
    return fn().catch((err: any) => {
      const statusCode =
        typeof err?.getStatus === 'function'
          ? err.getStatus()
          : err?.status || err?.response?.statusCode || 400;
      const message =
        typeof err?.response === 'string'
          ? err.response
          : err?.response?.message || err?.message || 'Inventory error';
      throw new RpcException({ statusCode, message });
    });
  }

  @EventPattern('order.completed')
  async handleOrderCompleted(@Payload() payload: any) {
    try {
      await this.inventoryService.deductStockForOrder({ ...payload, allowPartial: true });
    } catch (e) {
      // Prevent unhandled exception from crashing consumer
    }
  }

  @EventPattern('order.deduct_stock')
  async handleOrderDeductStock(@Payload() payload: any) {
    try {
      await this.inventoryService.deductStockForOrder({ ...payload, allowPartial: true });
    } catch (e) {
      // Prevent unhandled exception from crashing consumer
    }
  }

  @EventPattern('order.restore_stock')
  async handleOrderRestoreStock(@Payload() payload: any) {
    try {
      await this.inventoryService.restoreStockForOrder(payload);
    } catch (e) {
      // Prevent unhandled exception from crashing consumer
    }
  }

  @EventPattern('order.adjust_stock')
  async handleOrderAdjustStock(@Payload() payload: any) {
    try {
      await this.inventoryService.adjustStockForOrderUpdate(payload);
    } catch (e) {
      // Prevent unhandled exception from crashing consumer
    }
  }

  @MessagePattern('create_ingredient')
  createIngredient(@Payload() dto: CreateIngredientDto) {
    return this.inventoryService.createIngredient(dto);
  }

  @MessagePattern('get_ingredients')
  getIngredients(@Payload() payload?: any) {
    const branchId =
      typeof payload === 'object' && payload !== null && 'branchId' in payload
        ? payload.branchId
        : undefined;
    return this.inventoryService.getIngredients(branchId);
  }

  @MessagePattern('update_ingredient')
  updateIngredient(@Payload() payload: { id: string; dto: UpdateIngredientDto }) {
    return this.inventoryService.updateIngredient(payload.id, payload.dto);
  }

  @MessagePattern('adjust_ingredient_stock')
  adjustIngredientStock(@Payload() payload: { id: string; data: any }) {
    return this.inventoryService.adjustIngredientStock(payload.id, payload.data || {});
  }

  @MessagePattern('delete_ingredient')
  deleteIngredient(@Payload() payload: any) {
    const id = typeof payload === 'object' && payload !== null && 'id' in payload ? payload.id : payload;
    return this.inventoryService.deleteIngredient(id);
  }

  @MessagePattern('create_recipe')
  createRecipe(@Payload() dto: CreateRecipeDto) {
    return this.inventoryService.createRecipe(dto);
  }

  @MessagePattern('get_recipes')
  getRecipes() {
    return this.inventoryService.getRecipes();
  }

  @MessagePattern('get_recipe_by_product')
  getRecipeByProduct(@Payload() payload: { productId: string; size?: string }) {
    return this.inventoryService.getRecipeByProduct(payload.productId, payload.size);
  }

  @MessagePattern('upsert_product_recipe')
  upsertProductRecipe(@Payload() payload: { productId: string; data: any }) {
    return this.inventoryService.upsertProductRecipe(payload.productId, payload.data || {});
  }

  @MessagePattern('update_recipe')
  updateRecipe(@Payload() payload: { id: string; dto: UpdateRecipeDto }) {
    return this.inventoryService.updateRecipe(payload.id, payload.dto);
  }

  @MessagePattern('stock_in')
  stockIn(@Payload() dto: StockInDto & { note?: string }) {
    return this.inventoryService.stockIn(dto);
  }

  @MessagePattern('get_stock')
  getStockByBranch(@Payload() payload: any) {
    const branchId = typeof payload === 'object' && payload !== null && 'branchId' in payload
      ? payload.branchId
      : payload;
    return this.inventoryService.getStockByBranch(branchId);
  }

  @MessagePattern('get_low_stock')
  getLowStockAlerts(@Payload() payload: any) {
    const branchId = typeof payload === 'object' && payload !== null && 'branchId' in payload
      ? payload.branchId
      : payload;
    return this.inventoryService.getLowStockAlerts(branchId);
  }

  @MessagePattern('get_inventory_transactions')
  getTransactionsByBranch(@Payload() payload: any) {
    const branchId =
      typeof payload === 'object' && payload !== null && 'branchId' in payload
        ? payload.branchId
        : payload || '1';
    const limit =
      typeof payload === 'object' && payload !== null && 'limit' in payload
        ? Number(payload.limit)
        : 100;
    return this.inventoryService.getTransactionsByBranch(branchId, limit);
  }

  // --- ĐỢT 1: INVENTORY SETTINGS ---
  @MessagePattern('get_inventory_settings')
  getInventorySettings(@Payload() payload?: { branchId?: string }) {
    return this.wrapRpc(() => this.stocktakeWastageService.getSettings(payload?.branchId));
  }

  @MessagePattern('update_inventory_settings')
  updateInventorySettings(@Payload() payload: any) {
    return this.wrapRpc(() => this.stocktakeWastageService.updateSettings(payload || {}));
  }

  // --- ĐỢT 1: STOCKTAKE (KIỂM KÊ ĐỊNH KỲ & CHỐNG TRỪ ĐÚP) ---
  @MessagePattern('list_stocktakes')
  listStocktakes(@Payload() payload?: { branchId?: string }) {
    return this.wrapRpc(() => this.stocktakeWastageService.listStocktakes(payload?.branchId));
  }

  @MessagePattern('get_stocktake_detail')
  getStocktakeDetail(@Payload() payload: { id: string }) {
    return this.wrapRpc(() => this.stocktakeWastageService.getStocktakeDetail(payload.id));
  }

  @MessagePattern('create_stocktake')
  createStocktake(@Payload() payload: any) {
    return this.wrapRpc(() => this.stocktakeWastageService.createStocktake(payload || {}));
  }

  @MessagePattern('update_stocktake_item_count')
  updateStocktakeItemCount(
    @Payload() payload: { sessionId: string; ingredientId: string; actualQty: number; note?: string },
  ) {
    return this.wrapRpc(() =>
      this.stocktakeWastageService.updateStocktakeItemCount(payload.sessionId, {
        ingredientId: payload.ingredientId,
        actualQty: payload.actualQty,
        note: payload.note,
      }),
    );
  }

  @MessagePattern('submit_stocktake')
  submitStocktake(@Payload() payload: { id: string; submittedBy?: string }) {
    return this.wrapRpc(() =>
      this.stocktakeWastageService.submitStocktake(payload.id, payload.submittedBy || 'STAFF'),
    );
  }

  @MessagePattern('approve_stocktake')
  approveStocktake(@Payload() payload: { id: string; approvedBy?: string }) {
    return this.wrapRpc(() =>
      this.stocktakeWastageService.approveStocktake(payload.id, payload.approvedBy || 'ADMIN'),
    );
  }

  @MessagePattern('cancel_stocktake')
  cancelStocktake(@Payload() payload: { id: string }) {
    return this.wrapRpc(() => this.stocktakeWastageService.cancelStocktake(payload.id));
  }

  // --- ĐỢT 1: WASTAGE (PHIẾU XUẤT HỦY) ---
  @MessagePattern('list_wastages')
  listWastages(@Payload() payload?: { branchId?: string }) {
    return this.wrapRpc(() => this.stocktakeWastageService.listWastages(payload?.branchId));
  }

  @MessagePattern('create_wastage')
  createWastage(@Payload() payload: any) {
    return this.wrapRpc(() => this.stocktakeWastageService.createWastage(payload || {}));
  }

  @MessagePattern('approve_wastage')
  approveWastage(@Payload() payload: { id: string; approvedBy?: string }) {
    return this.wrapRpc(() =>
      this.stocktakeWastageService.approveWastage(payload.id, payload.approvedBy || 'ADMIN'),
    );
  }

  @MessagePattern('reject_wastage')
  rejectWastage(@Payload() payload: { id: string; approvedBy?: string }) {
    return this.wrapRpc(() =>
      this.stocktakeWastageService.rejectWastage(payload.id, payload.approvedBy || 'ADMIN'),
    );
  }

  // --- ĐỢT 2: SUPPLIERS (NHÀ CUNG CẤP) ---
  @MessagePattern('list_suppliers')
  listSuppliers(@Payload() payload?: { includeInactive?: boolean }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.listSuppliers(Boolean(payload?.includeInactive)),
    );
  }

  @MessagePattern('create_supplier')
  createSupplier(@Payload() payload: any) {
    return this.wrapRpc(() => this.procurementTransferService.createSupplier(payload || {}));
  }

  @MessagePattern('update_supplier')
  updateSupplier(@Payload() payload: { id: string; dto: any }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.updateSupplier(payload.id, payload.dto || {}),
    );
  }

  // --- ĐỢT 2: PURCHASE ORDERS & PO RECEIPTS (WAC ĐA CHI NHÁNH + UoM) ---
  @MessagePattern('list_purchase_orders')
  listPurchaseOrders(@Payload() payload?: { branchId?: string }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.listPurchaseOrders(payload?.branchId),
    );
  }

  @MessagePattern('get_purchase_order_detail')
  getPurchaseOrderDetail(@Payload() payload: { id: string }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.getPurchaseOrderDetail(payload.id),
    );
  }

  @MessagePattern('create_purchase_order')
  createPurchaseOrder(@Payload() payload: any) {
    return this.wrapRpc(() =>
      this.procurementTransferService.createPurchaseOrder(payload || {}),
    );
  }

  @MessagePattern('create_purchase_orders_from_forecast')
  createPurchaseOrdersFromForecast(@Payload() payload: any) {
    return this.wrapRpc(() =>
      this.procurementTransferService.createPurchaseOrdersFromForecast(payload || {}),
    );
  }

  @MessagePattern('update_draft_purchase_order')
  updateDraftPurchaseOrder(@Payload() payload: { id: string; dto: any }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.updateDraftPurchaseOrder(payload.id, payload.dto || {}),
    );
  }

  @MessagePattern('confirm_purchase_order')
  confirmPurchaseOrder(@Payload() payload: { id: string; approvedBy?: string }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.confirmPurchaseOrder(
        payload.id,
        payload.approvedBy || 'ADMIN',
      ),
    );
  }

  @MessagePattern('cancel_purchase_order')
  cancelPurchaseOrder(@Payload() payload: { id: string }) {
    return this.wrapRpc(() => this.procurementTransferService.cancelPurchaseOrder(payload.id));
  }

  @MessagePattern('receive_purchase_order')
  receivePurchaseOrder(@Payload() payload: { id: string; dto: any }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.receivePurchaseOrder(payload.id, payload.dto || {}),
    );
  }

  // --- ĐỢT 2: STOCK TRANSFERS (CHUYỂN KHO NỘI BỘ ĐA CHI NHÁNH) ---
  @MessagePattern('list_stock_transfers')
  listStockTransfers(@Payload() payload?: { branchId?: string }) {
    return this.wrapRpc(() => this.procurementTransferService.listTransfers(payload?.branchId));
  }

  @MessagePattern('get_stock_transfer_detail')
  getStockTransferDetail(@Payload() payload: { id: string }) {
    return this.wrapRpc(() => this.procurementTransferService.getTransferDetail(payload.id));
  }

  @MessagePattern('create_stock_transfer')
  createStockTransfer(@Payload() payload: any) {
    return this.wrapRpc(() => this.procurementTransferService.createTransfer(payload || {}));
  }

  @MessagePattern('ship_stock_transfer')
  shipStockTransfer(@Payload() payload: { id: string; dto: any }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.shipTransfer(payload.id, payload.dto || {}),
    );
  }

  @MessagePattern('receive_stock_transfer')
  receiveStockTransfer(@Payload() payload: { id: string; dto: any }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.receiveTransfer(payload.id, payload.dto || {}),
    );
  }

  @MessagePattern('reject_stock_transfer')
  rejectStockTransfer(@Payload() payload: { id: string }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.rejectOrCancelTransfer(
        payload.id,
        StockTransferStatus.REJECTED,
      ),
    );
  }

  @MessagePattern('cancel_stock_transfer')
  cancelStockTransfer(@Payload() payload: { id: string }) {
    return this.wrapRpc(() =>
      this.procurementTransferService.rejectOrCancelTransfer(
        payload.id,
        StockTransferStatus.CANCELLED,
      ),
    );
  }

  // --- ĐỢT 2: INVENTORY LOSS SUMMARY (CHO BÁO CÁO P&L) ---
  @MessagePattern('get_inventory_loss_summary')
  getInventoryLossSummary(
    @Payload() payload?: { branchId?: string; fromDate?: string; toDate?: string },
  ) {
    return this.wrapRpc(() =>
      this.procurementTransferService.getInventoryLossSummary(payload || {}),
    );
  }
}
