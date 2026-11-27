import {
  Injectable,
  BadRequestException,
  NotFoundException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Voucher, type VoucherDiscountType } from './entities/voucher.entity';

@Injectable()
export class VoucherService implements OnModuleInit {
  private readonly logger = new Logger(VoucherService.name);

  constructor(
    @InjectRepository(Voucher)
    private readonly voucherRepo: Repository<Voucher>,
  ) {}

  async onModuleInit() {
    try {
      const count = await this.voucherRepo.count();
      if (count === 0) {
        const nextYear = new Date();
        nextYear.setFullYear(nextYear.getFullYear() + 1);
        await this.voucherRepo.save([
          this.voucherRepo.create({
            code: 'WELCOME10',
            name: 'Giảm 10% chào mừng khách mới',
            discountType: 'PERCENT',
            discountValue: 10,
            maxDiscountAmount: 30000,
            minOrderAmount: 40000,
            maxUses: 100,
            usedCount: 0,
            branchId: null,
            expiresAt: nextYear,
            isActive: true,
          }),
          this.voucherRepo.create({
            code: 'GIAM15K',
            name: 'Giảm ngay 15.000đ cho đơn từ 60K',
            discountType: 'AMOUNT',
            discountValue: 15000,
            maxDiscountAmount: null,
            minOrderAmount: 60000,
            maxUses: 50,
            usedCount: 0,
            branchId: null,
            expiresAt: nextYear,
            isActive: true,
          }),
          this.voucherRepo.create({
            code: 'VIP20',
            name: 'Ưu đãi VIP giảm 20% tối đa 50K',
            discountType: 'PERCENT',
            discountValue: 20,
            maxDiscountAmount: 50000,
            minOrderAmount: 100000,
            maxUses: 30,
            usedCount: 0,
            branchId: null,
            expiresAt: nextYear,
            isActive: true,
          }),
        ]);
        this.logger.log('Seeded 3 default vouchers: WELCOME10, GIAM15K, VIP20');
      }
    } catch (err: any) {
      this.logger.warn(`Voucher auto-seed skipped: ${err?.message}`);
    }
  }

  private normalizeCode(raw: string): string {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
  }

  async findAll(
    branchId?: string,
    customerId?: string,
    includePersonal = false,
  ): Promise<Voucher[]> {
    const all = await this.voucherRepo.find({ order: { createdAt: 'DESC' } });
    const b = String(branchId ?? '').trim();
    const cId = String(customerId ?? '').trim();

    let list =
      !b || b.toUpperCase() === 'ALL'
        ? all
        : all.filter((v) => !v.branchId || v.branchId === 'ALL' || String(v.branchId) === b);

    if (!includePersonal) {
      list = list.filter((v) => {
        if (!v.customerId) return true; // Voucher công khai
        return Boolean(cId) && String(v.customerId) === cId; // Chỉ hiện mã cá nhân của đúng khách đang chọn
      });
      // Đưa voucher cá nhân của khách lên đầu danh sách để thu ngân thấy ngay
      list.sort((a, bItem) => {
        const aPersonal = a.customerId ? 1 : 0;
        const bPersonal = bItem.customerId ? 1 : 0;
        return bPersonal - aPersonal;
      });
    }

    return list;
  }

