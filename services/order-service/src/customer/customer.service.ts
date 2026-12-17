import {
  Injectable,
  BadRequestException,
  NotFoundException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, Not } from 'typeorm';
import { Customer } from './entities/customer.entity';
import { PointTransaction } from './entities/point-transaction.entity';
import {
  LoyaltySetting,
  LoyaltyTierConfig,
  LoyaltyRedeemPackage,
  DEFAULT_LOYALTY_TIERS,
  DEFAULT_REDEEM_PACKAGES,
} from './entities/loyalty-setting.entity';
import { VoucherService } from '../voucher/voucher.service';
import { getVnDateParts } from '../common/utils/vn-time.util';

export interface CustomerSummary extends Customer {
  tierName: string;
  tierMultiplier: number;
  tierColor: string;
  nextTierName: string | null;
  pointsToNextTier: number;
  nearestExpiryDate: Date | null;
  nearestExpiryPoints: number;
}

@Injectable()
export class CustomerService implements OnModuleInit {
  private readonly logger = new Logger(CustomerService.name);
  private telegramNotifier:
    | ((chatId: string, text: string) => Promise<void>)
    | null = null;

  constructor(
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    @InjectRepository(PointTransaction)
    private readonly pointTxRepo: Repository<PointTransaction>,
    @InjectRepository(LoyaltySetting)
    private readonly settingRepo: Repository<LoyaltySetting>,
    private readonly voucherService: VoucherService,
  ) {}

  setTelegramNotifier(fn: (chatId: string, text: string) => Promise<void>) {
    this.telegramNotifier = fn;
  }

  async onModuleInit() {
    try {
      await this.ensureDefaultSettings();
      const count = await this.customerRepo.count();
      if (count === 0) {
        const demoCustomers = [
          { phone: '0901234567', fullName: 'Nguyễn Minh Anh', email: 'minhanh@gmail.com', seedPoints: 145 },
          { phone: '0912345678', fullName: 'Trần Hoàng Nam', email: 'hoangnam@gmail.com', seedPoints: 340 },
          { phone: '0987654321', fullName: 'Lê Thị Thu Hà', email: 'thuha@gmail.com', seedPoints: 65 },
        ];
        const settings = await this.getSettings();
        const expDate = new Date();
        expDate.setMonth(expDate.getMonth() + settings.pointExpiryMonths);

        for (const demo of demoCustomers) {
          const saved = await this.customerRepo.save(
            this.customerRepo.create({
              phone: demo.phone,
              fullName: demo.fullName,
              email: demo.email,
              totalPoints: demo.seedPoints,
              cyclePoints: demo.seedPoints,
              tier: 'MEMBER',
            }),
          );
          await this.pointTxRepo.save(
            this.pointTxRepo.create({
              customerId: saved.id,
              type: 'EARN',
              points: demo.seedPoints,
              remainingPoints: demo.seedPoints,
              balanceAfter: demo.seedPoints,
              expiresAt: expDate,
              note: 'Điểm khởi tạo thành viên mẫu',
            }),
          );
          await this.recalculateCustomer(saved.id);
        }
        this.logger.log('Seeded 3 demo loyalty customers.');
      }
    } catch (err: any) {
      this.logger.warn(`CustomerService init warning: ${err?.message}`);
    }
  }

  private normalizePhone(raw: string): string {
    return String(raw || '').replace(/[^\d]/g, '').trim();
  }

  private async ensureDefaultSettings(): Promise<LoyaltySetting> {
    let setting = await this.settingRepo.findOne({ where: { id: 'DEFAULT' } });
    if (!setting) {
      setting = this.settingRepo.create({
        id: 'DEFAULT',
        vndPerPoint: 20000,
        tierCycleMonths: 12,
        pointExpiryMonths: 12,
        birthdayMultiplier: 2.0,
        tiers: DEFAULT_LOYALTY_TIERS,
        redeemPackages: DEFAULT_REDEEM_PACKAGES,
      });
      setting = await this.settingRepo.save(setting);
      this.logger.log('Seeded default LoyaltySetting (20.000đ/điểm, chu kỳ 12 tháng).');
    }
    return setting;
  }

