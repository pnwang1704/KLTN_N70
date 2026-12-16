import { Controller, Post, Get, Put, Patch, Delete, Body, Param, Query, Inject, Req } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { Roles } from './common/decorators/roles.decorator';
import {
  CreateIngredientDto,
  UpdateIngredientDto,
  CreateRecipeDto,
  UpdateRecipeDto,
  StockInDto,
  CreateSupplierDto,
  UpdateSupplierDto,
  CreatePurchaseOrderDto,
  CreatePurchaseOrderFromForecastDto,
  UpdateDraftPurchaseOrderDto,
  ReceivePurchaseOrderDto,
  CreateStockTransferDto,
  ShipStockTransferDto,
  ReceiveStockTransferDto,
} from './dto/inventory.dto';

@Controller('inventory')
export class InventoryController {
  constructor(
    @Inject('INVENTORY_SERVICE') private readonly inventoryClient: ClientProxy,
  ) {}

  private resolveBranchId(req: any, requestedBranchId?: string | null): string | undefined {
    if (req?.user?.role === 'MANAGER' && req?.user?.branchId) {
      return String(req.user.branchId);
    }
    return requestedBranchId !== undefined && requestedBranchId !== null
      ? String(requestedBranchId)
      : undefined;
  }

  private resolveActor(req: any): string {
    return String(req?.user?.name || req?.user?.username || req?.user?.sub || req?.user?.role || 'ADMIN');
  }

