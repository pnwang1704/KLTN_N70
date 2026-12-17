import {
  Injectable,
  BadRequestException,
  NotFoundException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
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

@Injectable()
export class StocktakeWastageService implements OnModuleInit {
  private readonly logger = new Logger(StocktakeWastageService.name);

  constructor(
    @InjectRepository(InventorySetting)
    private readonly settingRepo: Repository<InventorySetting>,
    @InjectRepository(StocktakeSession)
    private readonly sessionRepo: Repository<StocktakeSession>,
    @InjectRepository(StocktakeItem)
    private readonly sessionItemRepo: Repository<StocktakeItem>,
    @InjectRepository(WastageRecord)
    private readonly wastageRepo: Repository<WastageRecord>,
    @InjectRepository(WastageItem)
    private readonly wastageItemRepo: Repository<WastageItem>,
    @InjectRepository(Ingredient)
    private readonly ingredientRepo: Repository<Ingredient>,
    @InjectRepository(Stock)
    private readonly stockRepo: Repository<Stock>,
    @InjectRepository(InventoryTransaction)
    private readonly txRepo: Repository<InventoryTransaction>,
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit() {
    try {
      await this.runSafeBackfill();
    } catch (err: any) {
      this.logger.warn(`Inventory backfill/init warning: ${err?.message}`);
    }
  }

  /**
   * Migration Backfill an toàn & idempotent:
   * - ingredient.conversionFactor = 1 (nếu NULL hoặc <= 0)
   * - stock.averageCost = ingredient.costPerUnit (nếu NULL hoặc 0)
   * - Seed cấu hình mặc định toàn chuỗi (branchId = NULL) trong inventory_settings
   */
  async runSafeBackfill() {
    await this.dataSource.query(
      `UPDATE ingredient SET "conversionFactor" = 1 WHERE "conversionFactor" IS NULL OR "conversionFactor" <= 0`,
    );
    await this.dataSource.query(
      `UPDATE stock s
       SET "averageCost" = COALESCE(i."costPerUnit", 0)
       FROM ingredient i
       WHERE s."ingredientId"::text = i.id::text
         AND (s."averageCost" IS NULL OR s."averageCost" = 0)`,
    );
    // Đảm bảo duy nhất tối đa 1 dòng cấu hình toàn chuỗi (branchId IS NULL) trên PostgreSQL
    await this.dataSource.query(
      `DELETE FROM inventory_settings a USING inventory_settings b
       WHERE a.id > b.id AND a."branchId" IS NULL AND b."branchId" IS NULL`,
    );
    await this.dataSource.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_settings_global
       ON inventory_settings ((1)) WHERE "branchId" IS NULL`,
    );

    const existingGlobal = await this.settingRepo.findOne({
      where: { branchId: IsNull() },
    });
    if (!existingGlobal) {
      await this.settingRepo.save(
        this.settingRepo.create({
          branchId: null,
          defaultAllowedVariancePercent: 3.0,
          expiryWarningDays: 5,
          requireApprovalForStocktake: true,
          requireApprovalForWastage: false,
          updatedBy: 'SYSTEM_SEED',
        }),
      );
      this.logger.log('Seeded global default InventorySetting (3% variance, 5d expiry).');
    }
  }

  // ============================================================================
  // 1. INVENTORY SETTINGS (ĐỘNG TOÀN CHUỖI / THEO CHI NHÁNH)
  // ============================================================================
  async getSettings(branchId?: string | null): Promise<InventorySetting> {
    const cleanBranch =
      branchId && String(branchId).trim() !== '' && String(branchId).toUpperCase() !== 'ALL'
        ? String(branchId).trim()
        : null;

    if (cleanBranch) {
      const branchSetting = await this.settingRepo.findOne({
        where: { branchId: cleanBranch },
      });
      if (branchSetting) return branchSetting;
    }

    let globalSetting = await this.settingRepo.findOne({
      where: { branchId: IsNull() },
    });

    if (!globalSetting) {
      globalSetting = await this.settingRepo.save(
        this.settingRepo.create({
          branchId: null,
          defaultAllowedVariancePercent: 3.0,
          expiryWarningDays: 5,
          requireApprovalForStocktake: true,
          requireApprovalForWastage: false,
          updatedBy: 'SYSTEM_SEED',
        }),
      );
    }

    return globalSetting;
  }

  async updateSettings(dto: {
    branchId?: string | null;
    defaultAllowedVariancePercent?: number;
    expiryWarningDays?: number;
    requireApprovalForStocktake?: boolean;
    requireApprovalForWastage?: boolean;
    updatedBy?: string;
  }): Promise<InventorySetting> {
    const cleanBranch =
      dto.branchId && String(dto.branchId).trim() !== '' && String(dto.branchId).toUpperCase() !== 'ALL'
        ? String(dto.branchId).trim()
        : null;

    let setting = cleanBranch
      ? await this.settingRepo.findOne({ where: { branchId: cleanBranch } })
      : await this.settingRepo.findOne({ where: { branchId: IsNull() } });

    if (!setting) {
      const base = await this.getSettings(null);
      setting = this.settingRepo.create({
        branchId: cleanBranch,
        defaultAllowedVariancePercent: Number(base.defaultAllowedVariancePercent),
        expiryWarningDays: Number(base.expiryWarningDays),
        requireApprovalForStocktake: Boolean(base.requireApprovalForStocktake),
        requireApprovalForWastage: Boolean(base.requireApprovalForWastage),
      });
    }

    if (dto.defaultAllowedVariancePercent !== undefined) {
      const v = Number(Number(dto.defaultAllowedVariancePercent).toFixed(2));
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        throw new BadRequestException('Ngưỡng hao hụt cho phép phải từ 0% đến 100%');
      }
      setting.defaultAllowedVariancePercent = v;
    }
    if (dto.expiryWarningDays !== undefined) {
      const v = Math.round(Number(dto.expiryWarningDays));
      if (!Number.isFinite(v) || v < 1 || v > 365) {
        throw new BadRequestException('Số ngày cảnh báo cận date phải từ 1 đến 365');
      }
      setting.expiryWarningDays = v;
    }
    if (dto.requireApprovalForStocktake !== undefined) {
      setting.requireApprovalForStocktake = Boolean(dto.requireApprovalForStocktake);
    }
    if (dto.requireApprovalForWastage !== undefined) {
      setting.requireApprovalForWastage = Boolean(dto.requireApprovalForWastage);
    }
    setting.updatedBy = dto.updatedBy || 'ADMIN';

    return this.settingRepo.save(setting);
  }

  private generateDocCode(prefix: string, branchId: string): string {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-CN${branchId}-${ymd}-${rand}`;
  }

  // ============================================================================
  // 2. STOCKTAKE (KIỂM KÊ ĐỊNH KỲ & CHỐNG TRỪ ĐÚP THEO countedAt)
  // ============================================================================
  async listStocktakes(branchId?: string): Promise<StocktakeSession[]> {
    const qb = this.sessionRepo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.items', 'items')
      .orderBy('s.startedAt', 'DESC');

    if (branchId && branchId.toUpperCase() !== 'ALL') {
      qb.where('s.branchId = :branchId', { branchId: String(branchId) });
    }
    return qb.take(50).getMany();
  }

  async getStocktakeDetail(sessionId: string): Promise<StocktakeSession> {
    const session = await this.sessionRepo.findOne({
      where: { id: sessionId },
      relations: { items: true },
    });
    if (!session) throw new NotFoundException('Không tìm thấy phiên kiểm kê');
    session.items = (session.items || []).sort((a, b) =>
      String(a.ingredientName || '').localeCompare(String(b.ingredientName || '')),
    );
    return session;
  }

  async createStocktake(dto: {
    branchId: string;
    mode?: StocktakeMode | string;
    notes?: string;
    createdBy?: string;
    ingredientIds?: string[];
  }): Promise<StocktakeSession> {
    const branchId = String(dto.branchId || '').trim();
    if (!branchId || branchId.toUpperCase() === 'ALL') {
      throw new BadRequestException('Vui lòng chọn 1 chi nhánh cụ thể để mở phiên kiểm kê');
    }

    const mode =
      dto.mode === StocktakeMode.LIVE_COUNT
        ? StocktakeMode.LIVE_COUNT
        : StocktakeMode.END_OF_SHIFT;

    const allIngredients = await this.ingredientRepo.find({ order: { name: 'ASC' } });
    const targetIngredients =
      Array.isArray(dto.ingredientIds) && dto.ingredientIds.length > 0
        ? allIngredients.filter((i) => dto.ingredientIds!.includes(i.id))
        : allIngredients;

    if (targetIngredients.length === 0) {
      throw new BadRequestException('Không có nguyên liệu nào để khởi tạo phiên kiểm kê');
    }

    const branchStocks = await this.stockRepo.find({ where: { branchId } });
    const stockMap = new Map(branchStocks.map((s) => [s.ingredientId, s]));

    const session = await this.sessionRepo.save(
      this.sessionRepo.create({
        code: this.generateDocCode('KK', branchId),
        branchId,
        status: StocktakeStatus.DRAFT,
        mode,
        createdBy: dto.createdBy || 'ADMIN',
        notes: dto.notes?.trim() || null,
        totalVarianceValue: 0,
      }),
    );

    const items = targetIngredients.map((ing) => {
      const stk = stockMap.get(ing.id);
      const sysQty = stk ? Number(stk.currentQuantity) : 0;
      const unitCost = Number(stk?.averageCost || ing.costPerUnit || 0);
      return this.sessionItemRepo.create({
        sessionId: session.id,
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        systemQtyAtCount: sysQty,
        actualQty: null,
        countedAt: null,
        deltaAfterCount: 0,
        varianceQty: 0,
        variancePercent: 0,
        unitCostSnapshot: unitCost,
        varianceValue: 0,
        isOverThreshold: false,
      });
    });

    await this.sessionItemRepo.save(items);
    return this.getStocktakeDetail(session.id);
  }

  /**
   * Cập nhật số lượng đếm thực tế cho 1 dòng kiểm kê.
   * BẮT BUỘC: tự gán countedAt = NOW() và chụp systemQtyAtCount = stock.currentQuantity đúng thời điểm đếm.
   */
  async updateStocktakeItemCount(
    sessionId: string,
    dto: {
      ingredientId: string;
      actualQty: number;
      note?: string;
    },
  ): Promise<{ item: StocktakeItem; session: StocktakeSession }> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Không tìm thấy phiên kiểm kê');
    if (
      session.status !== StocktakeStatus.DRAFT &&
      session.status !== StocktakeStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException(`Phiên kiểm kê đang ở trạng thái ${session.status}, không thể sửa số đếm!`);
    }

    const actualQty = Number(dto.actualQty);
    if (!Number.isFinite(actualQty) || actualQty < 0) {
      throw new BadRequestException('Số lượng thực tế phải >= 0');
    }

    const item = await this.sessionItemRepo.findOne({
      where: { sessionId, ingredientId: dto.ingredientId },
    });
    if (!item) throw new NotFoundException('Không tìm thấy nguyên liệu trong phiên kiểm kê');

    const [stock, ing, settings] = await Promise.all([
      this.stockRepo.findOne({ where: { branchId: session.branchId, ingredientId: dto.ingredientId } }),
      this.ingredientRepo.findOne({ where: { id: dto.ingredientId } }),
      this.getSettings(session.branchId),
    ]);

    const now = new Date();
    const systemQtyAtCount = stock ? Number(stock.currentQuantity) : 0;
    const unitCost = Number(stock?.averageCost || ing?.costPerUnit || 0);
    const varianceQty = Math.round((actualQty - systemQtyAtCount) * 100) / 100;
    const variancePercent =
      Math.round((Math.abs(varianceQty) / Math.max(Math.abs(systemQtyAtCount), 1)) * 10000) / 100;
    const varianceValue = Math.round(varianceQty * unitCost * 100) / 100;
    const threshold =
      ing?.allowedVariancePercent !== null && ing?.allowedVariancePercent !== undefined
        ? Number(ing.allowedVariancePercent)
        : Number(settings.defaultAllowedVariancePercent || 3.0);

    item.systemQtyAtCount = systemQtyAtCount;
    item.actualQty = actualQty;
    item.countedAt = now;
    item.varianceQty = varianceQty;
    item.variancePercent = variancePercent;
    item.unitCostSnapshot = unitCost;
    item.varianceValue = varianceValue;
    item.isOverThreshold = variancePercent > threshold && varianceQty !== 0;
    if (dto.note !== undefined) item.note = dto.note?.trim() || null;

    const savedItem = await this.sessionItemRepo.save(item);

    // Cập nhật tổng giá trị chênh lệch của phiên (chỉ tính các dòng đã được đếm)
    const allItems = await this.sessionItemRepo.find({ where: { sessionId } });
    session.totalVarianceValue =
      Math.round(
        allItems
          .filter((it) => it.actualQty !== null && it.actualQty !== undefined && it.countedAt !== null && it.countedAt !== undefined)
          .reduce((sum, it) => sum + Number(it.varianceValue || 0), 0) * 100,
      ) / 100;
    await this.sessionRepo.save(session);

    return { item: savedItem, session: await this.getStocktakeDetail(sessionId) };
  }

  async submitStocktake(sessionId: string, submittedBy = 'STAFF'): Promise<StocktakeSession> {
    const session = await this.getStocktakeDetail(sessionId);
    if (session.status !== StocktakeStatus.DRAFT) {
      throw new BadRequestException(`Chỉ có thể gửi duyệt phiên ở trạng thái DRAFT`);
    }
    const countedCount = (session.items || []).filter((i) => i.actualQty !== null).length;
    if (countedCount === 0) {
      throw new BadRequestException('Vui lòng nhập số lượng đếm thực tế ít nhất 1 nguyên liệu trước khi gửi duyệt');
    }
    const settings = await this.getSettings(session.branchId);
    if (!settings.requireApprovalForStocktake) {
      return this.approveStocktake(sessionId, submittedBy);
    }
    session.status = StocktakeStatus.PENDING_APPROVAL;
    await this.sessionRepo.save(session);
    return this.getStocktakeDetail(sessionId);
  }

  /**
   * Duyệt phiên kiểm kê (APPROVED) — Bọc DB Transaction + pessimistic_write lock chống duyệt đúp & chống trừ đúp:
   * - varianceQty = actualQty - systemQtyAtCount
   * - deltaAfterCount = SUM(changeQuantity) của MỌI inventory_transactions trong (countedAt, approvedAt]
   * - finalStock = currentStock + varianceQty (tương đương actualQty + deltaAfterCount)
   * - Ghi 1 bản ghi STOCKTAKE_ADJUST với quantityChange = varianceQty, unitCost = stock.averageCost
   */
  async approveStocktake(sessionId: string, approvedBy: string): Promise<StocktakeSession> {
    return this.dataSource.transaction(async (manager) => {
      // Lock dòng stocktake_sessions để chặn tuyệt đối 2 request duyệt song song
      const session = await manager.findOne(StocktakeSession, {
        where: { id: sessionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!session) throw new NotFoundException('Không tìm thấy phiên kiểm kê');
      if (
        session.status !== StocktakeStatus.DRAFT &&
        session.status !== StocktakeStatus.PENDING_APPROVAL
      ) {
        throw new BadRequestException(
          `Phiên kiểm kê đã ở trạng thái ${session.status}, không thể duyệt lại!`,
        );
      }

      const items = await manager.find(StocktakeItem, {
        where: { sessionId: session.id },
        order: { ingredientId: 'ASC' }, // Sắp xếp cố định để tránh deadlock khi khóa nhiều stock
      });

      // BẮT BUỘC: Bỏ qua hoàn toàn các dòng chưa được đếm (actualQty hoặc countedAt null/undefined), tuyệt đối không ép về 0
      const countedItems = items
        .filter(
          (it) =>
            it.actualQty !== null &&
            it.actualQty !== undefined &&
            it.countedAt !== null &&
            it.countedAt !== undefined,
        )
        .sort((a, b) => String(a.ingredientId).localeCompare(String(b.ingredientId)));
      if (countedItems.length === 0) {
        throw new BadRequestException('Chưa có nguyên liệu nào được nhập số đếm thực tế');
      }

      const settings = await this.getSettings(session.branchId);
      const approvedAt = new Date();
      let totalVarianceValue = 0;

      for (const item of countedItems) {
        // Lock dòng Stock của (branchId, ingredientId)
        let stock = await manager.findOne(Stock, {
          where: { branchId: session.branchId, ingredientId: item.ingredientId },
          lock: { mode: 'pessimistic_write' },
        });

        const ing = await manager.findOne(Ingredient, { where: { id: item.ingredientId } });

        if (!stock) {
          stock = manager.create(Stock, {
            branchId: session.branchId,
            ingredientId: item.ingredientId,
            currentQuantity: 0,
            averageCost: Number(ing?.costPerUnit || 0),
          });
          stock = await manager.save(Stock, stock);
        }

        // Tính tổng delta phát sinh trong (countedAt, approvedAt] từ mọi giao dịch làm biến đổi tồn kho (loại trừ TRANSFER_LOSS vì không trừ tồn thêm)
        const deltaRaw = await manager
          .createQueryBuilder(InventoryTransaction, 'tx')
          .select('COALESCE(SUM(tx.changeQuantity), 0)', 'sumDelta')
          .where('tx.branchId = :branchId', { branchId: session.branchId })
          .andWhere('tx.itemId = :ingredientId', { ingredientId: item.ingredientId })
          .andWhere('tx.type != :transferLoss', { transferLoss: InventoryTransactionType.TRANSFER_LOSS })
          .andWhere('tx.createdAt > :countedAt', { countedAt: item.countedAt })
          .andWhere('tx.createdAt <= :approvedAt', { approvedAt })
          .getRawOne();

        const deltaAfterCount = Math.round(Number(deltaRaw?.sumDelta || 0) * 100) / 100;
        const actualQty = Number(item.actualQty);
        const systemQtyAtCount = Number(item.systemQtyAtCount);
        const varianceQty = Math.round((actualQty - systemQtyAtCount) * 100) / 100;

        // Bảo toàn sổ cái tuyệt đối: finalStock = currentStock + varianceQty (== actualQty + deltaAfterCount)
        const currentStockQty = Number(stock.currentQuantity || 0);
        const finalStock = Math.round((currentStockQty + varianceQty) * 100) / 100;

        const unitCost = Number(stock.averageCost || ing?.costPerUnit || 0);
        const variancePercent =
          Math.round((Math.abs(varianceQty) / Math.max(Math.abs(systemQtyAtCount), 1)) * 10000) / 100;
        const varianceValue = Math.round(varianceQty * unitCost * 100) / 100;
        const threshold =
          ing?.allowedVariancePercent !== null && ing?.allowedVariancePercent !== undefined
            ? Number(ing.allowedVariancePercent)
            : Number(settings.defaultAllowedVariancePercent || 3.0);

        item.deltaAfterCount = deltaAfterCount;
        item.varianceQty = varianceQty;
        item.variancePercent = variancePercent;
        item.unitCostSnapshot = unitCost;
        item.varianceValue = varianceValue;
        item.isOverThreshold = variancePercent > threshold && varianceQty !== 0;
        await manager.save(StocktakeItem, item);

        totalVarianceValue += varianceValue;

        if (varianceQty !== 0) {
          stock.currentQuantity = finalStock;
          await manager.save(Stock, stock);

          if (ing && session.branchId === (ing.branchId || '1')) {
            ing.currentStock = finalStock;
            await manager.save(Ingredient, ing);
          }

          await manager.save(
            InventoryTransaction,
            manager.create(InventoryTransaction, {
              branchId: session.branchId,
              itemId: item.ingredientId,
              ingredientId: item.ingredientId,
              itemName: item.ingredientName || ing?.name || item.ingredientId,
              unit: item.unit || ing?.unit || '',
              changeQuantity: varianceQty,
              changeAmount: varianceQty,
              balanceAfter: finalStock,
              unitCost,
              totalValue: Math.round(Math.abs(varianceQty) * unitCost * 100) / 100,
              type: InventoryTransactionType.STOCKTAKE_ADJUST,
              reasonCode: InventoryReasonCode.OTHER,
              referenceType: InventoryReferenceType.STOCKTAKE,
              referenceId: session.id,
              note: `Cân bằng kiểm kê ${session.code} (Đếm: ${actualQty}, Lý thuyết lúc đếm: ${systemQtyAtCount}, Phát sinh sau đếm: ${deltaAfterCount})`,
            }),
          );
        }
      }

      session.status = StocktakeStatus.APPROVED;
      session.approvedAt = approvedAt;
      session.approvedBy = approvedBy || 'ADMIN';
      session.totalVarianceValue = Math.round(totalVarianceValue * 100) / 100;
      await manager.save(StocktakeSession, session);

      const finalized = await manager.findOne(StocktakeSession, {
        where: { id: session.id },
        relations: { items: true },
      });
      return finalized!;
    });
  }

  async cancelStocktake(sessionId: string): Promise<StocktakeSession> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Không tìm thấy phiên kiểm kê');
    if (session.status === StocktakeStatus.APPROVED) {
      throw new BadRequestException('Không thể hủy phiên kiểm kê đã duyệt!');
    }
    session.status = StocktakeStatus.CANCELLED;
    return this.sessionRepo.save(session);
  }

  // ============================================================================
  // 3. WASTAGE (PHIẾU XUẤT HỦY / HAO HỤT TRONG CA)
  // ============================================================================
  async listWastages(branchId?: string): Promise<WastageRecord[]> {
    const qb = this.wastageRepo
      .createQueryBuilder('w')
      .leftJoinAndSelect('w.items', 'items')
      .orderBy('w.createdAt', 'DESC');

    if (branchId && branchId.toUpperCase() !== 'ALL') {
      qb.where('w.branchId = :branchId', { branchId: String(branchId) });
    }
    return qb.take(50).getMany();
  }

  async createWastage(dto: {
    branchId: string;
    reasonCode: InventoryReasonCode | string;
    note?: string;
    createdBy?: string;
    items: Array<{ ingredientId: string; quantity: number }>;
  }): Promise<WastageRecord> {
    const branchId = String(dto.branchId || '').trim();
    if (!branchId || branchId.toUpperCase() === 'ALL') {
      throw new BadRequestException('Vui lòng chọn 1 chi nhánh cụ thể để lập phiếu xuất hủy');
    }
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Phiếu xuất hủy phải có ít nhất 1 nguyên liệu');
    }

    const validReasons = Object.values(InventoryReasonCode) as string[];
    const reasonCode = validReasons.includes(String(dto.reasonCode))
      ? dto.reasonCode
      : InventoryReasonCode.OTHER;

    const settings = await this.getSettings(branchId);

    return this.dataSource.transaction(async (manager) => {
      // Gom trùng ingredientId và sort tăng dần trước khi lock stock để chống deadlock
      const mergedMap = new Map<string, number>();
      for (const item of dto.items) {
        const q = Number(item.quantity);
        if (item.ingredientId && Number.isFinite(q) && q > 0) {
          mergedMap.set(
            item.ingredientId,
            Math.round(((mergedMap.get(item.ingredientId) || 0) + q) * 100) / 100,
          );
        }
      }
      const sortedReqItems = Array.from(mergedMap.entries())
        .map(([ingredientId, quantity]) => ({ ingredientId, quantity }))
        .sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));

      if (sortedReqItems.length === 0) {
        throw new BadRequestException('Số lượng xuất hủy phải lớn hơn 0');
      }

      const wastage = await manager.save(
        WastageRecord,
        manager.create(WastageRecord, {
          code: this.generateDocCode('XH', branchId),
          branchId,
          status: settings.requireApprovalForWastage
            ? WastageStatus.PENDING
            : WastageStatus.APPROVED,
          reasonCode,
          note: dto.note?.trim() || null,
          createdBy: dto.createdBy || 'STAFF',
          approvedBy: settings.requireApprovalForWastage ? null : dto.createdBy || 'AUTO',
          approvedAt: settings.requireApprovalForWastage ? null : new Date(),
          totalValue: 0,
        }),
      );

      let totalValue = 0;

      for (const reqItem of sortedReqItems) {
        const ing = await manager.findOne(Ingredient, { where: { id: reqItem.ingredientId } });
        if (!ing) {
          throw new NotFoundException(`Không tìm thấy nguyên liệu ${reqItem.ingredientId}`);
        }

        let stock = await manager.findOne(Stock, {
          where: { branchId, ingredientId: reqItem.ingredientId },
          lock: settings.requireApprovalForWastage ? undefined : { mode: 'pessimistic_write' },
        });

        const unitCost = Number(stock?.averageCost || ing.costPerUnit || 0);
        const qty = Math.round(Number(reqItem.quantity) * 100) / 100;
        const itemTotal = Math.round(qty * unitCost * 100) / 100;
        totalValue += itemTotal;

        await manager.save(
          WastageItem,
          manager.create(WastageItem, {
            wastageId: wastage.id,
            ingredientId: ing.id,
            ingredientName: ing.name,
            unit: ing.unit,
            quantity: qty,
            unitCostSnapshot: unitCost,
            totalValue: itemTotal,
          }),
        );

        // Nếu không yêu cầu duyệt riêng -> trừ kho & ghi sổ cái WASTAGE ngay trong transaction
        if (!settings.requireApprovalForWastage) {
          if (!stock) {
            stock = manager.create(Stock, {
              branchId,
              ingredientId: ing.id,
              currentQuantity: 0,
              averageCost: unitCost,
            });
          }
          const newQty = Math.round((Number(stock.currentQuantity || 0) - qty) * 100) / 100;
          stock.currentQuantity = newQty;
          await manager.save(Stock, stock);

          if (branchId === (ing.branchId || '1')) {
            ing.currentStock = newQty;
            await manager.save(Ingredient, ing);
          }

          await manager.save(
            InventoryTransaction,
            manager.create(InventoryTransaction, {
              branchId,
              itemId: ing.id,
              ingredientId: ing.id,
              itemName: ing.name,
              unit: ing.unit,
              changeQuantity: -qty,
              changeAmount: -qty,
              balanceAfter: newQty,
              unitCost,
              totalValue: itemTotal,
              type: InventoryTransactionType.WASTAGE,
              reasonCode,
              referenceType: InventoryReferenceType.WASTAGE,
              referenceId: wastage.id,
              note: `Xuất hủy ${wastage.code} (${reasonCode})${wastage.note ? `: ${wastage.note}` : ''}`,
            }),
          );
        }
      }

      wastage.totalValue = Math.round(totalValue * 100) / 100;
      await manager.save(WastageRecord, wastage);

      const saved = await manager.findOne(WastageRecord, {
        where: { id: wastage.id },
        relations: { items: true },
      });
      return saved!;
    });
  }

  async approveWastage(wastageId: string, approvedBy: string): Promise<WastageRecord> {
    return this.dataSource.transaction(async (manager) => {
      const wastage = await manager.findOne(WastageRecord, {
        where: { id: wastageId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!wastage) throw new NotFoundException('Không tìm thấy phiếu xuất hủy');
      if (wastage.status !== WastageStatus.PENDING) {
        throw new BadRequestException(`Phiếu xuất hủy đang ở trạng thái ${wastage.status}, không thể duyệt!`);
      }

      const items = await manager.find(WastageItem, {
        where: { wastageId: wastage.id },
        order: { ingredientId: 'ASC' },
      });

      let totalValue = 0;
      for (const item of items) {
        let stock = await manager.findOne(Stock, {
          where: { branchId: wastage.branchId, ingredientId: item.ingredientId },
          lock: { mode: 'pessimistic_write' },
        });
        const ing = await manager.findOne(Ingredient, { where: { id: item.ingredientId } });

        const unitCost = Number(stock?.averageCost || ing?.costPerUnit || item.unitCostSnapshot || 0);
        const qty = Number(item.quantity);
        const itemTotal = Math.round(qty * unitCost * 100) / 100;
        totalValue += itemTotal;

        item.unitCostSnapshot = unitCost;
        item.totalValue = itemTotal;
        await manager.save(WastageItem, item);

        if (!stock) {
          stock = manager.create(Stock, {
            branchId: wastage.branchId,
            ingredientId: item.ingredientId,
            currentQuantity: 0,
            averageCost: unitCost,
          });
        }
        const newQty = Math.round((Number(stock.currentQuantity || 0) - qty) * 100) / 100;
        stock.currentQuantity = newQty;
        await manager.save(Stock, stock);

        if (ing && wastage.branchId === (ing.branchId || '1')) {
          ing.currentStock = newQty;
          await manager.save(Ingredient, ing);
        }

        await manager.save(
          InventoryTransaction,
          manager.create(InventoryTransaction, {
            branchId: wastage.branchId,
            itemId: item.ingredientId,
            ingredientId: item.ingredientId,
            itemName: item.ingredientName || ing?.name || item.ingredientId,
            unit: item.unit || ing?.unit || '',
            changeQuantity: -qty,
            changeAmount: -qty,
            balanceAfter: newQty,
            unitCost,
            totalValue: itemTotal,
            type: InventoryTransactionType.WASTAGE,
            reasonCode: wastage.reasonCode,
            referenceType: InventoryReferenceType.WASTAGE,
            referenceId: wastage.id,
            note: `Duyệt xuất hủy ${wastage.code} (${wastage.reasonCode})${wastage.note ? `: ${wastage.note}` : ''}`,
          }),
        );
      }

      wastage.status = WastageStatus.APPROVED;
      wastage.approvedBy = approvedBy || 'ADMIN';
      wastage.approvedAt = new Date();
      wastage.totalValue = Math.round(totalValue * 100) / 100;
      await manager.save(WastageRecord, wastage);

      const saved = await manager.findOne(WastageRecord, {
        where: { id: wastage.id },
        relations: { items: true },
      });
      return saved!;
    });
  }

  async rejectWastage(wastageId: string, approvedBy: string): Promise<WastageRecord> {
    const wastage = await this.wastageRepo.findOne({ where: { id: wastageId } });
    if (!wastage) throw new NotFoundException('Không tìm thấy phiếu xuất hủy');
    if (wastage.status !== WastageStatus.PENDING) {
      throw new BadRequestException(`Chỉ có thể từ chối phiếu xuất hủy đang chờ duyệt`);
    }
    wastage.status = WastageStatus.REJECTED;
    wastage.approvedBy = approvedBy || 'ADMIN';
    wastage.approvedAt = new Date();
    return this.wastageRepo.save(wastage);
  }
}