  async create(dto: {
    code: string;
    name: string;
    discountType?: VoucherDiscountType;
    discountValue: number;
    maxDiscountAmount?: number | null;
    minOrderAmount?: number;
    maxUses?: number | null;
    branchId?: string | null;
    customerId?: string | null;
    customerPhone?: string | null;
    expiresAt?: string | Date | null;
    isActive?: boolean;
  }): Promise<Voucher> {
    const code = this.normalizeCode(dto.code);
    if (!code || code.length < 3) {
      throw new BadRequestException('Mã voucher phải có ít nhất 3 ký tự');
    }
    if (!dto.name?.trim()) {
      throw new BadRequestException('Tên chương trình khuyến mãi không được để trống');
    }
    const exists = await this.voucherRepo.findOne({ where: { code } });
    if (exists) {
      throw new BadRequestException(`Mã voucher "${code}" đã tồn tại`);
    }

    const discountType: VoucherDiscountType =
      dto.discountType === 'AMOUNT' ? 'AMOUNT' : 'PERCENT';
    const discountValue = Number(dto.discountValue);
    if (isNaN(discountValue) || discountValue <= 0) {
      throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
    }
    if (discountType === 'PERCENT' && discountValue > 100) {
      throw new BadRequestException('Phần trăm giảm giá phải từ 1 đến 100');
    }

    const voucher = this.voucherRepo.create({
      code,
      name: dto.name.trim(),
      discountType,
      discountValue,
      maxDiscountAmount:
        discountType === 'PERCENT' && dto.maxDiscountAmount != null && String(dto.maxDiscountAmount) !== ''
          ? Math.max(0, Number(dto.maxDiscountAmount))
          : null,
      minOrderAmount: Math.max(0, Number(dto.minOrderAmount || 0)),
      maxUses:
        dto.maxUses != null && String(dto.maxUses) !== ''
          ? Math.max(1, parseInt(String(dto.maxUses), 10))
          : null,
      usedCount: 0,
      branchId:
        dto.branchId && String(dto.branchId).trim() !== '' && String(dto.branchId).toUpperCase() !== 'ALL'
          ? String(dto.branchId).trim()
          : null,
      customerId: dto.customerId ? String(dto.customerId).trim() : null,
      customerPhone: dto.customerPhone ? String(dto.customerPhone).trim() : null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
    });

    return this.voucherRepo.save(voucher);
  }

  async update(id: string, dto: Partial<Voucher> & { expiresAt?: any }): Promise<Voucher> {
    const voucher = await this.voucherRepo.findOne({ where: { id } });
    if (!voucher) {
      throw new NotFoundException('Không tìm thấy mã voucher');
    }

    if (dto.code !== undefined) {
      const code = this.normalizeCode(dto.code);
      if (!code || code.length < 3) {
        throw new BadRequestException('Mã voucher phải có ít nhất 3 ký tự');
      }
      if (code !== voucher.code) {
        const dup = await this.voucherRepo.findOne({ where: { code } });
        if (dup) throw new BadRequestException(`Mã voucher "${code}" đã tồn tại`);
        voucher.code = code;
      }
    }
    if (dto.name !== undefined) voucher.name = String(dto.name).trim();
    if (dto.discountType !== undefined) {
      voucher.discountType = dto.discountType === 'AMOUNT' ? 'AMOUNT' : 'PERCENT';
    }
    if (dto.discountValue !== undefined) {
      const val = Number(dto.discountValue);
      if (isNaN(val) || val <= 0) throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
      if (voucher.discountType === 'PERCENT' && val > 100) {
        throw new BadRequestException('Phần trăm giảm giá phải từ 1 đến 100');
      }
      voucher.discountValue = val;
    }
    if (dto.maxDiscountAmount !== undefined) {
      voucher.maxDiscountAmount =
        dto.maxDiscountAmount != null && String(dto.maxDiscountAmount) !== ''
          ? Math.max(0, Number(dto.maxDiscountAmount))
          : null;
    }
    if (dto.minOrderAmount !== undefined) {
      voucher.minOrderAmount = Math.max(0, Number(dto.minOrderAmount || 0));
    }
    if (dto.maxUses !== undefined) {
      voucher.maxUses =
        dto.maxUses != null && String(dto.maxUses) !== ''
          ? Math.max(1, parseInt(String(dto.maxUses), 10))
          : null;
    }
    if (dto.branchId !== undefined) {
      voucher.branchId =
        dto.branchId && String(dto.branchId).trim() !== '' && String(dto.branchId).toUpperCase() !== 'ALL'
          ? String(dto.branchId).trim()
          : null;
    }
    if (dto.expiresAt !== undefined) {
      voucher.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    }
    if (dto.isActive !== undefined) {
      voucher.isActive = Boolean(dto.isActive);
    }

    return this.voucherRepo.save(voucher);
  }

  async toggleActive(id: string): Promise<Voucher> {
    const voucher = await this.voucherRepo.findOne({ where: { id } });
    if (!voucher) {
      throw new NotFoundException('Không tìm thấy mã voucher');
    }
    voucher.isActive = !voucher.isActive;
    return this.voucherRepo.save(voucher);
  }

  async remove(id: string): Promise<{ success: boolean; id: string }> {
    const voucher = await this.voucherRepo.findOne({ where: { id } });
    if (!voucher) {
      throw new NotFoundException('Không tìm thấy mã voucher');
    }
    await this.voucherRepo.remove(voucher);
    return { success: true, id };
  }