  // --- INGREDIENTS ---
  @Roles('ADMIN', 'MANAGER')
  @Post('ingredients')
  createIngredient(@Body() dto: CreateIngredientDto) {
    return this.inventoryClient.send('create_ingredient', dto);
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('ingredients')
  getIngredients(@Query('branchId') branchId?: string) {
    return this.inventoryClient.send('get_ingredients', branchId ? { branchId } : {});
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('ingredients/:id')
  updateIngredient(@Param('id') id: string, @Body() dto: UpdateIngredientDto) {
    return this.inventoryClient.send('update_ingredient', { id, dto });
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('ingredients/:id/stock')
  adjustIngredientStock(@Param('id') id: string, @Body() body: any) {
    return this.inventoryClient.send('adjust_ingredient_stock', {
      id,
      data: body || {},
    });
  }

  @Roles('ADMIN', 'MANAGER')
  @Delete('ingredients/:id')
  deleteIngredient(@Param('id') id: string) {
    return this.inventoryClient.send('delete_ingredient', { id });
  }

  // --- RECIPES / BOM ---
  @Roles('ADMIN', 'MANAGER')
  @Post('recipes')
  createRecipe(@Body() dto: CreateRecipeDto) {
    return this.inventoryClient.send('create_recipe', dto);
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('recipes')
  getRecipes() {
    return this.inventoryClient.send('get_recipes', {});
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('recipes/:productId')
  getRecipeByProduct(
    @Param('productId') productId: string,
    @Query('size') size?: string,
  ) {
    return this.inventoryClient.send('get_recipe_by_product', {
      productId,
      size,
    });
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('recipes/:productId')
  upsertProductRecipe(
    @Param('productId') productId: string,
    @Body() body: any,
  ) {
    return this.inventoryClient.send('upsert_product_recipe', {
      productId,
      data: body || {},
    });
  }

  // --- STOCKS ---
  @Roles('ADMIN', 'MANAGER')
  @Post('stocks/in')
  stockIn(@Body() dto: StockInDto & { note?: string }) {
    return this.inventoryClient.send('stock_in', dto);
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('stocks/:branchId')
  getStockByBranch(@Param('branchId') branchId: string) {
    return this.inventoryClient.send('get_stock', { branchId });
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('stocks/:branchId/low')
  getLowStockAlerts(@Param('branchId') branchId: string) {
    return this.inventoryClient.send('get_low_stock', { branchId });
  }

  // --- INVENTORY LOGS / TRANSACTIONS ---
  @Roles('ADMIN', 'MANAGER')
  @Get('logs')
  getInventoryLogs(
    @Query('branchId') branchId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryClient.send('get_inventory_transactions', {
      branchId: branchId || '1',
      limit: limit ? Number(limit) : 100,
    });
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('transactions/:branchId')
  getTransactionsByBranch(
    @Param('branchId') branchId: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryClient.send('get_inventory_transactions', {
      branchId: branchId || '1',
      limit: limit ? Number(limit) : 100,
    });
  }

  // --- ĐỢT 1: INVENTORY SETTINGS ---
  @Roles('ADMIN', 'MANAGER')
  @Get('settings')
  getInventorySettings(@Req() req: any, @Query('branchId') branchId?: string) {
    const scopedBranchId = this.resolveBranchId(req, branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('get_inventory_settings', { branchId: scopedBranchId })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('settings')
  updateInventorySettings(@Req() req: any, @Body() body: any) {
    const scopedBranchId =
      req?.user?.role === 'MANAGER' && req?.user?.branchId
        ? String(req.user.branchId)
        : body?.branchId ?? null;
    return firstValueFrom(
      this.inventoryClient
        .send('update_inventory_settings', {
          ...(body || {}),
          branchId: scopedBranchId,
          updatedBy: this.resolveActor(req),
        })
        .pipe(timeout(10000)),
    );
  }

  // --- ĐỢT 1: STOCKTAKE (KIỂM KÊ ĐỊNH KỲ & CHỐNG TRỪ ĐÚP) ---
  @Roles('ADMIN', 'MANAGER')
  @Get('stocktakes')
  listStocktakes(@Req() req: any, @Query('branchId') branchId?: string) {
    const scopedBranchId = this.resolveBranchId(req, branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('list_stocktakes', { branchId: scopedBranchId })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('stocktakes/:id')
  getStocktakeDetail(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('get_stocktake_detail', { id })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('stocktakes')
  createStocktake(@Req() req: any, @Body() body: any) {
    const scopedBranchId = this.resolveBranchId(req, body?.branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('create_stocktake', {
          ...(body || {}),
          branchId: scopedBranchId,
          createdBy: this.resolveActor(req),
        })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('stocktakes/:id/items')
  updateStocktakeItemCount(@Param('id') id: string, @Body() body: any) {
    return firstValueFrom(
      this.inventoryClient
        .send('update_stocktake_item_count', {
          sessionId: id,
          ingredientId: body?.ingredientId,
          actualQty: body?.actualQty,
          note: body?.note,
        })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('stocktakes/:id/submit')
  submitStocktake(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('submit_stocktake', { id, submittedBy: this.resolveActor(req) })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('stocktakes/:id/approve')
  approveStocktake(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('approve_stocktake', { id, approvedBy: this.resolveActor(req) })
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('stocktakes/:id/cancel')
  cancelStocktake(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('cancel_stocktake', { id })
        .pipe(timeout(10000)),
    );
  }

  // --- ĐỢT 1: WASTAGE (PHIẾU XUẤT HỦY) ---
  @Roles('ADMIN', 'MANAGER', 'CASHIER')
  @Get('wastages')
  listWastages(@Req() req: any, @Query('branchId') branchId?: string) {
    const scopedBranchId =
      (req?.user?.role === 'MANAGER' || req?.user?.role === 'CASHIER') && req?.user?.branchId
        ? String(req.user.branchId)
        : branchId;
    return firstValueFrom(
      this.inventoryClient
        .send('list_wastages', { branchId: scopedBranchId })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER', 'CASHIER')
  @Post('wastages')
  createWastage(@Req() req: any, @Body() body: any) {
    const scopedBranchId =
      (req?.user?.role === 'MANAGER' || req?.user?.role === 'CASHIER') && req?.user?.branchId
        ? String(req.user.branchId)
        : body?.branchId;
    return firstValueFrom(
      this.inventoryClient
        .send('create_wastage', {
          ...(body || {}),
          branchId: scopedBranchId,
          createdBy: this.resolveActor(req),
        })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('wastages/:id/approve')
  approveWastage(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('approve_wastage', { id, approvedBy: this.resolveActor(req) })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('wastages/:id/reject')
  rejectWastage(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('reject_wastage', { id, approvedBy: this.resolveActor(req) })
        .pipe(timeout(10000)),
    );
  }

  // --- ĐỢT 2: SUPPLIERS (NHÀ CUNG CẤP) ---
  @Roles('ADMIN', 'MANAGER')
  @Get('suppliers')
  listSuppliers(@Query('includeInactive') includeInactive?: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('list_suppliers', { includeInactive: includeInactive === 'true' })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('suppliers')
  createSupplier(@Body() dto: CreateSupplierDto) {
    return firstValueFrom(
      this.inventoryClient.send('create_supplier', dto).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Put('suppliers/:id')
  updateSupplier(@Param('id') id: string, @Body() dto: UpdateSupplierDto) {
    return firstValueFrom(
      this.inventoryClient
        .send('update_supplier', { id, dto })
        .pipe(timeout(10000)),
    );
  }

  // --- ĐỢT 2: PURCHASE ORDERS (ĐƠN NHẬP HÀNG & NHẬN HÀNG 1 PHẦN) ---
  @Roles('ADMIN', 'MANAGER')
  @Get('purchase-orders')
  listPurchaseOrders(@Req() req: any, @Query('branchId') branchId?: string) {
    const scopedBranchId = this.resolveBranchId(req, branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('list_purchase_orders', { branchId: scopedBranchId })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('purchase-orders/from-forecast')
  createPurchaseOrdersFromForecast(
    @Req() req: any,
    @Body() dto: CreatePurchaseOrderFromForecastDto,
  ) {
    const scopedBranchId = this.resolveBranchId(req, dto.branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('create_purchase_orders_from_forecast', {
          ...dto,
          branchId: scopedBranchId,
          createdBy: this.resolveActor(req),
        })
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('purchase-orders/:id')
  getPurchaseOrderDetail(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient.send('get_purchase_order_detail', { id }).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('purchase-orders')
  createPurchaseOrder(@Req() req: any, @Body() dto: CreatePurchaseOrderDto) {
    const scopedBranchId = this.resolveBranchId(req, dto.branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('create_purchase_order', {
          ...dto,
          branchId: scopedBranchId,
          createdBy: this.resolveActor(req),
        })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Patch('purchase-orders/:id')
  updateDraftPurchaseOrder(
    @Param('id') id: string,
    @Body() dto: UpdateDraftPurchaseOrderDto,
  ) {
    return firstValueFrom(
      this.inventoryClient
        .send('update_draft_purchase_order', { id, dto })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('purchase-orders/:id/confirm')
  confirmPurchaseOrder(@Req() req: any, @Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient
        .send('confirm_purchase_order', { id, approvedBy: this.resolveActor(req) })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('purchase-orders/:id/cancel')
  cancelPurchaseOrder(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient.send('cancel_purchase_order', { id }).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('purchase-orders/:id/receive')
  receivePurchaseOrder(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReceivePurchaseOrderDto,
  ) {
    return firstValueFrom(
      this.inventoryClient
        .send('receive_purchase_order', {
          id,
          dto: {
            ...dto,
            receivedBy: this.resolveActor(req),
          },
        })
        .pipe(timeout(15000)),
    );
  }

  // --- ĐỢT 2: STOCK TRANSFERS (CHUYỂN KHO NỘI BỘ) ---
  @Roles('ADMIN', 'MANAGER')
  @Get('transfers')
  listStockTransfers(@Req() req: any, @Query('branchId') branchId?: string) {
    const scopedBranchId = this.resolveBranchId(req, branchId);
    return firstValueFrom(
      this.inventoryClient
        .send('list_stock_transfers', { branchId: scopedBranchId })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Get('transfers/:id')
  getStockTransferDetail(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient.send('get_stock_transfer_detail', { id }).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('transfers')
  createStockTransfer(@Req() req: any, @Body() dto: CreateStockTransferDto) {
    return firstValueFrom(
      this.inventoryClient
        .send('create_stock_transfer', {
          ...dto,
          requestedBy: this.resolveActor(req),
        })
        .pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('transfers/:id/ship')
  shipStockTransfer(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ShipStockTransferDto,
  ) {
    return firstValueFrom(
      this.inventoryClient
        .send('ship_stock_transfer', {
          id,
          dto: {
            ...(dto || {}),
            actorRole: req?.user?.role,
            actorBranchId: req?.user?.branchId ? String(req.user.branchId) : null,
            shippedBy: this.resolveActor(req),
          },
        })
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('transfers/:id/receive')
  receiveStockTransfer(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReceiveStockTransferDto,
  ) {
    return firstValueFrom(
      this.inventoryClient
        .send('receive_stock_transfer', {
          id,
          dto: {
            ...(dto || {}),
            actorRole: req?.user?.role,
            actorBranchId: req?.user?.branchId ? String(req.user.branchId) : null,
            receivedBy: this.resolveActor(req),
          },
        })
        .pipe(timeout(15000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('transfers/:id/reject')
  rejectStockTransfer(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient.send('reject_stock_transfer', { id }).pipe(timeout(10000)),
    );
  }

  @Roles('ADMIN', 'MANAGER')
  @Post('transfers/:id/cancel')
  cancelStockTransfer(@Param('id') id: string) {
    return firstValueFrom(
      this.inventoryClient.send('cancel_stock_transfer', { id }).pipe(timeout(10000)),
    );
  }
}
