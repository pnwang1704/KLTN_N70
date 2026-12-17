import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { of } from 'rxjs';
import {
  ProcurementTransferService,
  calculateNextWac,
} from './procurement-transfer.service';
import { PurchaseOrder, PurchaseOrderStatus } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PoReceipt } from './entities/po-receipt.entity';
import { StockTransfer, StockTransferStatus } from './entities/stock-transfer.entity';
import { StockTransferItem } from './entities/stock-transfer-item.entity';
import { Ingredient } from './entities/ingredient.entity';
import { Stock } from './entities/stock.entity';
import {
  InventoryTransaction,
  InventoryTransactionType,
  InventoryReasonCode,
  InventoryReferenceType,
} from './entities/inventory-transaction.entity';

describe('ProcurementTransferService (Mốc 2 & Mốc 3)', () => {
  const createMockRepo = () => ({
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn((x) => ({ ...x })),
    save: jest.fn(async (x) => x),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(),
  });

  const buildService = () => {
    const supplierRepo = createMockRepo();
    const poRepo = createMockRepo();
    const poItemRepo = createMockRepo();
    const poReceiptRepo = createMockRepo();
    const transferRepo = createMockRepo();
    const transferItemRepo = createMockRepo();
    const ingredientRepo = createMockRepo();
    const stockRepo = createMockRepo();
    const txRepo = createMockRepo();
    const dataSource = { transaction: jest.fn() };
    const orderClient = { emit: jest.fn(() => of(true)) };

    const service = new ProcurementTransferService(
      supplierRepo as any,
      poRepo as any,
      poItemRepo as any,
      poReceiptRepo as any,
      transferRepo as any,
      transferItemRepo as any,
      ingredientRepo as any,
      stockRepo as any,
      txRepo as any,
      dataSource as any,
      orderClient as any,
    );

    return {
      service,
      poReceiptRepo,
      txRepo,
      dataSource,
      orderClient,
    };
  };

  // ============================================================================
  // TEST TRỌNG TÂM 1: Nhập PO khi tồn kho âm (oldStock < 0) không chia 0 / sai WAC
  // ============================================================================
  it('Ca 1: calculateNextWac handles negative stock and exact-zero cancellation without divide-by-zero', () => {
    // Tồn âm -12000, nhập thêm +12000 -> nếu chia (oldQty + addedQty) sẽ chia cho 0 (NaN/Infinity)!
    expect(calculateNextWac(-12000, 50, 12000, 35)).toBe(35);
    expect(calculateNextWac(-500, 50, 12000, 35)).toBe(35);
    expect(calculateNextWac(0, 50, 12000, 35)).toBe(35);
    // Tồn dương bình thường: (1000 * 50 + 1000 * 30) / 2000 = 40
    expect(calculateNextWac(1000, 50, 1000, 30)).toBe(40);
  });

  it('Ca 1 (Full Flow): receivePurchaseOrder when branch stock is negative converts UoM, computes safe WAC, syncs weighted ingredient cost, and emits idempotent RabbitMQ event', async () => {
    const { service, dataSource, orderClient, poReceiptRepo } = buildService();

    const poState: any = {
      id: 'po-1',
      code: 'PO-CN1-20261216-1001',
      branchId: '1',
      supplierId: 'sup-1',
      supplierName: 'NCC Sữa Miền Nam',
      status: PurchaseOrderStatus.ORDERED,
      totalReceivedAmount: '0',
      createExpense: true,
    };

    const poItemState: any = {
      id: 'poi-1',
      poId: 'po-1',
      ingredientId: 'ing-milk',
      ingredientName: 'Sữa tươi nguyên kem',
      baseUnit: 'ml',
      purchaseUnit: 'Thùng 12L',
      conversionFactor: '12000', // Decimal string từ PostgreSQL
      orderedPackQty: '2',
      receivedPackQty: '0',
      expectedPackPrice: '420000',
      lastActualPackPrice: null,
    };

    // Chi nhánh 1 đang âm tồn kho (-500 ml) dưới dạng string decimal từ PostgreSQL
    const stockBranch1: any = {
      id: 'stk-b1',
      branchId: '1',
      ingredientId: 'ing-milk',
      currentQuantity: '-500',
      averageCost: '50',
    };
    // Chi nhánh 2 đang còn dương 11,500 ml với WAC = 45đ/ml
    const stockBranch2: any = {
      id: 'stk-b2',
      branchId: '2',
      ingredientId: 'ing-milk',
      currentQuantity: '11500',
      averageCost: '45',
    };

    const ingState: any = {
      id: 'ing-milk',
      name: 'Sữa tươi nguyên kem',
      unit: 'ml',
      branchId: '1',
      currentStock: '-500',
      costPerUnit: '50',
    };

    const savedTxs: any[] = [];
    let syncedCostPerUnit: number | null = null;

    const mockManager = {
      findOne: jest.fn(async (entity: any, opts: any) => {
        if (entity === PurchaseOrder) {
          if (opts?.relations?.items) return { ...poState, items: [poItemState], receipts: [] };
          return poState;
        }
        if (entity === Stock) return stockBranch1;
        if (entity === Ingredient) return ingState;
        return null;
      }),
      find: jest.fn(async (entity: any) => {
        if (entity === PurchaseOrderItem) return [poItemState];
        if (entity === Stock) return [stockBranch1, stockBranch2];
        return [];
      }),
      create: jest.fn((_entity: any, data: any) => ({ id: 'rcpt-uuid-99', receivedAt: new Date(), ...data })),
      save: jest.fn(async (entity: any, obj: any) => {
        if (entity === InventoryTransaction) savedTxs.push(obj);
        return obj;
      }),
      update: jest.fn(async (entity: any, _criteria: any, partial: any) => {
        if (entity === Ingredient && partial.costPerUnit !== undefined) {
          syncedCostPerUnit = partial.costPerUnit;
        }
      }),
    };

    dataSource.transaction.mockImplementation(async (cb: any) => cb(mockManager));

    // Nhận 1 phần (1/2 Thùng 12L) với giá thực tế 420,000đ -> 35đ/ml
    const res = await service.receivePurchaseOrder('po-1', {
      receivedBy: 'MANAGER_CN1',
      items: [
        {
          poItemId: 'poi-1',
          ingredientId: 'ing-milk',
          deltaPackQty: 1,
          actualPackPrice: 420000,
        },
      ],
    });

    // Tồn mới CN1: -500 + 12,000 = 11,500ml
    expect(stockBranch1.currentQuantity).toBe(11500);
    // WAC mới CN1: vì oldStock < 0 -> effectiveOldQty = 0 -> newWAC = 420,000 / 12,000 = 35đ/ml
    expect(stockBranch1.averageCost).toBe(35);
    // Đồng bộ ingredient.costPerUnit = (11500*35 + 11500*45) / (11500 + 11500) = 40đ/ml
    expect(syncedCostPerUnit).toBe(40);
    // PO chuyển sang PARTIALLY_RECEIVED (nhận 1 / đặt 2)
    expect(res.purchaseOrder.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    expect(poItemState.receivedPackQty).toBe(1);

    // Sổ cái PO_RECEIPT ghi đúng unitCost = 35, totalValue = 420,000
    expect(savedTxs).toHaveLength(1);
    expect(savedTxs[0]).toMatchObject({
      type: InventoryTransactionType.PO_RECEIPT,
      changeQuantity: 12000,
      unitCost: 35,
      totalValue: 420000,
      balanceAfter: 11500,
      referenceType: InventoryReferenceType.PO_RECEIPT,
    });

    // RabbitMQ event `inventory.po_received` phát đúng contract với Idempotency Key
    expect(orderClient.emit).toHaveBeenCalledWith(
      'inventory.po_received',
      expect.objectContaining({
        idempotencyKey: 'po-receipt-rcpt-uuid-99',
        receiptId: 'rcpt-uuid-99',
        poId: 'po-1',
        branchId: '1',
        amount: 420000,
        category: 'INVENTORY_PURCHASE',
        fundingSource: 'COMPANY_FUND',
      }),
    );
    expect(poReceiptRepo.update).toHaveBeenCalledWith(
      { id: 'rcpt-uuid-99' },
      { expenseSynced: true },
    );
  });

  // ============================================================================
  // TEST TRỌNG TÂM 3: Gửi 2 request duyệt xuất chuyển kho song song chỉ thành công 1 lần
  // ============================================================================
  it('Ca 3: concurrent shipTransfer calls serialize via pessimistic_write lock and only 1 succeeds', async () => {
    const { service, dataSource } = buildService();

    const transferState: any = {
      id: 'tr-race',
      code: 'CK-CN1-RACE',
      fromBranchId: '1',
      toBranchId: '2',
      status: StockTransferStatus.REQUESTED,
    };
    const itemState: any = {
      id: 'tri-1',
      transferId: 'tr-race',
      ingredientId: 'ing-tea',
      ingredientName: 'Trà Đào',
      unit: 'g',
      requestedQty: '300',
      shippedQty: '0',
    };
    const fromStock: any = {
      branchId: '1',
      ingredientId: 'ing-tea',
      currentQuantity: '1000',
      averageCost: '120',
    };

    // Kiểm tra RBAC trước: MANAGER CN 2 không được duyệt xuất thay CN 1
    dataSource.transaction.mockImplementationOnce(async (cb: any) => {
      const m = {
        findOne: jest.fn(async () => transferState),
      };
      return cb(m);
    });
    await expect(
      service.shipTransfer('tr-race', {
        actorRole: 'MANAGER',
        actorBranchId: '2',
        shippedBy: 'MGR_CN2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Mô phỏng 2 request duyệt xuất song song từ CN 1 bị serialize bởi SELECT ... FOR UPDATE
    let lockChain = Promise.resolve();
    dataSource.transaction.mockImplementation((cb: any) => {
      const run = lockChain.then(async () => {
        const manager = {
          findOne: jest.fn(async (entity: any, opts: any) => {
            if (entity === StockTransfer) {
              if (opts?.relations?.items) return { ...transferState, items: [itemState] };
              return transferState;
            }
            if (entity === Stock) return fromStock;
            if (entity === Ingredient) {
              return { id: 'ing-tea', name: 'Trà Đào', unit: 'g', branchId: '1', costPerUnit: 120 };
            }
            return null;
          }),
          find: jest.fn(async () => [itemState]),
          create: jest.fn((_e: any, d: any) => ({ ...d })),
          save: jest.fn(async (_e: any, o: any) => o),
        };
        return cb(manager);
      });
      lockChain = run.then(() => undefined, () => undefined);
      return run;
    });

    const [r1, r2] = await Promise.allSettled([
      service.shipTransfer('tr-race', { actorRole: 'MANAGER', actorBranchId: '1', shippedBy: 'MGR_1A' }),
      service.shipTransfer('tr-race', { actorRole: 'MANAGER', actorBranchId: '1', shippedBy: 'MGR_1B' }),
    ]);

    const ok = [r1, r2].filter((r) => r.status === 'fulfilled');
    const fail = [r1, r2].filter((r) => r.status === 'rejected');

    expect(ok).toHaveLength(1);
    expect(fail).toHaveLength(1);
    expect((fail[0] as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestException);
    // Tồn CN 1 chỉ bị trừ đúng 1 lần (-300 -> 700), không bị trừ đúp thành 400
    expect(fromStock.currentQuantity).toBe(700);
    expect(transferState.status).toBe(StockTransferStatus.IN_TRANSIT);
  });

  // ============================================================================
  // TEST BỔ SUNG: Nhận chuyển kho có hao hụt (TRANSFER_LOSS) & P&L STOCKTAKE_ADJUST có dấu
  // ============================================================================
  it('receiveTransfer computes receiving WAC and records TRANSFER_LOSS without extra stock deduction', async () => {
    const { service, dataSource } = buildService();

    const transferState: any = {
      id: 'tr-2',
      code: 'CK-CN1-002',
      fromBranchId: '1',
      toBranchId: '2',
      status: StockTransferStatus.IN_TRANSIT,
    };
    const itemState: any = {
      id: 'tri-2',
      transferId: 'tr-2',
      ingredientId: 'ing-syrup',
      ingredientName: 'Syrup Đào',
      unit: 'ml',
      requestedQty: '500',
      shippedQty: '500',
      receivedQty: '0',
      lossQty: '0',
      unitCostSnapshot: '80', // WAC xuất từ CN 1 = 80đ/ml
    };
    const toStock: any = {
      branchId: '2',
      ingredientId: 'ing-syrup',
      currentQuantity: '450',
      averageCost: '100', // WAC cũ của CN 2 = 100đ/ml
    };

    const savedTxs: any[] = [];
    const mockManager = {
      findOne: jest.fn(async (entity: any, opts: any) => {
        if (entity === StockTransfer) {
          if (opts?.relations?.items) return { ...transferState, items: [itemState] };
          return transferState;
        }
        if (entity === Stock) return toStock;
        if (entity === Ingredient) return { id: 'ing-syrup', name: 'Syrup Đào', unit: 'ml', branchId: '1', costPerUnit: 90 };
        return null;
      }),
      find: jest.fn(async (entity: any) => {
        if (entity === StockTransferItem) return [itemState];
        if (entity === Stock) return [toStock];
        return [];
      }),
      create: jest.fn((_e: any, d: any) => ({ ...d })),
      save: jest.fn(async (entity: any, obj: any) => {
        if (entity === InventoryTransaction) savedTxs.push(obj);
        return obj;
      }),
      update: jest.fn(async () => undefined),
    };

    dataSource.transaction.mockImplementation(async (cb: any) => cb(mockManager));

    // Xuất 500ml, thực nhận 450ml -> hao hụt vận chuyển 50ml
    await service.receiveTransfer('tr-2', {
      actorRole: 'MANAGER',
      actorBranchId: '2',
      receivedBy: 'MGR_CN2',
      items: [{ ingredientId: 'ing-syrup', receivedQty: 450 }],
    });

    // Tồn CN 2 = 450 + 450 = 900ml (KHÔNG bị trừ thêm 50ml)
    expect(toStock.currentQuantity).toBe(900);
    // WAC mới CN 2 = (450 * 100 + 450 * 80) / 900 = 90đ/ml
    expect(toStock.averageCost).toBe(90);
    expect(itemState.lossQty).toBe(50);

    // Phải có 1 TRANSFER_IN (+450) và 1 TRANSFER_LOSS (loss = 50 * 80 = 4,000đ)
    expect(savedTxs).toHaveLength(2);
    expect(savedTxs[0].type).toBe(InventoryTransactionType.TRANSFER_IN);
    expect(savedTxs[1]).toMatchObject({
      type: InventoryTransactionType.TRANSFER_LOSS,
      reasonCode: InventoryReasonCode.TRANSFER_LOSS,
      totalValue: 4000,
      balanceAfter: 900, // Không trừ tồn CN nhận thêm!
    });
  });

  it('getInventoryLossSummary calculates signed STOCKTAKE_ADJUST loss (-qty * unitCost)', async () => {
    const { service, txRepo } = buildService();
    txRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        // WASTAGE: lỗ +50,000đ
        { type: InventoryTransactionType.WASTAGE, changeQuantity: '-500', unitCost: '100', totalValue: '50000' },
        // TRANSFER_LOSS: lỗ +4,000đ
        { type: InventoryTransactionType.TRANSFER_LOSS, changeQuantity: '-50', unitCost: '80', totalValue: '4000' },
        // STOCKTAKE_ADJUST thiếu -100g @ 200đ -> lỗ +20,000đ
        { type: InventoryTransactionType.STOCKTAKE_ADJUST, changeQuantity: '-100', unitCost: '200', totalValue: '20000' },
        // STOCKTAKE_ADJUST thừa +150g @ 200đ -> giảm lỗ -30,000đ (KHÔNG được cộng dương!)
        { type: InventoryTransactionType.STOCKTAKE_ADJUST, changeQuantity: '150', unitCost: '200', totalValue: '30000' },
      ]),
    });

    const summary = await service.getInventoryLossSummary({ branchId: '1' });
    expect(summary.wastageLoss).toBe(50000);
    expect(summary.transferLoss).toBe(4000);
    expect(summary.stocktakeLoss).toBe(-10000); // +20,000 - 30,000 = -10,000
    expect(summary.totalInventoryLoss).toBe(44000); // 50,000 + 4,000 - 10,000
  });
});
