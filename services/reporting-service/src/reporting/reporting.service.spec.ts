import { of } from 'rxjs';
import { ReportingService } from './reporting.service';

describe('ReportingService — Mốc 3 Ca 4: Tách bạch P&L vs Cashflow (Chống trừ trùng INVENTORY_PURCHASE với COGS)', () => {
  it('Ca 4: P&L excludes INVENTORY_PURCHASE (no double-counting with COGS), includes signed inventoryLoss & OPEX, while Cashflow includes INVENTORY_PURCHASE and excludes COGS', async () => {
    const snapshotRepo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => x),
    };

    const orderClient = {
      send: jest.fn((pattern: string) => {
        if (pattern === 'get_orders') {
          return of([
            {
              id: 'ord-1',
              status: 'COMPLETED',
              finalAmount: 10_000_000, // Doanh thu thuần 10tr
              items: [{ productId: 'P1', size: 'M', quantity: 100 }], // 100 ly x 35,000đ COGS = 3,500,000đ
            },
          ]);
        }
        if (pattern === 'get_expenses') {
          return of([
            // Phiếu chi nhập hàng NCC từ PO -> CHỈ tính vào Cashflow, TUYỆT ĐỐI KHÔNG trừ vào P&L
            { id: 'exp-po', category: 'INVENTORY_PURCHASE', amount: 4_000_000 },
            // Chi lương (OPEX) -> tính vào cả P&L và Cashflow
            { id: 'exp-payroll', category: 'PAYROLL', amount: 1_500_000 },
            // Chi vặt tại quầy (OPEX) -> tính vào cả P&L và Cashflow
            { id: 'exp-cash', category: 'SHIFT_CASH', amount: 500_000 },
          ]);
        }
        return of([]);
      }),
    };

    const inventoryClient = {
      send: jest.fn((pattern: string) => {
        if (pattern === 'get_recipes') {
          return of([
            {
              productId: 'P1',
              size: 'M',
              items: [{ ingredientId: 'ing-1', quantityNeeded: 100, ingredient: { costPerUnit: 350 } }],
            },
          ]);
        }
        if (pattern === 'get_ingredients') {
          return of([{ id: 'ing-1', costPerUnit: 350 }]);
        }
        if (pattern === 'get_inventory_loss_summary') {
          return of({
            wastageLoss: 200_000,
            transferLoss: 50_000,
            stocktakeLoss: -100_000, // Kiểm kê thừa kho làm giảm thất thoát (có dấu)
            totalInventoryLoss: 150_000,
          });
        }
        return of([]);
      }),
    };

    const branchClient = {
      send: jest.fn(() => of([{ id: '1', code: 'CN01', name: 'Chi nhánh 1' }])),
    };

    const service = new ReportingService(
      snapshotRepo as any,
      orderClient as any,
      inventoryClient as any,
      branchClient as any,
    );

    const overview = await service.getOverview({
      branchId: '1',
      startDate: '2026-12-01',
      endDate: '2026-12-16',
    });

    // 1. P&L Assertions:
    // Net Revenue = 10,000,000; COGS = 3,500,000 -> Gross Profit = 6,500,000
    expect(overview.netRevenue).toBe(10_000_000);
    expect(overview.estimatedCogs).toBe(3_500_000);
    expect(overview.grossProfit).toBe(6_500_000);
    // Inventory Loss = 200k + 50k - 100k = 150,000
    expect(overview.inventoryLoss).toBe(150_000);
    // OPEX = 1,500,000 (PAYROLL) + 500,000 (SHIFT_CASH) = 2,000,000 (KHÔNG gồm 4,000,000 INVENTORY_PURCHASE!)
    expect(overview.opex).toBe(2_000_000);
    // Net Profit = 6,500,000 - 150,000 - 2,000,000 = 4,350,000
    expect(overview.netProfit).toBe(4_350_000);
    expect(overview.pnl.netProfit).toBe(4_350_000);

    // 2. Cashflow Assertions:
    // Cash Out = 4,000,000 (INVENTORY_PURCHASE) + 2,000,000 (OPEX) = 6,000,000 (KHÔNG trừ COGS)
    expect(overview.inventoryPurchaseExpense).toBe(4_000_000);
    expect(overview.totalCashOut).toBe(6_000_000);
    expect(overview.netCashflow).toBe(4_000_000);
    expect(overview.cashflow.netCashflow).toBe(4_000_000);
  });
});