  async validateVoucher(
    rawCode: string,
    rawSubtotal: number,
    branchId?: string,
    customerId?: string,
  ): Promise<{
    valid: boolean;
    voucher: Voucher;
    discountAmount: number;
    discountPercent: number;
    finalTotal: number;
  }> {
    const code = this.normalizeCode(rawCode);
    if (!code) {
      throw new BadRequestException('Vui lòng nhập mã khuyến mãi');
    }

    const voucher = await this.voucherRepo.findOne({ where: { code } });
    if (!voucher) {
      throw new BadRequestException(`Mã khuyến mãi "${code}" không tồn tại`);
    }
    if (!voucher.isActive) {
      throw new BadRequestException(`Mã khuyến mãi "${code}" đang tạm ngưng áp dụng`);
    }
    if (voucher.expiresAt && new Date() > new Date(voucher.expiresAt)) {
      throw new BadRequestException(`Mã khuyến mãi "${code}" đã hết hạn sử dụng`);
    }
    if (voucher.maxUses !== null && voucher.usedCount >= voucher.maxUses) {
      throw new BadRequestException(`Mã khuyến mãi "${code}" đã hết lượt sử dụng`);
    }
    if (voucher.customerId) {
      const normalizedCust = String(customerId ?? '').trim();
      if (!normalizedCust) {
        throw new BadRequestException(
          `Mã "${code}" là ưu đãi cá nhân${voucher.customerPhone ? ` của SĐT ${voucher.customerPhone}` : ''} — vui lòng nhập SĐT thành viên trước khi áp dụng!`,
        );
      }
      if (String(voucher.customerId) !== normalizedCust) {
        throw new BadRequestException(
          `Mã "${code}" thuộc về thành viên khác, không thể áp dụng cho khách hàng này!`,
        );
      }
    }

    const normalizedBranch = String(branchId ?? '').trim();
    if (
      voucher.branchId &&
      voucher.branchId !== 'ALL' &&
      normalizedBranch &&
      normalizedBranch.toUpperCase() !== 'ALL' &&
      String(voucher.branchId) !== normalizedBranch
    ) {
      throw new BadRequestException(
        `Mã khuyến mãi "${code}" không áp dụng tại chi nhánh hiện tại`,
      );
    }

    const subtotal = Math.max(0, Math.round(Number(rawSubtotal) || 0));
    const minOrder = Number(voucher.minOrderAmount || 0);
    if (subtotal < minOrder) {
      throw new BadRequestException(
        `Đơn hàng tối thiểu ${minOrder.toLocaleString('vi-VN')}đ để áp dụng mã "${code}"`,
      );
    }

    let discountAmount = 0;
    if (voucher.discountType === 'PERCENT') {
      discountAmount = Math.round((subtotal * Number(voucher.discountValue)) / 100);
      if (voucher.maxDiscountAmount !== null && voucher.maxDiscountAmount > 0) {
        discountAmount = Math.min(discountAmount, Math.round(Number(voucher.maxDiscountAmount)));
      }
    } else {
      discountAmount = Math.min(subtotal, Math.round(Number(voucher.discountValue)));
    }

    const finalTotal = Math.max(0, subtotal - discountAmount);
    const discountPercent = subtotal > 0 ? Math.round((discountAmount / subtotal) * 100) : 0;

    return {
      valid: true,
      voucher,
      discountAmount,
      discountPercent,
      finalTotal,
    };
  }

  async incrementUsage(rawCode?: string): Promise<void> {
    const code = this.normalizeCode(rawCode || '');
    if (!code) return;
    const voucher = await this.voucherRepo.findOne({ where: { code } });
    if (!voucher) return;
    voucher.usedCount = Number(voucher.usedCount || 0) + 1;
    await this.voucherRepo.save(voucher);
  }

  async decrementUsage(rawCode?: string): Promise<void> {
    const code = this.normalizeCode(rawCode || '');
    if (!code) return;
    const voucher = await this.voucherRepo.findOne({ where: { code } });
    if (!voucher) return;
    voucher.usedCount = Math.max(0, Number(voucher.usedCount || 0) - 1);
    await this.voucherRepo.save(voucher);
  }
}
