import {
  Injectable,
  Inject,
  Optional,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ClientProxy } from '@nestjs/microservices';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { firstValueFrom, timeout, catchError, of } from 'rxjs';
import { Supplier } from './entities/supplier.entity';
import {
  PurchaseOrder,
  PurchaseOrderStatus,
  PurchaseOrderSource,
} from './entities/purchase-order.entity';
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

/**
 * Công thức WAC chuẩn có chống tồn âm và chia 0:
 * - effectiveOldQty = Math.max(0, oldStockQty)
 * - Nếu effectiveOldQty === 0 -> newWAC = newUnitBaseCost
 * - Ngược lại -> (effectiveOldQty * oldWAC + addedBaseQty * newUnitBaseCost) / (effectiveOldQty + addedBaseQty)
 */
export function calculateNextWac(
  oldStockQty: number,
  oldWac: number,
  addedBaseQty: number,
  newUnitBaseCost: number,
): number {
  const safeAdded = Number(addedBaseQty);
  const safeNewCost = Number(newUnitBaseCost);
  if (!Number.isFinite(safeAdded) || safeAdded <= 0) {
    return Math.round(Number(oldWac || 0) * 100) / 100;
  }
  const effectiveOldQty = Math.max(0, Number(oldStockQty || 0));
  if (effectiveOldQty === 0) {
    return Math.round(safeNewCost * 100) / 100;
  }
  const denominator = effectiveOldQty + safeAdded;
  if (denominator <= 0) {
    return Math.round(safeNewCost * 100) / 100;
  }
  const next = (effectiveOldQty * Number(oldWac || 0) + safeAdded * safeNewCost) / denominator;
  return Math.round(next * 100) / 100;
}

@Injectable()
export class ProcurementTransferService implements OnModuleInit {
  private readonly logger = new Logger(ProcurementTransferService.name);