  async getSettings(): Promise<LoyaltySetting> {
    const setting = await this.ensureDefaultSettings();
    const sortedTiers = [...(setting.tiers || DEFAULT_LOYALTY_TIERS)].sort(
      (a, b) => Number(a.minPoints) - Number(b.minPoints),
    );
    const sortedPackages = [...(setting.redeemPackages || DEFAULT_REDEEM_PACKAGES)].sort(
      (a, b) => Number(a.pointsCost) - Number(b.pointsCost),
    );
    setting.tiers = sortedTiers;
    setting.redeemPackages = sortedPackages;
    return setting;
  }

  async updateSettings(dto: {
    vndPerPoint?: number;
    tierCycleMonths?: number;
    pointExpiryMonths?: number;
    birthdayMultiplier?: number;
    tiers?: LoyaltyTierConfig[];
    redeemPackages?: LoyaltyRedeemPackage[];
  }): Promise<LoyaltySetting> {
    const setting = await this.ensureDefaultSettings();

    if (dto.vndPerPoint !== undefined) {
      const val = Math.round(Number(dto.vndPerPoint));
      if (!Number.isFinite(val) || val < 1000) {
        throw new BadRequestException('Số tiền tích 1 điểm phải >= 1.000đ');
      }
      setting.vndPerPoint = val;
    }

    if (dto.tierCycleMonths !== undefined) {
      const val = Math.round(Number(dto.tierCycleMonths));
      if (!Number.isFinite(val) || val < 1 || val > 60) {
        throw new BadRequestException('Chu kỳ xét hạng phải từ 1 đến 60 tháng');
      }
      setting.tierCycleMonths = val;
    }

    if (dto.pointExpiryMonths !== undefined) {
      const val = Math.round(Number(dto.pointExpiryMonths));
      if (!Number.isFinite(val) || val < 1 || val > 60) {
        throw new BadRequestException('Hạn sử dụng điểm phải từ 1 đến 60 tháng');
      }
      setting.pointExpiryMonths = val;
    }

    if (dto.birthdayMultiplier !== undefined) {
      const val = Number(Number(dto.birthdayMultiplier).toFixed(2));
      if (!Number.isFinite(val) || val < 1 || val > 5) {
        throw new BadRequestException('Hệ số nhân điểm sinh nhật phải từ 1.0 đến 5.0');
      }
      setting.birthdayMultiplier = val;
    }

    if (Array.isArray(dto.tiers) && dto.tiers.length > 0) {
      const cleanedTiers: LoyaltyTierConfig[] = dto.tiers
        .map((t, idx) => ({
          code: String(t.code || `TIER_${idx + 1}`)
            .trim()
            .toUpperCase()
            .replace(/\s+/g, '_'),
          name: String(t.name || '').trim(),
          minPoints: Math.max(0, Math.round(Number(t.minPoints) || 0)),
          multiplier: Math.max(0.1, Number(Number(t.multiplier || 1).toFixed(2))),
          color: t.color || '#0284c7',
        }))
        .filter((t) => t.name.length > 0)
        .sort((a, b) => a.minPoints - b.minPoints);

      if (cleanedTiers.length === 0) {
        throw new BadRequestException('Phải có ít nhất 1 hạng thẻ hợp lệ');
      }
      cleanedTiers[0].minPoints = 0;
      setting.tiers = cleanedTiers;
    }

    if (Array.isArray(dto.redeemPackages) && dto.redeemPackages.length > 0) {
      const cleanedPackages: LoyaltyRedeemPackage[] = dto.redeemPackages
        .map((p, idx) => {
          const discountAmount = Math.max(1000, Math.round(Number(p.discountAmount) || 0));
          const minOrderAmount = Math.max(0, Math.round(Number(p.minOrderAmount) || 0));
          return {
            id: String(p.id || `PACK_${idx + 1}`).trim().toUpperCase(),
            label:
              String(p.label || '').trim() ||
              `Giảm ${discountAmount.toLocaleString('vi-VN')}đ (Đơn từ ${minOrderAmount.toLocaleString('vi-VN')}đ)`,
            pointsCost: Math.max(1, Math.round(Number(p.pointsCost) || 1)),
            discountAmount,
            minOrderAmount,
            validDays: Math.max(1, Math.round(Number(p.validDays) || 30)),
          };
        })
        .sort((a, b) => a.pointsCost - b.pointsCost);
      setting.redeemPackages = cleanedPackages;
    }

    const saved = await this.settingRepo.save(setting);

    // Tính lại hạng thẻ cho toàn bộ khách hàng theo chính sách mới
    const allCustomers = await this.customerRepo.find({ select: { id: true } });
    for (const c of allCustomers) {
      await this.recalculateCustomer(c.id);
    }

    return saved;
  }

