import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

export interface LoyaltyTierConfig {
  code: string;
  name: string;
  minPoints: number;
  multiplier: number;
  color?: string;
}

export interface LoyaltyRedeemPackage {
  id: string;
  label: string;
  pointsCost: number;
  discountAmount: number;
  minOrderAmount: number;
  validDays: number;
}

export const DEFAULT_LOYALTY_TIERS: LoyaltyTierConfig[] = [
  { code: 'MEMBER', name: 'Thành viên', minPoints: 0, multiplier: 1.0, color: '#64748b' },
  { code: 'SILVER', name: 'Bạc', minPoints: 100, multiplier: 1.2, color: '#0284c7' },
  { code: 'GOLD', name: 'Vàng', minPoints: 300, multiplier: 1.5, color: '#d97706' },
  { code: 'DIAMOND', name: 'Kim cương', minPoints: 600, multiplier: 2.0, color: '#7c3aed' },
];

export const DEFAULT_REDEEM_PACKAGES: LoyaltyRedeemPackage[] = [
  {
    id: 'PACK_15K',
    label: 'Giảm 15.000đ (Đơn từ 100K)',
    pointsCost: 20,
    discountAmount: 15000,
    minOrderAmount: 100000,
    validDays: 30,
  },
  {
    id: 'PACK_40K',
    label: 'Giảm 40.000đ (Đơn từ 200K)',
    pointsCost: 50,
    discountAmount: 40000,
    minOrderAmount: 200000,
    validDays: 30,
  },
  {
    id: 'PACK_85K',
    label: 'Giảm 85.000đ (Đơn từ 350K)',
    pointsCost: 100,
    discountAmount: 85000,
    minOrderAmount: 350000,
    validDays: 30,
  },
];

@Entity('loyalty_settings')
export class LoyaltySetting {
  @PrimaryColumn('varchar', { length: 32 })
  id: string;

  @Column({ type: 'int', default: 20000 })
  vndPerPoint: number;

  @Column({ type: 'int', default: 12 })
  tierCycleMonths: number;

  @Column({ type: 'int', default: 12 })
  pointExpiryMonths: number;

  @Column({ type: 'float', default: 2.0 })
  birthdayMultiplier: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  tiers: LoyaltyTierConfig[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  redeemPackages: LoyaltyRedeemPackage[];

  @UpdateDateColumn()
  updatedAt: Date;
}