  constructor(
    @InjectRepository(Supplier)
    private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(PurchaseOrder)
    private readonly poRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseOrderItem)
    private readonly poItemRepo: Repository<PurchaseOrderItem>,
    @InjectRepository(PoReceipt)
    private readonly poReceiptRepo: Repository<PoReceipt>,
    @InjectRepository(StockTransfer)
    private readonly transferRepo: Repository<StockTransfer>,
    @InjectRepository(StockTransferItem)
    private readonly transferItemRepo: Repository<StockTransferItem>,
    @InjectRepository(Ingredient)
    private readonly ingredientRepo: Repository<Ingredient>,
    @InjectRepository(Stock)
    private readonly stockRepo: Repository<Stock>,
    @InjectRepository(InventoryTransaction)
    private readonly txRepo: Repository<InventoryTransaction>,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject('ORDER_SERVICE')
    private readonly orderClient?: ClientProxy,
  ) {}

  async onModuleInit() {
    try {
      await this.seedDefaultSuppliersIfEmpty();
    } catch (err: any) {
      this.logger.warn(`Supplier seed warning: ${err?.message}`);
    }
  }

  private async seedDefaultSuppliersIfEmpty() {
    const count = await this.supplierRepo.count();
    if (count > 0) return;

    await this.supplierRepo.save([
      this.supplierRepo.create({
        code: 'NCC-CAFE',
        name: 'Công ty Rang Xay Cà Phê Cao Nguyên',
        phone: '0909111222',
        email: 'sales@caonguyencoffee.vn',
        address: 'TP. Buôn Ma Thuột, Đắk Lắk',
        paymentTerms: 'Công nợ 15 ngày / Chuyển khoản',
        isActive: true,
      }),
      this.supplierRepo.create({
        code: 'NCC-SUA',
        name: 'Nhà Phân Phối Sữa & Nguyên Liệu Pha Chế Miền Nam',
        phone: '0908333444',
        email: 'order@suaphache.vn',
        address: 'Quận 7, TP. Hồ Chí Minh',
        paymentTerms: 'Thanh toán khi nhận hàng (COD)',
        isActive: true,
      }),
      this.supplierRepo.create({
        code: 'NCC-TRA',
        name: 'Hợp Tác Xá Trà & Topping Bảo Lộc',
        phone: '0912555666',
        email: 'contact@trabaoloc.vn',
        address: 'TP. Bảo Lộc, Lâm Đồng',
        paymentTerms: 'Công nợ 7 ngày',
        isActive: true,
      }),
    ]);
    this.logger.log('Seeded 3 default F&B suppliers.');
  }

  private generateCode(prefix: string, branchId: string): string {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-CN${branchId}-${ymd}-${rand}`;
  }

  /**
   * Đồng bộ ingredient.costPerUnit bằng bình quân gia quyền stock.averageCost
   * của các chi nhánh có currentQuantity > 0.
   */
  private async syncIngredientWeightedCost(
    manager: EntityManager,
    ingredientId: string,
    fallbackWac: number,
  ): Promise<number> {
    const allStocks = await manager.find(Stock, { where: { ingredientId } });
    let totalQty = 0;
    let weightedSum = 0;
    for (const s of allStocks) {
      const q = Number(s.currentQuantity || 0);
      const w = Number(s.averageCost || 0);
      if (q > 0) {
        totalQty += q;
        weightedSum += q * w;
      }
    }
    const syncedCost =
      totalQty > 0
        ? Math.round((weightedSum / totalQty) * 100) / 100
        : Math.round(Number(fallbackWac || 0) * 100) / 100;

    await manager.update(Ingredient, { id: ingredientId }, { costPerUnit: syncedCost });
    return syncedCost;
  }

  // ============================================================================
  // 1. SUPPLIERS (NHÀ CUNG CẤP)
  // ============================================================================
  async listSuppliers(includeInactive = false): Promise<Supplier[]> {
    return this.supplierRepo.find({
      where: includeInactive ? {} : { isActive: true },
      order: { name: 'ASC' },
    });
  }

  async createSupplier(dto: {
    code?: string;
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    paymentTerms?: string;
  }): Promise<Supplier> {
    const name = String(dto.name || '').trim();
    if (!name) throw new BadRequestException('Tên nhà cung cấp không được để trống');

    const code =
      String(dto.code || '').trim().toUpperCase() ||
      `NCC-${Math.floor(1000 + Math.random() * 9000)}`;

    const dup = await this.supplierRepo.findOne({ where: { code } });
    if (dup) throw new BadRequestException(`Mã nhà cung cấp "${code}" đã tồn tại`);

    return this.supplierRepo.save(
      this.supplierRepo.create({
        code,
        name,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        paymentTerms: dto.paymentTerms?.trim() || null,
        isActive: true,
      }),
    );
  }

  async updateSupplier(
    id: string,
    dto: {
      code?: string;
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      paymentTerms?: string;
      isActive?: boolean;
    },
  ): Promise<Supplier> {
    const supplier = await this.supplierRepo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('Không tìm thấy nhà cung cấp');

    if (dto.code !== undefined) {
      const nextCode = String(dto.code).trim().toUpperCase();
      if (nextCode && nextCode !== supplier.code) {
        const dup = await this.supplierRepo.findOne({ where: { code: nextCode } });
        if (dup) throw new BadRequestException(`Mã nhà cung cấp "${nextCode}" đã tồn tại`);
        supplier.code = nextCode;
      }
    }
    if (dto.name !== undefined && dto.name.trim()) supplier.name = dto.name.trim();
    if (dto.phone !== undefined) supplier.phone = dto.phone?.trim() || null;
    if (dto.email !== undefined) supplier.email = dto.email?.trim() || null;
    if (dto.address !== undefined) supplier.address = dto.address?.trim() || null;
    if (dto.paymentTerms !== undefined) supplier.paymentTerms = dto.paymentTerms?.trim() || null;
    if (dto.isActive !== undefined) supplier.isActive = Boolean(dto.isActive);

    return this.supplierRepo.save(supplier);
  }

  // ============================================================================
  // 2. PURCHASE ORDERS (ĐƠN NHẬP HÀNG) & PO_RECEIPTS (NHẬN 1 PHẦN + WAC)
  // ============================================================================
  async listPurchaseOrders(branchId?: string): Promise<PurchaseOrder[]> {
    const qb = this.poRepo
      .createQueryBuilder('po')
      .leftJoinAndSelect('po.items', 'items')
      .leftJoinAndSelect('po.receipts', 'receipts')
      .orderBy('po.createdAt', 'DESC');

    if (branchId && branchId.toUpperCase() !== 'ALL') {
      qb.where('po.branchId = :branchId', { branchId: String(branchId) });
    }
    return qb.take(60).getMany();
  }

  async getPurchaseOrderDetail(id: string): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({
      where: { id },
      relations: { items: true, receipts: true },
    });
    if (!po) throw new NotFoundException('Không tìm thấy đơn nhập hàng (PO)');
    return po;
  }

  async createPurchaseOrder(dto: {
    branchId: string;
    supplierId?: string | null;
    source?: PurchaseOrderSource | string;
    expectedDate?: string | null;
    createExpense?: boolean;
    notes?: string;
    createdBy?: string;
    items: Array<{
      ingredientId: string;
      orderedPackQty: number;
      expectedPackPrice?: number;
      purchaseUnit?: string;
      conversionFactor?: number;
    }>;
  }): Promise<PurchaseOrder> {
    const branchId = String(dto.branchId || '').trim();
    if (!branchId || branchId.toUpperCase() === 'ALL') {
      throw new BadRequestException('Vui lòng chọn 1 chi nhánh cụ thể để tạo đơn nhập hàng');
    }
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Đơn nhập hàng phải có ít nhất 1 nguyên liệu');
    }

    let supplier: Supplier | null = null;
    if (dto.supplierId) {
      supplier = await this.supplierRepo.findOne({ where: { id: dto.supplierId } });
      if (!supplier) throw new NotFoundException('Không tìm thấy nhà cung cấp đã chọn');
    }

    const poItems: PurchaseOrderItem[] = [];
    let totalExpectedAmount = 0;

    for (const row of dto.items) {
      const ing = await this.ingredientRepo.findOne({ where: { id: row.ingredientId } });
      if (!ing) throw new NotFoundException(`Không tìm thấy nguyên liệu ${row.ingredientId}`);

      const orderedPackQty = Number(row.orderedPackQty);
      if (!Number.isFinite(orderedPackQty) || orderedPackQty <= 0) {
        throw new BadRequestException(`Số lượng đặt của "${ing.name}" phải lớn hơn 0`);
      }

      const conversionFactor = Math.max(
        0.0001,
        Number(row.conversionFactor ?? ing.conversionFactor ?? 1),
      );
      const purchaseUnit = row.purchaseUnit?.trim() || ing.purchaseUnit || ing.unit;
      const expectedPackPrice =
        row.expectedPackPrice !== undefined && Number.isFinite(Number(row.expectedPackPrice))
          ? Math.max(0, Number(row.expectedPackPrice))
          : Math.round(Number(ing.costPerUnit || 0) * conversionFactor * 100) / 100;

      totalExpectedAmount += orderedPackQty * expectedPackPrice;

      poItems.push(
        this.poItemRepo.create({
          ingredientId: ing.id,
          ingredientName: ing.name,
          baseUnit: ing.unit,
          purchaseUnit,
          conversionFactor,
          orderedPackQty,
          receivedPackQty: 0,
          expectedPackPrice,
          lastActualPackPrice: null,
        }),
      );
    }

    const po = await this.poRepo.save(
      this.poRepo.create({
        code: this.generateCode('PO', branchId),
        branchId,
        supplierId: supplier?.id || null,
        supplierName: supplier?.name || null,
        status: PurchaseOrderStatus.DRAFT,
        source:
          dto.source === PurchaseOrderSource.AI_FORECAST
            ? PurchaseOrderSource.AI_FORECAST
            : PurchaseOrderSource.MANUAL,
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
        totalExpectedAmount: Math.round(totalExpectedAmount * 100) / 100,
        totalReceivedAmount: 0,
        createExpense: dto.createExpense !== undefined ? Boolean(dto.createExpense) : true,
        notes: dto.notes?.trim() || null,
        createdBy: dto.createdBy || 'ADMIN',
        items: poItems,
      }),
    );

    return this.getPurchaseOrderDetail(po.id);
  }

  /**
   * Tạo PO nháp 1-chạm từ AI Forecast:
   * - Quy đổi ngược sang đơn vị mua làm tròn lên: orderedPackQty = Math.ceil(suggestedBaseQty / conversionFactor)
   * - Tự động gom các nguyên liệu cùng defaultSupplierId vào chung 1 PO DRAFT
   * - Các nguyên liệu chưa gắn NCC gom chung vào 1 PO nháp (supplierId = null) để Quản lý chọn NCC
   */
  async createPurchaseOrdersFromForecast(dto: {
    branchId: string;
    createdBy?: string;
    notes?: string;
    items: Array<{ ingredientId: string; suggestedBaseQty: number }>;
  }): Promise<{ createdCount: number; purchaseOrders: PurchaseOrder[] }> {
    const branchId = String(dto.branchId || '').trim();
    if (!branchId || branchId.toUpperCase() === 'ALL') {
      throw new BadRequestException('Vui lòng chọn 1 chi nhánh cụ thể để tạo PO từ AI Dự báo');
    }

    const validInputs = (dto.items || []).filter(
      (i) => i.ingredientId && Number(i.suggestedBaseQty) > 0,
    );
    if (validInputs.length === 0) {
      throw new BadRequestException('Không có nguyên liệu nào cần đề xuất nhập hàng (suggestedRestock > 0)');
    }

    const groups = new Map<
      string,
      {
        supplierId: string | null;
        singleUnassignedName?: string;
        items: Array<{
          ingredientId: string;
          orderedPackQty: number;
          expectedPackPrice: number;
          purchaseUnit: string;
          conversionFactor: number;
        }>;
      }
    >();

    for (const inp of validInputs) {
      const ing = await this.ingredientRepo.findOne({ where: { id: inp.ingredientId } });
      if (!ing) continue;

      const conversionFactor = Math.max(0.0001, Number(ing.conversionFactor || 1));
      const orderedPackQty = Math.ceil(Number(inp.suggestedBaseQty) / conversionFactor);
      if (orderedPackQty <= 0) continue;

      const stock = await this.stockRepo.findOne({
        where: { branchId, ingredientId: ing.id },
      });
      const baseUnitCost = Number(stock?.averageCost || ing.costPerUnit || 0);
      const expectedPackPrice = Math.round(baseUnitCost * conversionFactor * 100) / 100;

      // Nguyên liệu cùng defaultSupplierId gom chung 1 PO;
      // Nguyên liệu CHƯA gán NCC tách mỗi món 1 PO nháp riêng để tránh nhồi chung nhiều món khác NCC.
      const hasSupplier = Boolean(ing.defaultSupplierId && String(ing.defaultSupplierId).trim());
      const groupKey = hasSupplier
        ? `SUP:${String(ing.defaultSupplierId).trim()}`
        : `UNASSIGNED:${ing.id}`;
      const bucket = groups.get(groupKey) || {
        supplierId: hasSupplier ? String(ing.defaultSupplierId).trim() : null,
        singleUnassignedName: hasSupplier ? undefined : ing.name,
        items: [],
      };
      bucket.items.push({
        ingredientId: ing.id,
        orderedPackQty,
        expectedPackPrice,
        purchaseUnit: ing.purchaseUnit || ing.unit,
        conversionFactor,
      });
      groups.set(groupKey, bucket);
    }

    if (groups.size === 0) {
      throw new BadRequestException('Không tìm thấy nguyên liệu hợp lệ để khởi tạo PO nháp');
    }

    const createdPOs: PurchaseOrder[] = [];
    for (const bucket of groups.values()) {
      const po = await this.createPurchaseOrder({
        branchId,
        supplierId: bucket.supplierId,
        source: PurchaseOrderSource.AI_FORECAST,
        createExpense: true,
        createdBy: dto.createdBy || 'AI_FORECAST',
        notes:
          dto.notes ||
          (bucket.supplierId
            ? 'PO nháp tạo tự động từ AI Dự báo nhập kho 7 ngày'
            : `PO nháp từ AI Dự báo cho "${bucket.singleUnassignedName || 'nguyên liệu'}" (chưa gán NCC — vui lòng chọn NCC trước khi đặt)`),
        items: bucket.items,
      });
      createdPOs.push(po);
    }

    return { createdCount: createdPOs.length, purchaseOrders: createdPOs };
  }

  async updateDraftPurchaseOrder(
    poId: string,
    dto: { supplierId?: string | null; createExpense?: boolean; notes?: string; expectedDate?: string | null },
  ): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({ where: { id: poId } });
    if (!po) throw new NotFoundException('Không tìm thấy đơn nhập hàng');
    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException('Chỉ có thể cập nhật thông tin khi PO đang ở trạng thái DRAFT');
    }
    if (dto.supplierId !== undefined) {
      if (dto.supplierId) {
        const sup = await this.supplierRepo.findOne({ where: { id: dto.supplierId } });
        if (!sup) throw new NotFoundException('Không tìm thấy nhà cung cấp');
        po.supplierId = sup.id;
        po.supplierName = sup.name;
      } else {
        po.supplierId = null;
        po.supplierName = null;
      }
    }
    if (dto.createExpense !== undefined) po.createExpense = Boolean(dto.createExpense);
    if (dto.notes !== undefined) po.notes = dto.notes?.trim() || null;
    if (dto.expectedDate !== undefined) {
      po.expectedDate = dto.expectedDate ? new Date(dto.expectedDate) : null;
    }
    await this.poRepo.save(po);
    return this.getPurchaseOrderDetail(poId);
  }

  async confirmPurchaseOrder(poId: string, approvedBy: string): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({ where: { id: poId }, relations: { items: true } });
    if (!po) throw new NotFoundException('Không tìm thấy đơn nhập hàng');
    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException(`PO đang ở trạng thái ${po.status}, không thể xác nhận đặt hàng`);
    }
    if (!po.supplierId) {
      throw new BadRequestException('Vui lòng chọn Nhà cung cấp cho đơn nhập hàng trước khi xác nhận đặt (ORDERED)');
    }
    if (!po.items || po.items.length === 0) {
      throw new BadRequestException('Đơn nhập hàng không có nguyên liệu nào');
    }
    po.status = PurchaseOrderStatus.ORDERED;
    po.approvedBy = approvedBy || 'ADMIN';
    await this.poRepo.save(po);
    return this.getPurchaseOrderDetail(poId);
  }

  async cancelPurchaseOrder(poId: string): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({ where: { id: poId } });
    if (!po) throw new NotFoundException('Không tìm thấy đơn nhập hàng');
    if (
      po.status === PurchaseOrderStatus.RECEIVED ||
      po.status === PurchaseOrderStatus.PARTIALLY_RECEIVED
    ) {
      throw new BadRequestException('Không thể hủy PO đã phát sinh đợt nhận hàng!');
    }
    po.status = PurchaseOrderStatus.CANCELLED;
    await this.poRepo.save(po);
    return this.getPurchaseOrderDetail(poId);
  }

  /**
   * Nhận hàng PO (hỗ trợ nhận 1 phần nhiều đợt) + Quy đổi UoM + Tính WAC đa chi nhánh chống tồn âm/chia 0
   * + Đồng bộ ingredient.costPerUnit + Publish RabbitMQ `inventory.po_received` SAU KHI COMMIT DB.
   */
  async receivePurchaseOrder(
    poId: string,
    dto: {
      receivedBy?: string;
      notes?: string;
      items: Array<{
        poItemId?: string;
        ingredientId: string;
        deltaPackQty: number;
        actualPackPrice: number;
      }>;
    },
  ): Promise<{ purchaseOrder: PurchaseOrder; receipt: PoReceipt }> {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Vui lòng nhập ít nhất 1 dòng nguyên liệu nhận hàng');
    }

    const txResult = await this.dataSource.transaction(async (manager) => {
      const po = await manager.findOne(PurchaseOrder, {
        where: { id: poId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!po) throw new NotFoundException('Không tìm thấy đơn nhập hàng');
      if (
        po.status !== PurchaseOrderStatus.ORDERED &&
        po.status !== PurchaseOrderStatus.PARTIALLY_RECEIVED
      ) {
        throw new BadRequestException(
          `PO đang ở trạng thái ${po.status}. Chỉ được nhận hàng khi PO ở trạng thái ORDERED hoặc PARTIALLY_RECEIVED`,
        );
      }

      const poItems = await manager.find(PurchaseOrderItem, {
        where: { poId: po.id },
        order: { ingredientId: 'ASC' },
      });
      const itemByIng = new Map(poItems.map((i) => [i.ingredientId, i]));
      const itemById = new Map(poItems.map((i) => [i.id, i]));

      // Lọc các dòng nhận > 0 và sort theo ingredientId ASC chống deadlock
      const normalizedLines = dto.items
        .map((line) => {
          const target =
            (line.poItemId ? itemById.get(line.poItemId) : undefined) ||
            itemByIng.get(line.ingredientId);
          return {
            poItem: target,
            ingredientId: target?.ingredientId || line.ingredientId,
            deltaPackQty: Number(line.deltaPackQty),
            actualPackPrice: Number(line.actualPackPrice),
          };
        })
        .filter((l) => Number.isFinite(l.deltaPackQty) && l.deltaPackQty > 0)
        .sort((a, b) => String(a.ingredientId).localeCompare(String(b.ingredientId)));

      if (normalizedLines.length === 0) {
        throw new BadRequestException('Số lượng nhận (deltaPackQty) phải lớn hơn 0 ít nhất ở 1 dòng');
      }

      const receipt = await manager.save(
        PoReceipt,
        manager.create(PoReceipt, {
          receiptCode: this.generateCode('PNK', po.branchId),
          poId: po.id,
          receivedBy: dto.receivedBy || 'MANAGER',
          totalReceiptAmount: 0,
          expenseSynced: false,
          notes: dto.notes?.trim() || null,
        }),
      );

      let totalReceiptAmount = 0;

      for (const line of normalizedLines) {
        const poItem = line.poItem;
        if (!poItem) {
          throw new NotFoundException(`Nguyên liệu ${line.ingredientId} không nằm trong PO ${po.code}`);
        }
        if (!Number.isFinite(line.actualPackPrice) || line.actualPackPrice < 0) {
          throw new BadRequestException(`Đơn giá thực tế của "${poItem.ingredientName}" phải >= 0`);
        }

        const orderedPack = Number(poItem.orderedPackQty || 0);
        const alreadyReceived = Number(poItem.receivedPackQty || 0);
        const remainingPack = Math.round((orderedPack - alreadyReceived) * 10000) / 10000;
        if (line.deltaPackQty > remainingPack + 0.0001) {
          throw new BadRequestException(
            `Số lượng nhận (${line.deltaPackQty}) vượt quá số lượng còn lại (${remainingPack}) của "${poItem.ingredientName}"`,
          );
        }

        const conversionFactor = Math.max(0.0001, Number(poItem.conversionFactor || 1));
        const addedBaseQty = Math.round(line.deltaPackQty * conversionFactor * 100) / 100;
        const newUnitBaseCost =
          Math.round((line.actualPackPrice / conversionFactor) * 100) / 100;
        const lineReceiptAmount =
          Math.round(line.deltaPackQty * line.actualPackPrice * 100) / 100;
        totalReceiptAmount += lineReceiptAmount;

        // Lock stock(branchId, ingredientId)
        let stock = await manager.findOne(Stock, {
          where: { branchId: po.branchId, ingredientId: poItem.ingredientId },
          lock: { mode: 'pessimistic_write' },
        });
        const ing = await manager.findOne(Ingredient, { where: { id: poItem.ingredientId } });

        if (!stock) {
          stock = manager.create(Stock, {
            branchId: po.branchId,
            ingredientId: poItem.ingredientId,
            currentQuantity: 0,
            averageCost: Number(ing?.costPerUnit || 0),
          });
        }

        const oldStockQty = Number(stock.currentQuantity || 0);
        const oldWac = Number(stock.averageCost || ing?.costPerUnit || 0);
        const newWac = calculateNextWac(oldStockQty, oldWac, addedBaseQty, newUnitBaseCost);
        const newQty = Math.round((oldStockQty + addedBaseQty) * 100) / 100;

        stock.averageCost = newWac;
        stock.currentQuantity = newQty;
        await manager.save(Stock, stock);

        if (ing && po.branchId === (ing.branchId || '1')) {
          ing.currentStock = newQty;
          await manager.save(Ingredient, ing);
        }

        // Đồng bộ ingredient.costPerUnit bằng bình quân gia quyền các chi nhánh có tồn > 0
        await this.syncIngredientWeightedCost(manager, poItem.ingredientId, newWac);

        poItem.receivedPackQty = Math.round((alreadyReceived + line.deltaPackQty) * 10000) / 10000;
        poItem.lastActualPackPrice = line.actualPackPrice;
        await manager.save(PurchaseOrderItem, poItem);

        await manager.save(
          InventoryTransaction,
          manager.create(InventoryTransaction, {
            branchId: po.branchId,
            itemId: poItem.ingredientId,
            ingredientId: poItem.ingredientId,
            itemName: poItem.ingredientName || ing?.name || poItem.ingredientId,
            unit: poItem.baseUnit || ing?.unit || '',
            changeQuantity: addedBaseQty,
            changeAmount: addedBaseQty,
            balanceAfter: newQty,
            unitCost: newUnitBaseCost,
            totalValue: lineReceiptAmount,
            type: InventoryTransactionType.PO_RECEIPT,
            reasonCode: null,
            referenceType: InventoryReferenceType.PO_RECEIPT,
            referenceId: receipt.id,
            note: `Nhập PO ${po.code} (${receipt.receiptCode}): +${line.deltaPackQty} ${poItem.purchaseUnit || poItem.baseUnit} (= ${addedBaseQty} ${poItem.baseUnit}), WAC mới: ${newWac}đ`,
          }),
        );
      }

      receipt.totalReceiptAmount = Math.round(totalReceiptAmount * 100) / 100;
      await manager.save(PoReceipt, receipt);

      const allFullyReceived = poItems.every(
        (it) => Number(it.receivedPackQty || 0) >= Number(it.orderedPackQty || 0) - 0.0001,
      );
      po.totalReceivedAmount =
        Math.round((Number(po.totalReceivedAmount || 0) + receipt.totalReceiptAmount) * 100) / 100;
      po.status = allFullyReceived
        ? PurchaseOrderStatus.RECEIVED
        : PurchaseOrderStatus.PARTIALLY_RECEIVED;
      await manager.save(PurchaseOrder, po);

      const updatedPo = await manager.findOne(PurchaseOrder, {
        where: { id: po.id },
        relations: { items: true, receipts: true },
      });

      return { purchaseOrder: updatedPo!, receipt };
    });

    // SAU KHI COMMIT DB TRANSACTION -> Publish RabbitMQ event `inventory.po_received` (Idempotent)
    if (
      txResult.purchaseOrder.createExpense &&
      Number(txResult.receipt.totalReceiptAmount) > 0 &&
      this.orderClient
    ) {
      const payload = {
        idempotencyKey: `po-receipt-${txResult.receipt.id}`,
        receiptId: txResult.receipt.id,
        receiptCode: txResult.receipt.receiptCode,
        poId: txResult.purchaseOrder.id,
        poCode: txResult.purchaseOrder.code,
        branchId: txResult.purchaseOrder.branchId,
        supplierId: txResult.purchaseOrder.supplierId,
        supplierName: txResult.purchaseOrder.supplierName || 'Nhà cung cấp',
        amount: Number(txResult.receipt.totalReceiptAmount),
        category: 'INVENTORY_PURCHASE',
        fundingSource: 'COMPANY_FUND',
        receivedBy: txResult.receipt.receivedBy || 'MANAGER',
        occurredAt: (txResult.receipt.receivedAt || new Date()).toISOString(),
      };

      try {
        await firstValueFrom(
          this.orderClient.emit('inventory.po_received', payload).pipe(
            timeout(5000),
            catchError((err) => {
              this.logger.error(`Failed emitting inventory.po_received: ${err?.message}`);
              return of(null);
            }),
          ),
        );
        await this.poReceiptRepo.update({ id: txResult.receipt.id }, { expenseSynced: true });
        txResult.receipt.expenseSynced = true;
      } catch (err: any) {
        this.logger.error(`RabbitMQ inventory.po_received error: ${err?.message}`);
      }
    }

    return txResult;
  }

  // ============================================================================
  // 3. STOCK TRANSFERS (CHUYỂN KHO NỘI BỘ ĐA CHI NHÁNH)
  // ============================================================================
  async listTransfers(branchId?: string): Promise<StockTransfer[]> {
    const qb = this.transferRepo
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.items', 'items')
      .orderBy('t.createdAt', 'DESC');

    if (branchId && branchId.toUpperCase() !== 'ALL') {
      qb.where('(t.fromBranchId = :branchId OR t.toBranchId = :branchId)', {
        branchId: String(branchId),
      });
    }
    return qb.take(60).getMany();
  }

  async getTransferDetail(id: string): Promise<StockTransfer> {
    const transfer = await this.transferRepo.findOne({
      where: { id },
      relations: { items: true },
    });
    if (!transfer) throw new NotFoundException('Không tìm thấy phiếu chuyển kho');
    return transfer;
  }

  async createTransfer(dto: {
    fromBranchId: string;
    toBranchId: string;
    requestedBy?: string;
    notes?: string;
    items: Array<{ ingredientId: string; requestedQty: number }>;
  }): Promise<StockTransfer> {
    const fromBranchId = String(dto.fromBranchId || '').trim();
    const toBranchId = String(dto.toBranchId || '').trim();
    if (!fromBranchId || !toBranchId) {
      throw new BadRequestException('Vui lòng chọn cả chi nhánh xuất và chi nhánh nhận');
    }
    if (fromBranchId === toBranchId) {
      throw new BadRequestException('Chi nhánh xuất và chi nhánh nhận phải khác nhau');
    }
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Phiếu chuyển kho phải có ít nhất 1 nguyên liệu');
    }

    // Gom trùng ingredientId
    const mergedMap = new Map<string, number>();
    for (const row of dto.items) {
      const q = Number(row.requestedQty);
      if (row.ingredientId && Number.isFinite(q) && q > 0) {
        mergedMap.set(
          row.ingredientId,
          Math.round(((mergedMap.get(row.ingredientId) || 0) + q) * 100) / 100,
        );
      }
    }
    if (mergedMap.size === 0) {
      throw new BadRequestException('Số lượng chuyển kho phải lớn hơn 0');
    }

    const items: StockTransferItem[] = [];
    for (const [ingredientId, requestedQty] of Array.from(mergedMap.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const ing = await this.ingredientRepo.findOne({ where: { id: ingredientId } });
      if (!ing) throw new NotFoundException(`Không tìm thấy nguyên liệu ${ingredientId}`);
      items.push(
        this.transferItemRepo.create({
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          requestedQty,
          shippedQty: 0,
          receivedQty: 0,
          lossQty: 0,
          unitCostSnapshot: 0,
        }),
      );
    }

    const saved = await this.transferRepo.save(
      this.transferRepo.create({
        code: this.generateCode('CK', fromBranchId),
        fromBranchId,
        toBranchId,
        status: StockTransferStatus.REQUESTED,
        requestedBy: dto.requestedBy || 'MANAGER',
        notes: dto.notes?.trim() || null,
        items,
      }),
    );

    return this.getTransferDetail(saved.id);
  }

  /**
   * Duyệt xuất kho (REQUESTED -> IN_TRANSIT):
   * - Chỉ MANAGER của fromBranchId hoặc ADMIN
   * - Lock stock_transfers & stock(fromBranchId) bằng pessimistic_write (đã sort ingredientId ASC)
   * - Kiểm tra đủ tồn -> trừ kho (TRANSFER_OUT) + lưu unitCostSnapshot = fromStock.averageCost
   * - Chưa cộng CN nhận!
   */
  async shipTransfer(
    transferId: string,
    dto: {
      actorRole?: string;
      actorBranchId?: string | null;
      shippedBy?: string;
      items?: Array<{ ingredientId: string; shippedQty: number }>;
    },
  ): Promise<StockTransfer> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(StockTransfer, {
        where: { id: transferId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transfer) throw new NotFoundException('Không tìm thấy phiếu chuyển kho');

      const role = String(dto.actorRole || 'ADMIN').toUpperCase();
      if (role !== 'ADMIN' && String(dto.actorBranchId || '') !== String(transfer.fromBranchId)) {
        throw new ForbiddenException(
          `Chỉ Quản lý Chi nhánh xuất (CN ${transfer.fromBranchId}) hoặc ADMIN mới có quyền duyệt xuất kho!`,
        );
      }

      if (transfer.status !== StockTransferStatus.REQUESTED) {
        throw new BadRequestException(
          `Phiếu chuyển kho đang ở trạng thái ${transfer.status}, không thể duyệt xuất lại!`,
        );
      }

      const items = await manager.find(StockTransferItem, {
        where: { transferId: transfer.id },
        order: { ingredientId: 'ASC' }, // Sort cố định chống deadlock
      });

      const overrideMap = new Map<string, number>();
      if (Array.isArray(dto.items)) {
        for (const it of dto.items) {
          if (it.ingredientId && Number.isFinite(Number(it.shippedQty))) {
            overrideMap.set(it.ingredientId, Number(it.shippedQty));
          }
        }
      }

      for (const item of items) {
        const shippedQty =
          overrideMap.has(item.ingredientId)
            ? Number(overrideMap.get(item.ingredientId))
            : Number(item.requestedQty);
        if (!Number.isFinite(shippedQty) || shippedQty <= 0) {
          throw new BadRequestException(`Số lượng xuất của "${item.ingredientName}" phải > 0`);
        }

        const fromStock = await manager.findOne(Stock, {
          where: { branchId: transfer.fromBranchId, ingredientId: item.ingredientId },
          lock: { mode: 'pessimistic_write' },
        });
        const ing = await manager.findOne(Ingredient, { where: { id: item.ingredientId } });

        const available = Number(fromStock?.currentQuantity || 0);
        if (!fromStock || available < shippedQty) {
          throw new BadRequestException(
            `Chi nhánh ${transfer.fromBranchId} không đủ tồn kho "${item.ingredientName}" (Hiện có: ${available}, cần xuất: ${shippedQty})`,
          );
        }

        const unitCostSnapshot = Number(fromStock.averageCost || ing?.costPerUnit || 0);
        const newFromQty = Math.round((available - shippedQty) * 100) / 100;

        fromStock.currentQuantity = newFromQty;
        await manager.save(Stock, fromStock);

        if (ing && transfer.fromBranchId === (ing.branchId || '1')) {
          ing.currentStock = newFromQty;
          await manager.save(Ingredient, ing);
        }

        item.shippedQty = shippedQty;
        item.unitCostSnapshot = unitCostSnapshot;
        await manager.save(StockTransferItem, item);

        await manager.save(
          InventoryTransaction,
          manager.create(InventoryTransaction, {
            branchId: transfer.fromBranchId,
            itemId: item.ingredientId,
            ingredientId: item.ingredientId,
            itemName: item.ingredientName || ing?.name || item.ingredientId,
            unit: item.unit || ing?.unit || '',
            changeQuantity: -shippedQty,
            changeAmount: -shippedQty,
            balanceAfter: newFromQty,
            unitCost: unitCostSnapshot,
            totalValue: Math.round(shippedQty * unitCostSnapshot * 100) / 100,
            type: InventoryTransactionType.TRANSFER_OUT,
            reasonCode: null,
            referenceType: InventoryReferenceType.TRANSFER,
            referenceId: transfer.id,
            note: `Xuất chuyển kho ${transfer.code} sang CN ${transfer.toBranchId}`,
          }),
        );
      }

      transfer.status = StockTransferStatus.IN_TRANSIT;
      transfer.shippedAt = new Date();
      transfer.shippedBy = dto.shippedBy || 'MANAGER';
      await manager.save(StockTransfer, transfer);

      const saved = await manager.findOne(StockTransfer, {
        where: { id: transfer.id },
        relations: { items: true },
      });
      return saved!;
    });
  }

  /**
   * Duyệt nhận hàng chuyển kho (IN_TRANSIT -> RECEIVED):
   * - Chỉ MANAGER của toBranchId hoặc ADMIN
   * - Lock stock_transfers & stock(toBranchId) bằng pessimistic_write (sort ingredientId ASC)
   * - Cộng receivedQty (TRANSFER_IN) & tính lại toStock.averageCost theo WAC bằng unitCostSnapshot
   * - Nếu lossQty = shippedQty - receivedQty > 0 -> ghi nhận thêm 1 dòng TRANSFER_LOSS (không trừ tồn thêm)
   */
  async receiveTransfer(
    transferId: string,
    dto: {
      actorRole?: string;
      actorBranchId?: string | null;
      receivedBy?: string;
      items?: Array<{ ingredientId: string; receivedQty: number }>;
    },
  ): Promise<StockTransfer> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(StockTransfer, {
        where: { id: transferId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transfer) throw new NotFoundException('Không tìm thấy phiếu chuyển kho');

      const role = String(dto.actorRole || 'ADMIN').toUpperCase();
      if (role !== 'ADMIN' && String(dto.actorBranchId || '') !== String(transfer.toBranchId)) {
        throw new ForbiddenException(
          `Chỉ Quản lý Chi nhánh nhận (CN ${transfer.toBranchId}) hoặc ADMIN mới có quyền duyệt nhận kho!`,
        );
      }

      if (transfer.status !== StockTransferStatus.IN_TRANSIT) {
        throw new BadRequestException(
          `Phiếu chuyển kho đang ở trạng thái ${transfer.status}, chỉ duyệt nhận khi đang IN_TRANSIT!`,
        );
      }

      const items = await manager.find(StockTransferItem, {
        where: { transferId: transfer.id },
        order: { ingredientId: 'ASC' },
      });

      const receivedMap = new Map<string, number>();
      if (Array.isArray(dto.items)) {
        for (const it of dto.items) {
          if (it.ingredientId && Number.isFinite(Number(it.receivedQty))) {
            receivedMap.set(it.ingredientId, Number(it.receivedQty));
          }
        }
      }

      for (const item of items) {
        const shippedQty = Number(item.shippedQty || 0);
        const receivedQty = receivedMap.has(item.ingredientId)
          ? Number(receivedMap.get(item.ingredientId))
          : shippedQty;

        if (!Number.isFinite(receivedQty) || receivedQty < 0 || receivedQty > shippedQty) {
          throw new BadRequestException(
            `Số lượng nhận của "${item.ingredientName}" phải nằm trong [0, ${shippedQty}]`,
          );
        }

        const lossQty = Math.round((shippedQty - receivedQty) * 100) / 100;
        const unitCostSnapshot = Number(item.unitCostSnapshot || 0);

        let toStock = await manager.findOne(Stock, {
          where: { branchId: transfer.toBranchId, ingredientId: item.ingredientId },
          lock: { mode: 'pessimistic_write' },
        });
        const ing = await manager.findOne(Ingredient, { where: { id: item.ingredientId } });

        if (!toStock) {
          toStock = manager.create(Stock, {
            branchId: transfer.toBranchId,
            ingredientId: item.ingredientId,
            currentQuantity: 0,
            averageCost: unitCostSnapshot || Number(ing?.costPerUnit || 0),
          });
        }

        const oldToQty = Number(toStock.currentQuantity || 0);
        const oldToWac = Number(toStock.averageCost || ing?.costPerUnit || 0);
        const newToWac =
          receivedQty > 0
            ? calculateNextWac(oldToQty, oldToWac, receivedQty, unitCostSnapshot)
            : oldToWac;
        const newToQty = Math.round((oldToQty + receivedQty) * 100) / 100;

        toStock.averageCost = newToWac;
        toStock.currentQuantity = newToQty;
        await manager.save(Stock, toStock);

        if (ing && transfer.toBranchId === (ing.branchId || '1')) {
          ing.currentStock = newToQty;
          await manager.save(Ingredient, ing);
        }

        await this.syncIngredientWeightedCost(manager, item.ingredientId, newToWac);

        item.receivedQty = receivedQty;
        item.lossQty = lossQty;
        await manager.save(StockTransferItem, item);

        if (receivedQty > 0) {
          await manager.save(
            InventoryTransaction,
            manager.create(InventoryTransaction, {
              branchId: transfer.toBranchId,
              itemId: item.ingredientId,
              ingredientId: item.ingredientId,
              itemName: item.ingredientName || ing?.name || item.ingredientId,
              unit: item.unit || ing?.unit || '',
              changeQuantity: receivedQty,
              changeAmount: receivedQty,
              balanceAfter: newToQty,
              unitCost: unitCostSnapshot,
              totalValue: Math.round(receivedQty * unitCostSnapshot * 100) / 100,
              type: InventoryTransactionType.TRANSFER_IN,
              reasonCode: null,
              referenceType: InventoryReferenceType.TRANSFER,
              referenceId: transfer.id,
              note: `Nhận chuyển kho ${transfer.code} từ CN ${transfer.fromBranchId} (WAC mới: ${newToWac}đ)`,
            }),
          );
        }

        if (lossQty > 0) {
          // Ghi nhận hao hụt vận chuyển (KHÔNG trừ tồn thêm vì đã trừ đủ ở CN xuất)
          await manager.save(
            InventoryTransaction,
            manager.create(InventoryTransaction, {
              branchId: transfer.toBranchId,
              itemId: item.ingredientId,
              ingredientId: item.ingredientId,
              itemName: item.ingredientName || ing?.name || item.ingredientId,
              unit: item.unit || ing?.unit || '',
              changeQuantity: -lossQty,
              changeAmount: -lossQty,
              balanceAfter: newToQty,
              unitCost: unitCostSnapshot,
              totalValue: Math.round(lossQty * unitCostSnapshot * 100) / 100,
              type: InventoryTransactionType.TRANSFER_LOSS,
              reasonCode: InventoryReasonCode.TRANSFER_LOSS,
              referenceType: InventoryReferenceType.TRANSFER,
              referenceId: transfer.id,
              note: `Hao hụt vận chuyển ${transfer.code} (Xuất: ${shippedQty}, Nhận: ${receivedQty}, Hao hụt: ${lossQty})`,
            }),
          );
        }
      }

      transfer.status = StockTransferStatus.RECEIVED;
      transfer.receivedAt = new Date();
      transfer.receivedBy = dto.receivedBy || 'MANAGER';
      await manager.save(StockTransfer, transfer);

      const saved = await manager.findOne(StockTransfer, {
        where: { id: transfer.id },
        relations: { items: true },
      });
      return saved!;
    });
  }

  async rejectOrCancelTransfer(
    transferId: string,
    status: StockTransferStatus.REJECTED | StockTransferStatus.CANCELLED,
  ): Promise<StockTransfer> {
    const transfer = await this.transferRepo.findOne({ where: { id: transferId } });
    if (!transfer) throw new NotFoundException('Không tìm thấy phiếu chuyển kho');
    if (transfer.status !== StockTransferStatus.REQUESTED) {
      throw new BadRequestException(
        `Chỉ có thể hủy/từ chối phiếu chuyển kho đang ở trạng thái REQUESTED (hiện tại: ${transfer.status})`,
      );
    }
    transfer.status = status;
    await this.transferRepo.save(transfer);
    return this.getTransferDetail(transferId);
  }

  // ============================================================================
  // 4. BÁO CÁO THẤT THOÁT KHO CHO P&L (CÓ DẤU CHO STOCKTAKE_ADJUST)
  // ============================================================================
  async getInventoryLossSummary(params: {
    branchId?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<{
    wastageLoss: number;
    transferLoss: number;
    stocktakeLoss: number;
    totalInventoryLoss: number;
  }> {
    const qb = this.txRepo
      .createQueryBuilder('tx')
      .where('tx.type IN (:...lossTypes)', {
        lossTypes: [
          InventoryTransactionType.WASTAGE,
          InventoryTransactionType.TRANSFER_LOSS,
          InventoryTransactionType.STOCKTAKE_ADJUST,
        ],
      });

    if (params.branchId && String(params.branchId).toUpperCase() !== 'ALL') {
      qb.andWhere('tx.branchId = :branchId', { branchId: String(params.branchId) });
    }
    if (params.fromDate) {
      qb.andWhere('tx.createdAt >= :fromDate', { fromDate: new Date(params.fromDate) });
    }
    if (params.toDate) {
      qb.andWhere('tx.createdAt <= :toDate', { toDate: new Date(params.toDate) });
    }

    const txs = await qb.getMany();

    let wastageLoss = 0;
    let transferLoss = 0;
    let stocktakeLoss = 0;

    for (const tx of txs) {
      const qty = Number(tx.changeQuantity ?? tx.changeAmount ?? 0);
      const unitCost = Number(tx.unitCost || 0);

      if (tx.type === InventoryTransactionType.WASTAGE) {
        // WASTAGE luôn là chi phí thất thoát (+)
        wastageLoss += Number(tx.totalValue || Math.abs(qty) * unitCost);
      } else if (tx.type === InventoryTransactionType.TRANSFER_LOSS) {
        // TRANSFER_LOSS luôn là chi phí thất thoát (+)
        transferLoss += Number(tx.totalValue || Math.abs(qty) * unitCost);
      } else if (tx.type === InventoryTransactionType.STOCKTAKE_ADJUST) {
        // BẮT BUỘC tính CÓ DẤU: lossAmount = -quantityChange * unitCost
        // (quantityChange < 0 -> lỗ dương; quantityChange > 0 -> thừa kho làm giảm lỗ)
        stocktakeLoss += -qty * unitCost;
      }
    }

    wastageLoss = Math.round(wastageLoss);
    transferLoss = Math.round(transferLoss);
    stocktakeLoss = Math.round(stocktakeLoss);
    const totalInventoryLoss = wastageLoss + transferLoss + stocktakeLoss;

    return {
      wastageLoss,
      transferLoss,
      stocktakeLoss,
      totalInventoryLoss,
    };
  }
}