  private resolveTierInfo(
    cyclePoints: number,
    tiers: LoyaltyTierConfig[],
  ): {
    current: LoyaltyTierConfig;
    next: LoyaltyTierConfig | null;
    pointsToNext: number;
  } {
    const sorted = [...tiers].sort((a, b) => a.minPoints - b.minPoints);
    let current = sorted[0];
    let next: LoyaltyTierConfig | null = null;

    for (let i = 0; i < sorted.length; i++) {
      if (cyclePoints >= sorted[i].minPoints) {
        current = sorted[i];
        next = sorted[i + 1] || null;
      }
    }

    const pointsToNext = next ? Math.max(0, next.minPoints - cyclePoints) : 0;
    return { current, next, pointsToNext };
  }

  async recalculateCustomer(customerId: string): Promise<CustomerSummary> {
    const customer = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!customer) {
      throw new NotFoundException('Không tìm thấy khách hàng');
    }

    const settings = await this.getSettings();
    const now = new Date();
    const cycleStart = new Date(now);
    cycleStart.setMonth(cycleStart.getMonth() - settings.tierCycleMonths);

    const [earnTxs, adjustTxs] = await Promise.all([
      this.pointTxRepo.find({
        where: { customerId, type: 'EARN' },
        order: { expiresAt: 'ASC', createdAt: 'ASC' },
      }),
      this.pointTxRepo.find({
        where: { customerId, type: 'ADJUST' },
      }),
    ]);

    let availablePoints = 0;
    let cyclePoints = 0;
    let nearestExpiryDate: Date | null = null;
    let nearestExpiryPoints = 0;

    for (const tx of earnTxs) {
      const txCreated = new Date(tx.createdAt);
      if (txCreated >= cycleStart) {
        cyclePoints += Math.max(0, Number(tx.points || 0));
      }
      const isUnexpired = !tx.expiresAt || new Date(tx.expiresAt) > now;
      const rem = Math.max(0, Number(tx.remainingPoints || 0));
      if (isUnexpired && rem > 0) {
        availablePoints += rem;
        if (tx.expiresAt && !nearestExpiryDate) {
          nearestExpiryDate = new Date(tx.expiresAt);
          nearestExpiryPoints = rem;
        }
      }
    }

    for (const adj of adjustTxs) {
      const adjCreated = new Date(adj.createdAt);
      if (adjCreated >= cycleStart) {
        cyclePoints += Number(adj.points || 0);
      }
    }
    cyclePoints = Math.max(0, cyclePoints);

    const { current, next, pointsToNext } = this.resolveTierInfo(
      cyclePoints,
      settings.tiers,
    );

    if (
      customer.totalPoints !== availablePoints ||
      customer.cyclePoints !== cyclePoints ||
      customer.tier !== current.code
    ) {
      customer.totalPoints = availablePoints;
      customer.cyclePoints = cyclePoints;
      customer.tier = current.code;
      await this.customerRepo.save(customer);
    }

