import { BadRequestException } from '@nestjs/common';
import { StocktakeWastageService } from './stocktake-wastage.service';
import { InventorySetting } from './entities/inventory-setting.entity';
import { StocktakeSession, StocktakeStatus, StocktakeMode } from './entities/stocktake-session.entity';
import { StocktakeItem } from './entities/stocktake-item.entity';
import { WastageRecord, WastageStatus } from './entities/wastage-record.entity';
import { WastageItem } from './entities/wastage-item.entity';
import { Ingredient } from './entities/ingredient.entity';
import { Stock } from './entities/stock.entity';
import {
  InventoryTransaction,
  InventoryTransactionType,
  InventoryReasonCode,
  InventoryReferenceType,
} from './entities/inventory-transaction.entity';

describe('StocktakeWastageService (Mốc 1 - Đợt 1)', () => {
  const createMockRepo = () => ({
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((x) => ({ ...x })),
    save: jest.fn(async (x) => x),
    createQueryBuilder: jest.fn(),
  });

  const buildService = () => {
    const settingRepo = createMockRepo();
    const sessionRepo = createMockRepo();
    const sessionItemRepo = createMockRepo();
    const wastageRepo = createMockRepo();
    const wastageItemRepo = createMockRepo();
    const ingredientRepo = createMockRepo();
    const stockRepo = createMockRepo();
    const txRepo = createMockRepo();

    const dataSource = {
      query: jest.fn(),
      transaction: jest.fn(),
    };

    const service = new StocktakeWastageService(
      settingRepo as any,
      sessionRepo as any,
      sessionItemRepo as any,
      wastageRepo as any,
      wastageItemRepo as any,
      ingredientRepo as any,
      stockRepo as any,
      txRepo as any,
      dataSource as any,
    );

    return {
      service,
      settingRepo,
      sessionRepo,
      sessionItemRepo,
      wastageRepo,
      wastageItemRepo,
      ingredientRepo,
      stockRepo,
      txRepo,
      dataSource,
    };
  };

  it('approving stocktake reconciles deltaAfterCount after countedAt without double-deducting POS sales', async () => {
    const { service, settingRepo, dataSource } = buildService();

    // Global setting: 3% allowed variance
    settingRepo.findOne.mockResolvedValue({
      branchId: '1',
      defaultAllowedVariancePercent: 3.0,
      expiryWarningDays: 5,
      requireApprovalForStocktake: true,
      requireApprovalForWastage: false,
    });

    const countedAt = new Date(Date.now() - 120_000);
    const sessionState: any = {
      id: 'sess-1',
      code: 'KK-CN1-20261216-1234',
      branchId: '1',
      status: StocktakeStatus.PENDING_APPROVAL,
      mode: StocktakeMode.LIVE_COUNT,
      totalVarianceValue: 0,
    };

    const itemState: any = {
      id: 'item-1',
      sessionId: 'sess-1',
      ingredientId: 'ing-milk',
      ingredientName: 'Sữa tươi nguyên kem',
      unit: 'ml',
      systemQtyAtCount: 1000,
      actualQty: 950, // varianceQty = -50 (5% > 3% threshold)
      countedAt,
      deltaAfterCount: 0,
      varianceQty: -50,
      variancePercent: 5,
      unitCostSnapshot: 40,
      varianceValue: -2000,
      isOverThreshold: true,
    };

    // Giả lập POS đã bán trừ 120ml SAU thời điểm countedAt -> currentStock từ 1000 xuống 880
    const stockState: any = {
      id: 'stk-1',
      branchId: '1',
      ingredientId: 'ing-milk',
      currentQuantity: 880,
      averageCost: 42, // WAC chi nhánh = 42đ/ml
    };

    const ingState: any = {
      id: 'ing-milk',
      name: 'Sữa tươi nguyên kem',
      unit: 'ml',
      branchId: '1',
      currentStock: 880,
      costPerUnit: 40,
      allowedVariancePercent: null,
    };

    const uncountedItemState: any = {
      id: 'item-uncounted',
      sessionId: 'sess-1',
      ingredientId: 'ing-sugar',
      ingredientName: 'Đường cát trắng',
      unit: 'g',
      systemQtyAtCount: 5000,
      actualQty: null, // Chưa được đếm -> PHẢI bỏ qua hoàn toàn, không ép về 0
      countedAt: null,
      deltaAfterCount: 0,
      varianceQty: 0,
      variancePercent: 0,
      unitCostSnapshot: 25,
      varianceValue: 0,
      isOverThreshold: false,
    };

    const savedTransactions: any[] = [];

    const mockManager = {
      findOne: jest.fn(async (entity: any, opts: any) => {
        if (entity === StocktakeSession) {
          if (opts?.relations?.items) {
            return { ...sessionState, items: [itemState, uncountedItemState] };
          }
          return sessionState;
        }
        if (entity === Stock) return stockState;
        if (entity === Ingredient) return ingState;
        return null;
      }),
      find: jest.fn(async (entity: any) => {
        if (entity === StocktakeItem) return [itemState, uncountedItemState];
        return [];
      }),
      create: jest.fn((_entity: any, data: any) => ({ ...data })),
      save: jest.fn(async (entity: any, obj: any) => {
        if (entity === InventoryTransaction) savedTransactions.push(obj);
        return obj;
      }),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ sumDelta: -120 }), // -120ml từ đơn POS sau countedAt
      })),
    };

    dataSource.transaction.mockImplementation(async (cb: any) => cb(mockManager));

    const result = await service.approveStocktake('sess-1', 'MANAGER_A');

    // finalStock phải bằng 880 + (-50) = 830 == actualQty (950) + deltaAfterCount (-120)
    expect(stockState.currentQuantity).toBe(830);
    expect(itemState.deltaAfterCount).toBe(-120);
    expect(itemState.varianceQty).toBe(-50);
    expect(itemState.variancePercent).toBe(5);
    expect(itemState.isOverThreshold).toBe(true);
    expect(itemState.unitCostSnapshot).toBe(42);
    expect(itemState.varianceValue).toBe(-2100);
    expect(result.status).toBe(StocktakeStatus.APPROVED);
    expect(result.totalVarianceValue).toBe(-2100);

    // Kiểm tra bản ghi sổ cái STOCKTAKE_ADJUST có đủ unitCost & totalValue snapshot
    expect(savedTransactions).toHaveLength(1);
    expect(savedTransactions[0]).toMatchObject({
      branchId: '1',
      itemId: 'ing-milk',
      changeQuantity: -50,
      balanceAfter: 830,
      unitCost: 42,
      totalValue: 2100,
      type: InventoryTransactionType.STOCKTAKE_ADJUST,
      referenceType: InventoryReferenceType.STOCKTAKE,
      referenceId: 'sess-1',
    });

    // Kiểm tra đã yêu cầu lock pessimistic_write trên cả StocktakeSession và Stock
    expect(mockManager.findOne).toHaveBeenCalledWith(
      StocktakeSession,
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
    expect(mockManager.findOne).toHaveBeenCalledWith(
      Stock,
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
  });

  it('concurrent approveStocktake calls serialize via pessimistic_write lock and only 1 succeeds', async () => {
    const { service, settingRepo, dataSource } = buildService();
    settingRepo.findOne.mockResolvedValue({
      branchId: '1',
      defaultAllowedVariancePercent: 3.0,
      expiryWarningDays: 5,
      requireApprovalForStocktake: true,
      requireApprovalForWastage: false,
    });

    const sessionState: any = {
      id: 'sess-race',
      code: 'KK-CN1-RACE',
      branchId: '1',
      status: StocktakeStatus.PENDING_APPROVAL,
    };
    const itemState: any = {
      id: 'it-1',
      sessionId: 'sess-race',
      ingredientId: 'ing-1',
      ingredientName: 'Trà Ô Long',
      unit: 'g',
      systemQtyAtCount: 500,
      actualQty: 480,
      countedAt: new Date(Date.now() - 5000),
    };
    const stockState: any = {
      branchId: '1',
      ingredientId: 'ing-1',
      currentQuantity: 500,
      averageCost: 100,
    };

    // Mô phỏng DB row lock tuần tự (mutex) giống SELECT ... FOR UPDATE trong PostgreSQL
    let lockChain = Promise.resolve();
    dataSource.transaction.mockImplementation((cb: any) => {
      const run = lockChain.then(async () => {
        const manager = {
          findOne: jest.fn(async (entity: any, opts: any) => {
            if (entity === StocktakeSession) {
              if (opts?.relations?.items) return { ...sessionState, items: [itemState] };
              return sessionState;
            }
            if (entity === Stock) return stockState;
            if (entity === Ingredient) return { id: 'ing-1', name: 'Trà Ô Long', unit: 'g', branchId: '1', costPerUnit: 100 };
            return null;
          }),
          find: jest.fn(async () => [itemState]),
          create: jest.fn((_e: any, d: any) => ({ ...d })),
          save: jest.fn(async (_e: any, o: any) => o),
          createQueryBuilder: jest.fn(() => ({
            select: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getRawOne: jest.fn().mockResolvedValue({ sumDelta: 0 }),
          })),
        };
        return cb(manager);
      });
      lockChain = run.then(() => undefined, () => undefined);
      return run;
    });

    const [r1, r2] = await Promise.allSettled([
      service.approveStocktake('sess-race', 'MANAGER_1'),
      service.approveStocktake('sess-race', 'MANAGER_2'),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestException);
    // Tồn kho chỉ bị trừ 1 lần duy nhất (-20), không bao giờ trừ 2 lần (-40)
    expect(stockState.currentQuantity).toBe(480);
  });

  it('createWastage auto-approves and deducts stock with WAC unitCost when requireApprovalForWastage is false', async () => {
    const { service, settingRepo, dataSource } = buildService();
    settingRepo.findOne.mockResolvedValue({
      branchId: '1',
      defaultAllowedVariancePercent: 3.0,
      expiryWarningDays: 5,
      requireApprovalForStocktake: true,
      requireApprovalForWastage: false,
    });

    const stockState: any = {
      id: 'stk-2',
      branchId: '1',
      ingredientId: 'ing-bean',
      currentQuantity: 2000,
      averageCost: 250,
    };
    const ingState: any = {
      id: 'ing-bean',
      name: 'Cà phê hạt Robusta',
      unit: 'g',
      branchId: '1',
      currentStock: 2000,
      costPerUnit: 200,
    };

    const savedTxs: any[] = [];
    const savedWastageItems: any[] = [];
    let savedWastage: any = null;

    const mockManager = {
      findOne: jest.fn(async (entity: any, opts: any) => {
        if (entity === Ingredient) return ingState;
        if (entity === Stock) return stockState;
        if (entity === WastageRecord && opts?.relations?.items) {
          return { ...savedWastage, items: savedWastageItems };
        }
        return null;
      }),
      create: jest.fn((_entity: any, data: any) => ({ id: 'gen-id', ...data })),
      save: jest.fn(async (entity: any, obj: any) => {
        if (entity === WastageRecord) savedWastage = obj;
        if (entity === WastageItem) savedWastageItems.push(obj);
        if (entity === InventoryTransaction) savedTxs.push(obj);
        return obj;
      }),
    };

    dataSource.transaction.mockImplementation(async (cb: any) => cb(mockManager));

    const res = await service.createWastage({
      branchId: '1',
      reasonCode: InventoryReasonCode.EXPIRED,
      note: 'Hết hạn rang xay',
      createdBy: 'BARISTA_1',
      items: [{ ingredientId: 'ing-bean', quantity: 200 }],
    });

    expect(res.status).toBe(WastageStatus.APPROVED);
    expect(res.totalValue).toBe(50000); // 200g * 250đ (branch WAC)
    expect(stockState.currentQuantity).toBe(1800);
    expect(savedTxs).toHaveLength(1);
    expect(savedTxs[0]).toMatchObject({
      type: InventoryTransactionType.WASTAGE,
      reasonCode: InventoryReasonCode.EXPIRED,
      referenceType: InventoryReferenceType.WASTAGE,
      changeQuantity: -200,
      unitCost: 250,
      totalValue: 50000,
      balanceAfter: 1800,
    });
  });
});