    return {
      ...customer,
      tierName: current.name,
      tierMultiplier: current.multiplier,
      tierColor: current.color || '#0284c7',
      nextTierName: next ? next.name : null,
      pointsToNextTier: pointsToNext,
      nearestExpiryDate,
      nearestExpiryPoints,
    };
  }

  async findAll(search?: string): Promise<CustomerSummary[]> {
    const all = await this.customerRepo.find({ order: { createdAt: 'DESC' } });
    const q = String(search || '').trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (c) =>
            c.phone.toLowerCase().includes(q) ||
            c.fullName.toLowerCase().includes(q) ||
            (c.email || '').toLowerCase().includes(q),
        )
      : all;

    const summaries: CustomerSummary[] = [];
    for (const c of filtered) {
      summaries.push(await this.recalculateCustomer(c.id));
    }
    return summaries;
  }

  async findByPhone(phone: string): Promise<CustomerSummary | null> {
    const normalized = this.normalizePhone(phone);
    if (!normalized) return null;
    const found = await this.customerRepo.findOne({ where: { phone: normalized } });
    if (!found) return null;
    return this.recalculateCustomer(found.id);
  }

  async findById(id: string): Promise<CustomerSummary> {
    return this.recalculateCustomer(id);
  }

  async create(dto: {
    phone: string;
    fullName: string;
    email?: string;
    birthday?: string;
    gender?: string;
    note?: string;
    registeredBranchId?: string;
  }): Promise<CustomerSummary> {
    const phone = this.normalizePhone(dto.phone);
    if (!phone || phone.length < 9 || phone.length > 15) {
      throw new BadRequestException('Số điện thoại không hợp lệ (cần 9–15 chữ số)');
    }
    const fullName = String(dto.fullName || '').trim();
    if (!fullName) {
      throw new BadRequestException('Họ tên khách hàng không được để trống');
    }

    const exists = await this.customerRepo.findOne({ where: { phone } });
    if (exists) {
      throw new BadRequestException(`Số điện thoại ${phone} đã được đăng ký thành viên`);
    }

    const created = await this.customerRepo.save(
      this.customerRepo.create({
        phone,
        fullName,
        email: dto.email?.trim() || null,
        birthday: dto.birthday?.trim() || null,
        gender: dto.gender?.trim() || null,
        note: dto.note?.trim() || null,
        registeredBranchId: dto.registeredBranchId ? String(dto.registeredBranchId) : null,
        totalSpent: 0,
        visitCount: 0,
        lastVisitAt: null,
        totalPoints: 0,
        cyclePoints: 0,
        tier: 'MEMBER',
      }),
    );
    return this.recalculateCustomer(created.id);
  }

  async update(
    id: string,
    dto: {
      fullName?: string;
      email?: string;
      birthday?: string;
      gender?: string;
      note?: string;
    },
  ): Promise<CustomerSummary> {
    const customer = await this.customerRepo.findOne({ where: { id } });
    if (!customer) {
      throw new NotFoundException('Không tìm thấy khách hàng');
    }
    if (dto.fullName !== undefined) {
      const trimmed = String(dto.fullName).trim();
      if (!trimmed) throw new BadRequestException('Họ tên không được để trống');
      customer.fullName = trimmed;
    }
    if (dto.email !== undefined) customer.email = dto.email?.trim() || null;
    if (dto.birthday !== undefined) customer.birthday = dto.birthday?.trim() || null;
    if (dto.gender !== undefined) customer.gender = dto.gender?.trim() || null;
    if (dto.note !== undefined) customer.note = dto.note?.trim() || null;

    await this.customerRepo.save(customer);
    return this.recalculateCustomer(customer.id);
  }

  async getPointHistory(customerId: string): Promise<PointTransaction[]> {
    return this.pointTxRepo.find({
      where: { customerId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async earnPointsForOrder(params: {
    customerId?: string | null;
    customerPhone?: string | null;
    orderId: string;
    orderCode?: string | number | null;
    amountPaid: number;
  }): Promise<{ earnedPoints: number; customer: CustomerSummary; upgraded: boolean } | null> {
    if (!params.orderId || Number(params.amountPaid) <= 0) return null;

    let customer: Customer | null = null;
    if (params.customerId) {
      customer = await this.customerRepo.findOne({ where: { id: params.customerId } });
    }
    if (!customer && params.customerPhone) {
      const norm = this.normalizePhone(params.customerPhone);
      if (norm) {
        customer = await this.customerRepo.findOne({ where: { phone: norm } });
      }
    }
    if (!customer) return null;

    // Idempotency: không cộng điểm 2 lần cho cùng 1 orderId
    const existingEarn = await this.pointTxRepo.findOne({
      where: { customerId: customer.id, orderId: params.orderId, type: 'EARN' },
    });
    if (existingEarn) {
      const summary = await this.recalculateCustomer(customer.id);
      return { earnedPoints: existingEarn.points, customer: summary, upgraded: false };
    }

    const before = await this.recalculateCustomer(customer.id);
    const settings = await this.getSettings();

    // Cập nhật chỉ số hành vi tự động (tổng chi tiêu, số lần ghé, lần gần nhất)
    customer.totalSpent = Math.round(Number(customer.totalSpent || 0) + Number(params.amountPaid || 0));
    customer.visitCount = Number(customer.visitCount || 0) + 1;
    customer.lastVisitAt = new Date();
    await this.customerRepo.save(customer);

    // Kiểm tra ưu đãi tháng sinh nhật (nếu khách có cung cấp ngày sinh & hệ số > 1)
    let isBirthdayMonth = false;
    if (customer.birthday) {
      const parsed = new Date(customer.birthday);
      if (!Number.isNaN(parsed.getTime()) && getVnDateParts(parsed).month === getVnDateParts(new Date()).month) {
        isBirthdayMonth = true;
      }
    }
    const bdayMult =
      isBirthdayMonth && Number(settings.birthdayMultiplier || 1) > 1
        ? Number(settings.birthdayMultiplier)
        : 1;

    const basePoints = Math.floor(Number(params.amountPaid) / settings.vndPerPoint);
    const earnedPoints = Math.floor(basePoints * before.tierMultiplier * bdayMult);
    if (earnedPoints <= 0) {
      const refreshed = await this.recalculateCustomer(customer.id);
      return { earnedPoints: 0, customer: refreshed, upgraded: false };
    }

    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + settings.pointExpiryMonths);

    await this.pointTxRepo.save(
      this.pointTxRepo.create({
        customerId: customer.id,
        orderId: params.orderId,
        type: 'EARN',
        points: earnedPoints,
        remainingPoints: earnedPoints,
        balanceAfter: before.totalPoints + earnedPoints,
        expiresAt,
        note: `Tích điểm đơn #${params.orderCode || params.orderId.split('-')[0]} (${Number(params.amountPaid).toLocaleString('vi-VN')}đ • ×${before.tierMultiplier}${bdayMult > 1 ? ` • Sinh nhật ×${bdayMult}` : ''})`,
      }),
    );

    const after = await this.recalculateCustomer(customer.id);
    const upgraded = after.tier !== before.tier && after.cyclePoints > before.cyclePoints;

    if (after.telegramChatId && this.telegramNotifier) {
      const lines = [
        `☕ <b>Cảm ơn ${after.fullName} đã mua hàng!</b>`,
        `✅ Bạn vừa được cộng <b>+${earnedPoints} điểm</b> (Đơn #${params.orderCode || params.orderId.split('-')[0]})`,
        `💎 Điểm khả dụng: <b>${after.totalPoints} điểm</b>`,
        `🏅 Hạng hiện tại: <b>${after.tierName}</b> (×${after.tierMultiplier})`,
      ];
      if (upgraded) {
        lines.push(`🎉 <b>Chúc mừng bạn đã thăng hạng lên ${after.tierName}!</b>`);
      }
      if (after.nextTierName) {
        lines.push(`📈 Còn <b>${after.pointsToNextTier} điểm</b> nữa để lên hạng ${after.nextTierName}.`);
      }
      await this.telegramNotifier(after.telegramChatId, lines.join('\n')).catch(() => {});
    }

    return { earnedPoints, customer: after, upgraded };
  }

  async revokePointsForOrder(params: {
    orderId: string;
    orderCode?: string | number | null;
    amountPaid?: number;
    reason?: string;
    customerId?: string | null;
    customerPhone?: string | null;
  }): Promise<{ revokedPoints: number; customer: CustomerSummary } | null> {
    if (!params.orderId) return null;

    // Idempotency: không thu hồi 2 lần cho cùng 1 orderId
    const existingRevoke = await this.pointTxRepo.findOne({
      where: { orderId: params.orderId, type: 'ADJUST' },
    });
    if (existingRevoke) return null;

    const earnTx = await this.pointTxRepo.findOne({
      where: { orderId: params.orderId, type: 'EARN' },
    });

    let customer: Customer | null = null;
    if (earnTx) {
      customer = await this.customerRepo.findOne({ where: { id: earnTx.customerId } });
    } else if (params.customerId) {
      customer = await this.customerRepo.findOne({ where: { id: params.customerId } });
    } else if (params.customerPhone) {
      const norm = this.normalizePhone(params.customerPhone);
      if (norm) {
        customer = await this.customerRepo.findOne({ where: { phone: norm } });
      }
    }
    if (!customer) return null;

    const revokedPoints = earnTx ? Math.max(0, Number(earnTx.points || 0)) : 0;

    // Xóa điểm còn lại từ chính lô EARN này; nếu khách đã lỡ tiêu bớt, trừ tiếp vào các lô còn hạn khác
    if (earnTx && revokedPoints > 0) {
      let remainingToRevoke = revokedPoints;
      const fromSameLot = Math.min(Number(earnTx.remainingPoints || 0), remainingToRevoke);
      if (fromSameLot > 0) {
        earnTx.remainingPoints = Number(earnTx.remainingPoints || 0) - fromSameLot;
        remainingToRevoke -= fromSameLot;
        await this.pointTxRepo.save(earnTx);
      }

      if (remainingToRevoke > 0) {
        const now = new Date();
        const otherLots = await this.pointTxRepo.find({
          where: { customerId: customer.id, type: 'EARN', remainingPoints: MoreThan(0) },
          order: { expiresAt: 'ASC', createdAt: 'ASC' },
        });
        for (const lot of otherLots) {
          if (remainingToRevoke <= 0) break;
          if (lot.expiresAt && new Date(lot.expiresAt) <= now) continue;
          const take = Math.min(lot.remainingPoints, remainingToRevoke);
          lot.remainingPoints -= take;
          remainingToRevoke -= take;
          await this.pointTxRepo.save(lot);
        }
      }
    }

    // Hoàn lại chỉ số chi tiêu & số lần mua của khách (kể cả đơn nhỏ 0 điểm)
    customer.totalSpent = Math.max(
      0,
      Math.round(Number(customer.totalSpent || 0) - Number(params.amountPaid || 0)),
    );
    customer.visitCount = Math.max(0, Number(customer.visitCount || 0) - 1);
    await this.customerRepo.save(customer);

    const after = await this.recalculateCustomer(customer.id);

    await this.pointTxRepo.save(
      this.pointTxRepo.create({
        customerId: customer.id,
        orderId: params.orderId,
        type: 'ADJUST',
        points: -revokedPoints,
        remainingPoints: 0,
        balanceAfter: after.totalPoints,
        expiresAt: null,
        note: `Thu hồi điểm do Void hóa đơn #${params.orderCode || params.orderId.split('-')[0]}${params.reason ? ` (${params.reason})` : ''}`,
      }),
    );

    const finalSummary = await this.recalculateCustomer(customer.id);

    if (revokedPoints > 0 && finalSummary.telegramChatId && this.telegramNotifier) {
      const msg = [
        `ℹ️ <b>Thông báo điều chỉnh điểm thành viên</b>`,
        `↩️ Đơn #${params.orderCode || params.orderId.split('-')[0]} đã được hủy/hoàn tiền (Void).`,
        `🔻 Hệ thống đã thu hồi <b>-${revokedPoints} điểm</b> tích lũy.`,
        `💎 Điểm khả dụng hiện tại: <b>${finalSummary.totalPoints} điểm</b> • Hạng: <b>${finalSummary.tierName}</b>`,
      ].join('\n');
      await this.telegramNotifier(finalSummary.telegramChatId, msg).catch(() => {});
    }

    return { revokedPoints, customer: finalSummary };
  }

  async redeemVoucher(
    customerId: string,
    packageId: string,
  ): Promise<{
    customer: CustomerSummary;
    voucher: any;
    transaction: PointTransaction;
  }> {
    const settings = await this.getSettings();
    const pkg = settings.redeemPackages.find((p) => p.id === packageId);
    if (!pkg) {
      throw new NotFoundException('Không tìm thấy gói đổi voucher này');
    }

    // Bọc bước kiểm tra và trừ điểm FIFO trong Transaction + Pessimistic Write Lock
    // để chống double-click (Telegram/Web) trừ trùng 1 lô điểm sinh ra 2 voucher
    const lockedCustomer = await this.customerRepo.manager.transaction(async (manager) => {
      const cust = await manager.findOne(Customer, {
        where: { id: customerId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cust) {
        throw new NotFoundException('Không tìm thấy khách hàng');
      }

      const now = new Date();
      const activeLots = await manager.find(PointTransaction, {
        where: {
          customerId,
          type: 'EARN',
          remainingPoints: MoreThan(0),
        },
        order: { expiresAt: 'ASC', createdAt: 'ASC' },
      });

      const validLots = activeLots.filter((lot) => !lot.expiresAt || new Date(lot.expiresAt) > now);
      const availablePoints = validLots.reduce((sum, lot) => sum + Number(lot.remainingPoints || 0), 0);

      if (availablePoints < pkg.pointsCost) {
        throw new BadRequestException(
          `Không đủ điểm để đổi gói này (cần ${pkg.pointsCost} điểm, hiện có ${availablePoints} điểm khả dụng)`,
        );
      }

      let remainingToDeduct = pkg.pointsCost;
      for (const lot of validLots) {
        if (remainingToDeduct <= 0) break;
        const take = Math.min(lot.remainingPoints, remainingToDeduct);
        lot.remainingPoints -= take;
        remainingToDeduct -= take;
        await manager.save(PointTransaction, lot);
      }

      cust.totalPoints = Math.max(0, availablePoints - pkg.pointsCost);
      await manager.save(Customer, cust);
      return cust;
    });

    // Sinh mã Voucher cá nhân dùng 1 lần bằng crypto.randomBytes (tránh trùng mã)
    const randomSuffix = randomBytes(3).toString('hex').toUpperCase();
    const voucherCode = `LOYALTY-${randomSuffix}`;
    const voucherExpiry = new Date();
    voucherExpiry.setDate(voucherExpiry.getDate() + (pkg.validDays || 30));

    const voucher = await this.voucherService.create({
      code: voucherCode,
      name: `[Đổi điểm] ${pkg.label} - ${lockedCustomer.fullName}`,
      discountType: 'AMOUNT',
      discountValue: pkg.discountAmount,
      maxDiscountAmount: null,
      minOrderAmount: pkg.minOrderAmount,
      maxUses: 1,
      branchId: null,
      customerId: lockedCustomer.id,
      customerPhone: lockedCustomer.phone,
      expiresAt: voucherExpiry,
      isActive: true,
    });

    const updatedSummary = await this.recalculateCustomer(customerId);

    const tx = await this.pointTxRepo.save(
      this.pointTxRepo.create({
        customerId,
        voucherCode: voucher.code,
        type: 'REDEEM',
        points: -pkg.pointsCost,
        remainingPoints: 0,
        balanceAfter: updatedSummary.totalPoints,
        expiresAt: null,
        note: `Đổi ${pkg.pointsCost} điểm lấy mã ${voucher.code} (${pkg.label})`,
      }),
    );

    if (updatedSummary.telegramChatId && this.telegramNotifier) {
      const expStr = voucherExpiry.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      const msg = [
        `🎁 <b>Đổi Voucher thành công!</b>`,
        `🎟️ Mã khuyến mãi: <code>${voucher.code}</code>`,
        `💰 Ưu đãi: <b>${pkg.label}</b>`,
        `📅 Hạn sử dụng: <b>${expStr}</b> (dùng 1 lần)`,
        `💎 Điểm khả dụng còn lại: <b>${updatedSummary.totalPoints} điểm</b>`,
      ].join('\n');
      await this.telegramNotifier(updatedSummary.telegramChatId, msg).catch(() => {});
    }

    return { customer: updatedSummary, voucher, transaction: tx };
  }

  async linkTelegramByPhone(
    phone: string,
    chatId: string,
    username?: string,
  ): Promise<CustomerSummary | null> {
    const normalized = this.normalizePhone(phone);
    if (!normalized) return null;
    const customer = await this.customerRepo.findOne({ where: { phone: normalized } });
    if (!customer) return null;

    // Gỡ liên kết chatId khỏi tài khoản khách cũ (nếu cùng 1 Telegram đổi sang SĐT khác)
    const oldLinked = await this.customerRepo.find({
      where: { telegramChatId: String(chatId), id: Not(customer.id) },
    });
    for (const prev of oldLinked) {
      prev.telegramChatId = null;
      prev.telegramUsername = null;
      await this.customerRepo.save(prev);
    }

    customer.telegramChatId = String(chatId);
    customer.telegramUsername = username || null;
    await this.customerRepo.save(customer);
    return this.recalculateCustomer(customer.id);
  }

  async findByTelegramChatId(chatId: string): Promise<CustomerSummary | null> {
    const customer = await this.customerRepo.findOne({
      where: { telegramChatId: String(chatId) },
    });
    if (!customer) return null;
    return this.recalculateCustomer(customer.id);
  }
}
